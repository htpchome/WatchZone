"""Authenticated WebSocket boundary for provider-resolved PTZ."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.components.websocket_api.messages import event_message
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from ..backend_log import sanitize_diagnostic_message
from ..const import DOMAIN
from ..features.ptz import PtzMotion
from . import ClientVisibleError, record_api_success, runtime_from_hass, send_api_error

_LOGGER = logging.getLogger(__name__)
_DIRECTIONS = (
    "down",
    "left",
    "right",
    "up",
    "zoom_in",
    "zoom_out",
    "focus_in",
    "focus_out",
)


def _require_permission(
    connection: ActiveConnection, entity_id: str, policy: str
) -> None:
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, policy
    ):
        raise ClientVisibleError("Camera access is not permitted")


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/ptz/capability",
        vol.Required("provider"): cv.string,
        vol.Required("entity_id"): cv.entity_id,
    }
)
@async_response
async def ws_ptz_capability(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return normalized PTZ capabilities for one HA camera."""
    try:
        _require_permission(connection, msg["entity_id"], POLICY_READ)
        capability = await runtime_from_hass(hass).ptz.async_capabilities(
            msg["provider"], msg["entity_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "ptz_capability_failed",
            "Unable to load PTZ capabilities",
            err,
            operation="Load PTZ capabilities",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"],
        {
            "supported": capability.directional,
            "pan": capability.pan,
            "tilt": capability.tilt,
            "zoom": capability.zoom,
            "focus": capability.focus,
            "presets": capability.presets,
        },
    )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/ptz/move",
        vol.Required("provider"): cv.string,
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("direction"): vol.In(_DIRECTIONS),
    }
)
@async_response
async def ws_ptz_move(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Keep one movement alive for the lifetime of this subscription."""
    entity_id = msg["entity_id"]
    direction = msg["direction"]
    try:
        _require_permission(connection, entity_id, POLICY_CONTROL)
        user = connection.user
        if user is None:
            raise ClientVisibleError("Authentication required")
        runtime = runtime_from_hass(hass)
        service = runtime.ptz
        early_ack = direction in ("down", "left", "right", "up") and (
            service.can_acknowledge_direction_early(msg["provider"], entity_id)
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "ptz_move_failed",
            "PTZ movement failed",
            err,
            operation="Start PTZ movement",
        )
        return

    motion: PtzMotion | None = None
    released = asyncio.Event()

    @callback
    def stop() -> None:
        released.set()
        runtime.backend_log.record(
            logging.INFO,
            "backend.ptz",
            "ptz_released",
            f"PTZ release received · {entity_id}",
        )
        if (owned := motion) is None:
            return

        async def async_stop_safely() -> None:
            try:
                await service.async_stop(owned)
            except Exception as err:
                _LOGGER.error(
                    "Unable to stop PTZ for %s (%s)", entity_id, type(err).__name__
                )

        hass.async_create_task(
            async_stop_safely(),
            f"{DOMAIN} stop PTZ for {entity_id}",
        )

    message_id = msg["id"]
    connection.subscriptions[message_id] = stop
    if early_ack:
        connection.send_result(message_id)
    try:
        motion = await service.async_start(
            msg["provider"],
            entity_id,
            direction,
            Context(user_id=user.id),
            lambda: not released.is_set(),
            stop_on_failed_start=early_ack,
            release_signal=released if early_ack else None,
        )
    except Exception as err:
        if not early_ack:
            connection.subscriptions.pop(message_id, None)
            send_api_error(
                connection,
                message_id,
                "ptz_move_failed",
                "PTZ movement failed",
                err,
                operation="Start PTZ movement",
                entity_id=entity_id,
            )
        else:
            _LOGGER.warning(
                "PTZ movement failed for %s: %s",
                entity_id,
                sanitize_diagnostic_message(str(err)),
            )
            if not released.is_set():
                connection.send_message(event_message(message_id, {"type": "error"}))
        return
    if motion is None:
        return
    record_api_success(hass, msg)
    if not early_ack:
        connection.send_result(message_id)


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/ptz/preset",
        vol.Required("provider"): cv.string,
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("preset"): vol.All(cv.string, vol.Length(min=1, max=128)),
    }
)
@async_response
async def ws_ptz_preset(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Recall one provider-reported preset as a finite command."""
    try:
        _require_permission(connection, msg["entity_id"], POLICY_CONTROL)
        user = connection.user
        if user is None:
            raise ClientVisibleError("Authentication required")
        await runtime_from_hass(hass).ptz.async_recall_preset(
            msg["provider"],
            msg["entity_id"],
            msg["preset"],
            Context(user_id=user.id),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "ptz_preset_failed",
            "PTZ preset recall failed",
            err,
            operation="Recall PTZ preset",
        )
        return
    except Exception as err:
        _LOGGER.error(
            "Unable to recall PTZ preset for %s (%s)",
            msg["entity_id"],
            type(err).__name__,
        )
        connection.send_error(
            msg["id"], "ptz_preset_failed", "PTZ preset recall failed"
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"])


@callback
def async_register(hass: HomeAssistant) -> None:
    async_register_command(hass, ws_ptz_capability)
    async_register_command(hass, ws_ptz_move)
    async_register_command(hass, ws_ptz_preset)
