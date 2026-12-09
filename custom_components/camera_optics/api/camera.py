"""Authenticated WebSocket boundary for camera runtime capabilities."""

from __future__ import annotations

import logging
from datetime import timedelta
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
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from ..const import DOMAIN
from ..features.camera_runtime import CameraRuntimeService, snapshot_dict
from . import ClientVisibleError, record_api_success, runtime_from_hass, send_api_error

_MAX_RESUME_SECONDS = 31 * 24 * 60 * 60
_LOGGER = logging.getLogger(__name__)


class _RecordingCleanup:
    """End only an event created by this connection, including late starts."""

    def __init__(
        self, hass: HomeAssistant, service: CameraRuntimeService, entity_id: str
    ) -> None:
        self.hass = hass
        self.service = service
        self.entity_id = entity_id
        self.recording_id: str | None = None
        self.closed = False

    def __call__(self) -> None:
        self.closed = True
        if self.recording_id is not None:
            recording_id, self.recording_id = self.recording_id, None
            self.hass.async_create_task(self._stop(recording_id))

    async def _stop(self, recording_id: str) -> None:
        try:
            await self.service.async_set_recording(self.entity_id, False, recording_id)
        except Exception:
            _LOGGER.exception(
                "Unable to end on-demand recording %s for %s after connection close",
                recording_id,
                self.entity_id,
            )


def _remove_recording_cleanup(
    connection: ActiveConnection, entity_id: str, recording_id: str | None = None
) -> None:
    for key, cleanup in list(connection.subscriptions.items()):
        if (
            isinstance(cleanup, _RecordingCleanup)
            and cleanup.entity_id == entity_id
            and (recording_id is None or cleanup.recording_id == recording_id)
        ):
            connection.subscriptions.pop(key, None)
            # A successful stop already ended known IDs. Pending starts must still
            # end their late-created event when the response arrives.
            cleanup.recording_id = None
            cleanup.closed = True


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
    except Exception:
        _LOGGER.exception("Unable to change runtime state for %s", entity_id)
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
        service = runtime_from_hass(hass).camera_runtime
        cleanup = (
            _RecordingCleanup(hass, service, msg["entity_id"])
            if msg["recording"]
            else None
        )
        if cleanup is not None:
            connection.subscriptions[msg["id"]] = cleanup
        try:
            snapshot = await service.async_set_recording(
                msg["entity_id"], msg["recording"], msg.get("recording_id")
            )
        except BaseException:
            if cleanup is not None:
                connection.subscriptions.pop(msg["id"], None)
            raise
        if cleanup is not None:
            connection.subscriptions.pop(msg["id"], None)
            if snapshot.recording_id is not None:
                _remove_recording_cleanup(connection, msg["entity_id"])
                cleanup.recording_id = snapshot.recording_id
                if cleanup.closed:
                    cleanup()
                else:
                    connection.subscriptions[msg["id"]] = cleanup
        else:
            _remove_recording_cleanup(
                connection, msg["entity_id"], msg.get("recording_id")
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
    """Register camera runtime WebSocket commands."""
    async_register_command(hass, ws_camera_runtime_subscribe)
    async_register_command(hass, ws_camera_runtime_set)
    async_register_command(hass, ws_camera_recording_set)
