"""Authenticated WebSocket boundary for provider-resolved recordings."""

from __future__ import annotations

from dataclasses import asdict
from datetime import date
from math import isfinite
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import voluptuous as vol
from aiohttp import web
from homeassistant.auth.permissions.const import POLICY_READ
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
from ..providers.recordings import (
    RecordingQuery,
    RecordingSegmentRequest,
    RecordingTimelineQuery,
)
from . import record_api_success, runtime_from_hass, send_api_error
from .media_proxy import proxy_media_resource
from .recorded_media import add_remote_playback_source, sign_activity_media_images


class RecordingPreviewView(HomeAssistantView):
    """Camera-permission-checked streaming of existing preview files only."""

    url = f"/api/{DOMAIN}/recordings/preview/{{entity_id}}/{{preview_id}}"
    name = f"api:{DOMAIN}:recordings:preview"

    async def get(
        self, request: web.Request, entity_id: str, preview_id: str
    ) -> web.StreamResponse:
        user = request.get(KEY_HASS_USER)
        if user is None or not user.permissions.check_entity(entity_id, POLICY_READ):
            raise web.HTTPForbidden()
        if len(preview_id) > 160:
            raise web.HTTPBadRequest()
        try:
            resource = await runtime_from_hass(
                request.app[KEY_HASS]
            ).recordings.async_preview(entity_id, preview_id)
        except HomeAssistantError as err:
            raise web.HTTPBadGateway() from err
        return await proxy_media_resource(
            request,
            url=resource.url,
            headers=resource.headers,
            content_type=resource.content_type,
            filename=resource.filename,
            verify_ssl=resource.verify_ssl,
        )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/recordings/list",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("selected_date"): cv.string,
        vol.Required("timezone"): cv.string,
    }
)
@async_response
async def ws_recordings_list(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return recording days and the selected day's hourly ranges."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "recordings_forbidden", "Camera access is not permitted"
        )
        return
    try:
        date.fromisoformat(msg["selected_date"])
        ZoneInfo(msg["timezone"])
    except ValueError, ZoneInfoNotFoundError:
        connection.send_error(
            msg["id"], "recordings_invalid_query", "Invalid recording date or timezone"
        )
        return
    try:
        window = await runtime_from_hass(hass).recordings.async_list(
            entity_id,
            RecordingQuery(
                selected_date=msg["selected_date"],
                timezone=msg["timezone"],
            ),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "recordings_list_failed",
            "Unable to load recordings",
            err,
            operation="List recordings",
        )
        return
    payload = asdict(window)
    for item, hour in zip(payload["hours"], window.hours, strict=True):
        for marker in item["markers"]:
            sign_activity_media_images(hass, marker, connection.refresh_token_id)
        add_remote_playback_source(item, entity_id, hour.start_time, hour.end_time)
    record_api_success(hass, msg)
    connection.send_result(msg["id"], payload)


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/recordings/segment",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("start_time"): vol.Coerce(float),
        vol.Required("end_time"): vol.Coerce(float),
    }
)
@async_response
async def ws_recordings_segment(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Resolve one bounded recording segment for preview and download."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "recordings_forbidden", "Camera access is not permitted"
        )
        return
    start_time = msg["start_time"]
    end_time = msg["end_time"]
    duration = end_time - start_time
    if (
        not isfinite(start_time)
        or not isfinite(end_time)
        or start_time < 0
        or duration < 1
        or duration > 4200
    ):
        connection.send_error(
            msg["id"],
            "recordings_invalid_segment",
            "Recording segment must be between one second and 70 minutes",
        )
        return
    try:
        download = await runtime_from_hass(hass).recordings.async_resolve_segment(
            entity_id,
            RecordingSegmentRequest(start_time=start_time, end_time=end_time),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "recordings_segment_failed",
            "Unable to resolve recording segment",
            err,
            operation="Resolve recording segment",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"],
        add_remote_playback_source(asdict(download), entity_id, start_time, end_time),
    )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/recordings/timeline",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("start_time"): vol.Coerce(float),
        vol.Required("end_time"): vol.Coerce(float),
        vol.Required("scale_seconds"): vol.All(
            cv.positive_int, vol.Range(min=5, max=3600)
        ),
        vol.Optional("preview_time"): vol.Coerce(float),
    }
)
@async_response
async def ws_recordings_timeline(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return bounded motion and existing preview metadata independently."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "recordings_forbidden", "Camera access is not permitted"
        )
        return
    start = msg["start_time"]
    end = msg["end_time"]
    preview = msg.get("preview_time", end)
    scale = msg["scale_seconds"]
    if (
        not all(isfinite(value) for value in (start, end, preview))
        or start < 0
        or not 0 < end - start <= 26 * 3600
        or not start <= preview <= end
        or (end - start) / scale > 2000
    ):
        connection.send_error(
            msg["id"], "recordings_invalid_query", "Invalid recording timeline window"
        )
        return
    try:
        window = await runtime_from_hass(hass).recordings.async_timeline(
            entity_id,
            RecordingTimelineQuery(start, end, scale, preview),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "recordings_timeline_failed",
            "Unable to load recording timeline",
            err,
            operation="Load recording timeline",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], asdict(window))


@callback
def async_register(hass: HomeAssistant) -> None:
    async_register_command(hass, ws_recordings_list)
    async_register_command(hass, ws_recordings_segment)
    async_register_command(hass, ws_recordings_timeline)
    hass.http.register_view(RecordingPreviewView())
