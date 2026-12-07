"""Authorized WebSocket boundary for shared and native camera groups."""

from dataclasses import asdict
from typing import Any

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er

from ..const import DOMAIN
from ..features.camera_groups import (
    MAX_GROUP_MEMBERS,
    MAX_GROUP_NAME,
    MAX_ORDER,
    CameraGroupsConflict,
)
from . import record_api_success, runtime_from_hass, send_api_error

_PREFIX = f"{DOMAIN}/camera_groups"
_ID = vol.All(cv.string, vol.Length(min=1, max=1000))
_REVISION = vol.All(vol.Coerce(int), vol.Range(min=0))
_MEMBERS = vol.All([cv.entity_id], vol.Length(max=MAX_GROUP_MEMBERS))


def _can_read(connection: ActiveConnection, entity_id: str) -> bool:
    return bool(
        connection.user
        and connection.user.permissions.check_entity(entity_id, POLICY_READ)
    )


def _admin(connection: ActiveConnection, msg: dict[str, Any]) -> bool:
    if connection.user is None or not connection.user.is_admin:
        connection.send_error(
            msg["id"],
            "camera_groups_forbidden",
            "Administrator access is required to manage shared camera groups",
        )
        return False
    return True


@websocket_command(
    {
        vol.Required("type"): f"{_PREFIX}/list",
        vol.Optional("entity_ids", default=[]): _MEMBERS,
        vol.Optional("all_cameras", default=False): cv.boolean,
    }
)
@async_response
async def ws_camera_groups_list(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return only authorized membership, discovering native scopes on demand."""
    entities = list(dict.fromkeys(msg["entity_ids"]))
    if connection.user is None or any(
        not _can_read(connection, entity) for entity in entities
    ):
        connection.send_error(
            msg["id"], "camera_groups_forbidden", "Camera access is not permitted"
        )
        return
    allowed = {
        entry.entity_id
        for entry in er.async_get(hass).entities.values()
        if entry.domain == "camera" and _can_read(connection, entry.entity_id)
    }
    # State-only cameras remain valid custom-group members in HA.
    allowed.update(
        state.entity_id
        for state in hass.states.async_all("camera")
        if _can_read(connection, state.entity_id)
    )
    try:
        window = await runtime_from_hass(hass).camera_groups.async_list(
            sorted(allowed) if msg.get("all_cameras", False) else entities,
            allowed,
            connection.user.is_admin,
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_groups_list_failed",
            "Unable to load camera groups",
            err,
            operation="List camera groups",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], asdict(window))


@websocket_command(
    {
        vol.Required("type"): f"{_PREFIX}/save",
        vol.Required("revision"): _REVISION,
        vol.Optional("group_id"): _ID,
        vol.Optional("scope_id"): _ID,
        vol.Required("name"): vol.All(cv.string, vol.Length(min=1, max=MAX_GROUP_NAME)),
        vol.Required("entity_ids"): _MEMBERS,
    }
)
@async_response
async def ws_camera_groups_save(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Save shared configuration explicitly, outside the card draft lifecycle."""
    if not _admin(connection, msg):
        return
    assert connection.user is not None
    if any(
        not connection.user.permissions.check_entity(entity, POLICY_CONTROL)
        for entity in msg["entity_ids"]
    ):
        connection.send_error(
            msg["id"], "camera_groups_forbidden", "Camera control is not permitted"
        )
        return
    try:
        revision, group_id = await runtime_from_hass(hass).camera_groups.async_save(
            msg["revision"],
            msg["name"],
            msg["entity_ids"],
            group_id=msg.get("group_id"),
            scope_id=msg.get("scope_id"),
        )
    except CameraGroupsConflict as err:
        connection.send_error(msg["id"], "camera_groups_conflict", str(err))
        return
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_groups_save_failed",
            "Unable to save camera group",
            err,
            operation="Save camera group",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"revision": revision, "id": group_id})


@websocket_command(
    {
        vol.Required("type"): f"{_PREFIX}/delete",
        vol.Required("revision"): _REVISION,
        vol.Required("group_id"): _ID,
    }
)
@async_response
async def ws_camera_groups_delete(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Remove a group while preserving its cameras and media."""
    if not _admin(connection, msg):
        return
    try:
        revision = await runtime_from_hass(hass).camera_groups.async_delete(
            msg["revision"], msg["group_id"]
        )
    except CameraGroupsConflict as err:
        connection.send_error(msg["id"], "camera_groups_conflict", str(err))
        return
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_groups_delete_failed",
            "Unable to remove camera group",
            err,
            operation="Remove camera group",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"revision": revision})


@websocket_command(
    {
        vol.Required("type"): f"{_PREFIX}/reorder",
        vol.Required("revision"): _REVISION,
        vol.Required("group_ids"): vol.All([_ID], vol.Length(max=MAX_ORDER)),
    }
)
@async_response
async def ws_camera_groups_reorder(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Change app-wide presentation order without rewriting native group order."""
    if not _admin(connection, msg):
        return
    try:
        revision = await runtime_from_hass(hass).camera_groups.async_reorder(
            msg["revision"], msg["group_ids"]
        )
    except CameraGroupsConflict as err:
        connection.send_error(msg["id"], "camera_groups_conflict", str(err))
        return
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_groups_reorder_failed",
            "Unable to reorder camera groups",
            err,
            operation="Reorder camera groups",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"revision": revision})


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register the typed shared-group API."""
    for handler in (
        ws_camera_groups_list,
        ws_camera_groups_save,
        ws_camera_groups_delete,
        ws_camera_groups_reorder,
    ):
        async_register_command(hass, handler)
