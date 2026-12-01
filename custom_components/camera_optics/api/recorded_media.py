"""Authenticated receiver-safe recorded-media boundary."""

from __future__ import annotations

import math
from urllib.parse import quote

from aiohttp import web
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.http.const import KEY_HASS_USER
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.http import KEY_HASS, HomeAssistantView

from . import runtime_from_hass
from .media_proxy import proxy_media_resource

_MAX_RECORDED_RANGE_SECONDS = 4200


def recorded_media_path(
    entity_id: str,
    start_time: float,
    end_time: float,
) -> str:
    """Return the frontend-signable path for one recorded range."""
    return (
        "/api/camera_optics/recorded-media/"
        f"{quote(entity_id, safe='')}/{_timestamp(start_time)}/"
        f"{_timestamp(end_time)}/recording.mp4"
    )


def add_remote_playback_source(
    payload: dict[str, object],
    entity_id: str,
    start_time: float,
    end_time: float,
) -> dict[str, object]:
    """Add one receiver-only source to an existing serialized media item."""
    sources = payload.get("playback_sources")
    if not isinstance(sources, list):
        return payload
    sources.append(
        {
            "content_type": "video/mp4",
            "remote_playback_only": True,
            "transport": "file",
            "url": recorded_media_path(entity_id, start_time, end_time),
        }
    )
    return payload


class RecordedMediaView(HomeAssistantView):
    """Permission-checked range proxy for receiver playback."""

    url = "/api/camera_optics/recorded-media/{entity_id}/{start_time}/{end_time}/recording.mp4"
    name = "api:camera_optics:recorded-media"

    async def get(
        self,
        request: web.Request,
        entity_id: str,
        start_time: str,
        end_time: str,
    ) -> web.StreamResponse:
        """Stream one provider-owned recording range."""
        user = request.get(KEY_HASS_USER)
        if user is None or not user.permissions.check_entity(entity_id, POLICY_READ):
            raise web.HTTPForbidden()
        try:
            start = float(start_time)
            end = float(end_time)
        except ValueError as err:
            raise web.HTTPBadRequest() from err
        if not _valid_range(start, end):
            raise web.HTTPBadRequest()
        try:
            resource = await runtime_from_hass(
                request.app[KEY_HASS]
            ).recorded_media.async_resolve(entity_id, start, end)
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


def _valid_range(start_time: float, end_time: float) -> bool:
    duration = end_time - start_time
    return bool(
        math.isfinite(start_time)
        and math.isfinite(end_time)
        and start_time >= 0
        and 1 <= duration <= _MAX_RECORDED_RANGE_SECONDS
    )


def _timestamp(value: float) -> str:
    return f"{value:.6f}".rstrip("0").rstrip(".")


@callback
def async_register(hass: HomeAssistant) -> None:
    hass.http.register_view(RecordedMediaView())
