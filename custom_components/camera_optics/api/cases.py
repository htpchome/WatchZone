"""Authenticated WebSocket boundary for provider-owned export cases."""

from __future__ import annotations

from dataclasses import asdict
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
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.http import KEY_HASS, HomeAssistantView

from ..const import DOMAIN
from ..features.cases import MAX_CASE_DESCRIPTION_LENGTH, MAX_CASE_NAME_LENGTH
from . import record_api_success, runtime_from_hass, send_api_error
from .media_proxy import proxy_media_resource

_CASE_METADATA_SCHEMA: dict[Any, Any] = {
    vol.Required("name"): vol.All(
        cv.string, vol.Length(min=1, max=MAX_CASE_NAME_LENGTH)
    ),
    vol.Optional("description", default=None): vol.Any(
        None, vol.All(cv.string, vol.Length(max=MAX_CASE_DESCRIPTION_LENGTH))
    ),
}
_CASE_ID = vol.All(cv.string, vol.Length(min=1, max=200))


class CaseArchiveView(HomeAssistantView):
    """Permission-checked streaming proxy for one provider case archive."""

    url = "/api/camera_optics/cases/archive/{entity_id}/{case_id}"
    name = "api:camera_optics:cases:archive"

    async def get(
        self, request: web.Request, entity_id: str, case_id: str
    ) -> web.StreamResponse:
        user = request.get(KEY_HASS_USER)
        # Frigate selects the archive members when it opens the ZIP. A prior
        # membership lookup cannot authorize the clips in that later response.
        if user is None or not (
            user.permissions.check_entity(entity_id, POLICY_READ)
            and user.permissions.access_all_entities(POLICY_READ)
        ):
            raise web.HTTPForbidden()
        try:
            resource = await runtime_from_hass(
                request.app[KEY_HASS]
            ).cases.async_resolve_archive(entity_id, case_id)
        except HomeAssistantError as err:
            raise web.HTTPBadGateway() from err
        return await proxy_media_resource(
            request,
            url=resource.url,
            headers=resource.headers,
            content_type="application/zip",
            filename=resource.filename,
            verify_ssl=resource.verify_ssl,
        )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/cases/list",
        vol.Required("entity_ids"): vol.All(
            cv.ensure_list, [cv.entity_id], vol.Length(min=1, max=16)
        ),
    }
)
@async_response
async def ws_cases_list(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return cases from each supported provider instance."""
    entity_ids = list(dict.fromkeys(msg["entity_ids"]))
    if connection.user is None or any(
        not connection.user.permissions.check_entity(entity_id, POLICY_READ)
        for entity_id in entity_ids
    ):
        connection.send_error(
            msg["id"], "cases_forbidden", "Camera access is not permitted"
        )
        return
    if not connection.user.permissions.access_all_entities(POLICY_READ):
        connection.send_result(msg["id"], {"scopes": [], "items": []})
        return
    try:
        window = await runtime_from_hass(hass).cases.async_list(entity_ids)
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "cases_list_failed",
            "Unable to load export cases",
            err,
            operation="List export cases",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"],
        {
            "scopes": [asdict(scope) for scope in window.scopes],
            "items": [asdict(item) for item in window.items],
        },
    )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/cases/create",
        vol.Required("entity_id"): cv.entity_id,
        **_CASE_METADATA_SCHEMA,
    }
)
@async_response
async def ws_cases_create(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Create one provider-owned export case."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_CONTROL
    ):
        connection.send_error(
            msg["id"], "cases_forbidden", "Camera control is not permitted"
        )
        return
    try:
        item = await runtime_from_hass(hass).cases.async_create(
            entity_id, msg["name"], msg["description"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "cases_create_failed",
            "Unable to create export case",
            err,
            operation="Create export case",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"item": asdict(item)})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/cases/update",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("case_id"): _CASE_ID,
        **_CASE_METADATA_SCHEMA,
    }
)
@async_response
async def ws_cases_update(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Edit instance-wide case metadata after explicit administrator checks."""
    if not _can_manage_case(connection, msg):
        return
    try:
        item = await runtime_from_hass(hass).cases.async_update(
            msg["entity_id"], msg["case_id"], msg["name"], msg["description"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "cases_update_failed",
            "Unable to update export case",
            err,
            operation="Update export case",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"item": asdict(item)})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/cases/delete",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("case_id"): _CASE_ID,
    }
)
@async_response
async def ws_cases_delete(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Remove a case without offering an export-deletion option."""
    if not _can_manage_case(connection, msg):
        return
    try:
        await runtime_from_hass(hass).cases.async_delete(
            msg["entity_id"], msg["case_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "cases_delete_failed",
            "Unable to remove export case",
            err,
            operation="Remove export case",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"success": True})


def _can_manage_case(connection: ActiveConnection, msg: dict[str, Any]) -> bool:
    # A case can contain exports from many cameras. Selected-camera access alone
    # cannot authorize changing another camera's grouping or its shared metadata.
    if connection.user is None or not connection.user.is_admin:
        connection.send_error(
            msg["id"],
            "cases_forbidden",
            "Administrator access is required to edit or remove cases",
        )
        return False
    if not connection.user.permissions.check_entity(msg["entity_id"], POLICY_CONTROL):
        connection.send_error(
            msg["id"], "cases_forbidden", "Camera control is not permitted"
        )
        return False
    return True


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register export case commands."""
    async_register_command(hass, ws_cases_list)
    async_register_command(hass, ws_cases_create)
    async_register_command(hass, ws_cases_update)
    async_register_command(hass, ws_cases_delete)
    hass.http.register_view(CaseArchiveView())
