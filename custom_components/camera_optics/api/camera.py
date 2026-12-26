"""Authenticated WebSocket boundary for camera runtime capabilities."""

from __future__ import annotations

import logging
from datetime import timedelta
from typing import Any

import voluptuous as vol
from aiohttp import web
from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components.http.const import KEY_HASS_USER
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.components.websocket_api.messages import event_message
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.http import KEY_HASS, HomeAssistantView

from ..const import DOMAIN
from ..features.camera_runtime import snapshot_dict
from . import ClientVisibleError, record_api_success, runtime_from_hass, send_api_error

_MAX_RESUME_SECONDS = 31 * 24 * 60 * 60
_LOGGER = logging.getLogger(__name__)


class CameraSnapshotView(HomeAssistantView):
    """Deliver shared stills to an authorized viewer."""

    url = f"/api/{DOMAIN}/camera/snapshot/{{entity_id}}"
    name = f"api:{DOMAIN}:camera-snapshot"

    async def get(self, request: web.Request, entity_id: str) -> web.Response:
        if not entity_id.startswith("camera."):
            raise web.HTTPNotFound()
        user = request.get(KEY_HASS_USER)
        if user is None or not user.permissions.check_entity(entity_id, POLICY_READ):
            raise web.HTTPForbidden()
        try:
            image = await runtime_from_hass(
                request.app[KEY_HASS]
            ).camera_snapshots.async_get(entity_id)
        except HomeAssistantError as err:
            raise web.HTTPServiceUnavailable() from err
        if not user.permissions.check_entity(entity_id, POLICY_READ):
            raise web.HTTPForbidden()
        return web.Response(
            body=image.content,
            content_type=image.content_type,
            headers={
                "Cache-Control": "private, no-store",
                "Content-Security-Policy": "sandbox",
                "X-Content-Type-Options": "nosniff",
            },
        )


def _require_entity_permission(
    connection: ActiveConnection, entity_id: str, policy: str
) -> None:
    """Enforce the authenticated user's Home Assistant entity permission."""
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, policy
    ):
        raise ClientVisibleError("Camera access is not permitted")


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/camera/runtime/subscribe",
        vol.Required("entity_id"): cv.entity_id,
    }
)
@async_response
async def ws_camera_runtime_subscribe(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Subscribe to normalized camera runtime state."""
    entity_id = msg["entity_id"]
    try:
        _require_entity_permission(connection, entity_id, POLICY_READ)
        service = runtime_from_hass(hass).camera_runtime
        initial = await service.async_snapshot(entity_id)
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_runtime_failed",
            "Unable to load camera state",
            err,
            operation="Load camera runtime state",
        )
        return

    def send(snapshot: dict[str, object]) -> None:
        connection.send_message(event_message(msg["id"], snapshot))

    connection.subscriptions[msg["id"]] = service.async_subscribe(
        entity_id,
        lambda snapshot: send(snapshot_dict(snapshot)),
        initial,
    )
    record_api_success(hass, msg)
    connection.send_result(msg["id"])
    send(snapshot_dict(initial))


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/camera/runtime/set",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("suspended"): bool,
        vol.Optional("resume_after_seconds"): vol.All(
            vol.Coerce(int), vol.Range(min=60, max=_MAX_RESUME_SECONDS)
        ),
    }
)
@async_response
async def ws_camera_runtime_set(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Suspend or resume one provider camera."""
    entity_id = msg["entity_id"]
    try:
        _require_entity_permission(connection, entity_id, POLICY_CONTROL)
        if connection.user is None or not connection.user.is_admin:
            raise ClientVisibleError("Administrator access is required")
        resume_seconds = msg.get("resume_after_seconds")
        snapshot = await runtime_from_hass(hass).camera_runtime.async_set_suspended(
            entity_id,
            msg["suspended"],
            timedelta(seconds=resume_seconds) if resume_seconds else None,
            Context(user_id=connection.user.id),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_runtime_failed",
            "Unable to change camera state",
            err,
            operation="Change camera runtime state",
        )
        return
    except Exception as err:
        _LOGGER.error(
            "Unable to change runtime state for %s (%s)", entity_id, type(err).__name__
        )
        connection.send_error(
            msg["id"], "camera_runtime_failed", "Unable to change camera state"
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], snapshot_dict(snapshot))


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/camera/recording/set",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("recording"): bool,
        vol.Optional("duration_seconds"): vol.All(
            vol.Coerce(int), vol.Range(min=60, max=24 * 60 * 60)
        ),
        vol.Optional("recording_id"): vol.All(cv.string, vol.Length(min=1, max=200)),
    }
)
@async_response
async def ws_camera_recording_set(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Start/stop provider recording with camera control permission."""
    try:
        _require_entity_permission(connection, msg["entity_id"], POLICY_CONTROL)
        snapshot = await runtime_from_hass(hass).camera_runtime.async_set_recording(
            msg["entity_id"],
            msg["recording"],
            msg.get("recording_id"),
            duration_seconds=msg.get("duration_seconds"),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_recording_failed",
            "Unable to change on-demand recording",
            err,
            operation="Change on-demand recording",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], snapshot_dict(snapshot))


def async_register(hass: HomeAssistant) -> None:
    """Register camera runtime commands and the shared snapshot view."""
    hass.http.register_view(CameraSnapshotView)
    async_register_command(hass, ws_camera_runtime_subscribe)
    async_register_command(hass, ws_camera_runtime_set)
    async_register_command(hass, ws_camera_recording_set)
