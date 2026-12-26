"""Authenticated WebSocket and media boundaries for persistent exports."""

from __future__ import annotations

import logging
import math
from dataclasses import asdict
from datetime import timedelta
from typing import Any, cast

import voluptuous as vol
from aiohttp import web
from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components.http.auth import async_sign_path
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
from ..features.exports import MAX_EXPORT_TITLE_LENGTH
from ..plain_text import normalize_plain_text
from ..providers.exports import ExportMediaKind
from . import record_api_success, runtime_from_hass, send_api_error
from .media_proxy import proxy_media_resource

_LOGGER = logging.getLogger(__name__)


def _normalize_name(value: str) -> str:
    return normalize_plain_text(value, max_length=MAX_EXPORT_TITLE_LENGTH)


_TIME_RANGE_SCHEMA: dict[Any, Any] = {
    vol.Required("entity_id"): cv.entity_id,
    vol.Required("start_time"): vol.Coerce(float),
    vol.Required("end_time"): vol.Coerce(float),
}


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/exports/list",
        vol.Required("entity_ids"): vol.All(
            cv.ensure_list, [cv.entity_id], vol.Length(min=1, max=16)
        ),
    }
)
@async_response
async def ws_exports_list(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return persistent exports across permitted cameras."""
    entity_ids = list(dict.fromkeys(msg["entity_ids"]))
    if connection.user is None or any(
        not connection.user.permissions.check_entity(entity_id, POLICY_READ)
        for entity_id in entity_ids
    ):
        connection.send_error(
            msg["id"], "exports_forbidden", "Camera access is not permitted"
        )
        return
    try:
        items = await runtime_from_hass(hass).exports.async_list(entity_ids)
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "exports_list_failed",
            "Unable to load exports",
            err,
            operation="List exports",
        )
        return
    result = []
    for item in items:
        payload = asdict(item)
        payload["thumbnail_path"] = (
            async_sign_path(hass, item.thumbnail_path, timedelta(hours=1))
            if item.thumbnail_path is not None
            else None
        )
        result.append(payload)
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"items": result})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/exports/prepare",
        **_TIME_RANGE_SCHEMA,
    }
)
@async_response
async def ws_exports_prepare(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return the provider's default title for a proposed export."""
    if not _valid_range(msg) or not _can_read(connection, msg["entity_id"]):
        connection.send_error(
            msg["id"], "exports_forbidden", "Export range is not permitted"
        )
        return
    try:
        name = await runtime_from_hass(hass).exports.async_default_name(
            msg["entity_id"], msg["start_time"], msg["end_time"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "exports_prepare_failed",
            "Unable to prepare export",
            err,
            operation="Prepare export",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"name": name})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/exports/create",
        **_TIME_RANGE_SCHEMA,
        vol.Required("name"): vol.All(
            cv.string,
            _normalize_name,
            vol.Length(min=1, max=MAX_EXPORT_TITLE_LENGTH),
        ),
    }
)
@async_response
async def ws_exports_create(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Create one persistent export from a recorded range."""
    if not _valid_range(msg) or not _can_control(connection, msg["entity_id"]):
        connection.send_error(
            msg["id"], "exports_forbidden", "Export range is not permitted"
        )
        return
    try:
        export_id = await runtime_from_hass(hass).exports.async_create(
            msg["entity_id"],
            msg["start_time"],
            msg["end_time"],
            msg["name"],
            connection.context(msg),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "exports_create_failed",
            "Unable to create export",
            err,
            operation="Create export",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"export_id": export_id, "success": True})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/exports/rename",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("export_id"): cv.string,
        vol.Required("name"): vol.All(
            cv.string,
            _normalize_name,
            vol.Length(min=1, max=MAX_EXPORT_TITLE_LENGTH),
        ),
    }
)
@async_response
async def ws_exports_rename(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Rename one persistent export."""
    if not _can_control(connection, msg["entity_id"]):
        connection.send_error(
            msg["id"], "exports_forbidden", "Camera control is not permitted"
        )
        return
    try:
        await runtime_from_hass(hass).exports.async_rename(
            msg["entity_id"], msg["export_id"], msg["name"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "exports_rename_failed",
            "Unable to rename export",
            err,
            operation="Rename export",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"success": True})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/exports/delete",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("export_id"): cv.string,
    }
)
@async_response
async def ws_exports_delete(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Delete one persistent export."""
    if not _can_control(connection, msg["entity_id"]):
        connection.send_error(
            msg["id"], "exports_forbidden", "Camera control is not permitted"
        )
        return
    try:
        await runtime_from_hass(hass).exports.async_delete(
            msg["entity_id"], msg["export_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "exports_delete_failed",
            "Unable to delete export",
            err,
            operation="Delete export",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"success": True})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/exports/assign_case",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("export_id"): cv.string,
        vol.Optional("case_id", default=None): vol.Any(None, cv.string),
    }
)
@async_response
async def ws_exports_assign_case(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Assign or unassign one export from a provider-owned case."""
    if (
        connection.user is None
        or not connection.user.is_admin
        or not _can_control(connection, msg["entity_id"])
    ):
        connection.send_error(
            msg["id"], "exports_forbidden", "Administrator camera control is required"
        )
        return
    try:
        await runtime_from_hass(hass).exports.async_assign_case(
            msg["entity_id"], msg["export_id"], msg["case_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "exports_case_assign_failed",
            "Unable to update export case",
            err,
            operation="Update export case",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"success": True})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/exports/job_status",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("export_id"): cv.string,
    }
)
@async_response
async def ws_exports_job_status(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return native provider export progress when available."""
    if not _can_read(connection, msg["entity_id"]):
        connection.send_error(
            msg["id"], "exports_forbidden", "Camera access is not permitted"
        )
        return
    try:
        job = await runtime_from_hass(hass).exports.async_job_status(
            msg["entity_id"], msg["export_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "exports_job_failed",
            "Unable to load export progress",
            err,
            operation="Load export progress",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"], {"supported": job is not None, "job": asdict(job) if job else None}
    )


class ExportMediaView(HomeAssistantView):
    """Permission-checked range-capable proxy for export media."""

    url = "/api/camera_optics/exports/media/{entity_id}/{export_id}/{kind}"
    name = "api:camera_optics:exports:media"

    async def get(
        self,
        request: web.Request,
        entity_id: str,
        export_id: str,
        kind: str,
    ) -> web.StreamResponse:
        """Stream one export thumbnail or video."""
        user = request.get(KEY_HASS_USER)
        if user is None or not user.permissions.check_entity(entity_id, POLICY_READ):
            raise web.HTTPForbidden()
        if kind not in {"thumbnail", "video"}:
            raise web.HTTPNotFound()
        try:
            resource = await runtime_from_hass(
                request.app[KEY_HASS]
            ).exports.async_resolve_media(
                entity_id, export_id, cast(ExportMediaKind, kind)
            )
        except HomeAssistantError as err:
            _LOGGER.warning(
                "Unable to resolve %s export media for %s (%s)",
                kind,
                entity_id,
                type(err).__name__,
            )
            raise web.HTTPBadGateway() from None
        return await proxy_media_resource(
            request,
            url=resource.url,
            headers=resource.headers,
            content_type=resource.content_type,
            filename=resource.filename,
            verify_ssl=resource.verify_ssl,
        )


def _can_control(connection: ActiveConnection, entity_id: str) -> bool:
    return bool(
        connection.user
        and connection.user.permissions.check_entity(entity_id, POLICY_CONTROL)
    )


def _can_read(connection: ActiveConnection, entity_id: str) -> bool:
    return bool(
        connection.user
        and connection.user.permissions.check_entity(entity_id, POLICY_READ)
    )


def _valid_range(msg: dict[str, Any]) -> bool:
    return bool(
        math.isfinite(msg["start_time"])
        and math.isfinite(msg["end_time"])
        and msg["start_time"] >= 0
        and msg["end_time"] > msg["start_time"]
    )


@callback
def async_register(hass: HomeAssistant) -> None:
    async_register_command(hass, ws_exports_list)
    async_register_command(hass, ws_exports_prepare)
    async_register_command(hass, ws_exports_create)
    async_register_command(hass, ws_exports_rename)
    async_register_command(hass, ws_exports_delete)
    async_register_command(hass, ws_exports_assign_case)
    async_register_command(hass, ws_exports_job_status)
    hass.http.register_view(ExportMediaView())
