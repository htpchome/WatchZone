"""Authenticated receiver-safe recorded-media boundary."""

from __future__ import annotations

import math
import re
from datetime import timedelta
from urllib.parse import parse_qsl, quote, urlencode, urlsplit

from aiohttp import web
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.http.auth import SIGN_QUERY_PARAM, async_sign_path
from homeassistant.components.http.const import KEY_HASS_USER
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.http import KEY_HASS, HomeAssistantView

from . import runtime_from_hass
from .media_proxy import fetch_media_text, proxy_media_resource

_MAX_RECORDED_RANGE_SECONDS = 4200
_HLS_ASSET = re.compile(r"^[A-Za-z0-9_.-]+\.(?:m3u8|m4s|mp4|ts)$")
_HLS_URI = re.compile(r'URI="([^"]+)"')


def recorded_media_path(
    entity_id: str,
    start_time: float,
    end_time: float,
    asset: str,
    query: tuple[tuple[str, str], ...] = (),
) -> str:
    """Return the frontend-signable path for one recorded range."""
    path = (
        "/api/camera_optics/recorded-media/"
        f"{quote(entity_id, safe='')}/{_timestamp(start_time)}/"
        f"{_timestamp(end_time)}/{asset}"
    )
    return f"{path}?{urlencode(query)}" if query else path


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
    sources.extend(
        (
            {
                "content_type": "application/x-mpegURL",
                "remote_playback_only": True,
                "transport": "hls",
                "url": recorded_media_path(
                    entity_id, start_time, end_time, "master.m3u8"
                ),
            },
            {
                "content_type": "video/mp4",
                "remote_playback_only": True,
                "transport": "file",
                "url": recorded_media_path(
                    entity_id, start_time, end_time, "recording.mp4"
                ),
            },
        )
    )
    return payload


class RecordedMediaView(HomeAssistantView):
    """Permission-checked range proxy for receiver playback."""

    url = (
        "/api/camera_optics/recorded-media/{entity_id}/{start_time}/{end_time}/{asset}"
    )
    name = "api:camera_optics:recorded-media"

    async def get(
        self,
        request: web.Request,
        entity_id: str,
        start_time: str,
        end_time: str,
        asset: str,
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
        if not _valid_range(start, end) or not _valid_asset(asset):
            raise web.HTTPBadRequest()
        provider_query = tuple(
            (key, value)
            for key, value in request.query.items()
            if key != SIGN_QUERY_PARAM
        )
        try:
            resource = await runtime_from_hass(
                request.app[KEY_HASS]
            ).recorded_media.async_resolve(entity_id, start, end, asset, provider_query)
        except HomeAssistantError as err:
            raise web.HTTPBadGateway() from err
        if asset.endswith(".m3u8"):
            manifest = await fetch_media_text(
                request,
                url=resource.url,
                headers=resource.headers,
                verify_ssl=resource.verify_ssl,
            )
            return web.Response(
                text=_rewrite_manifest(
                    request.app[KEY_HASS], manifest, entity_id, start, end
                ),
                content_type="application/vnd.apple.mpegurl",
                headers={"Cache-Control": "no-store"},
            )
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


def _valid_asset(asset: str) -> bool:
    return _HLS_ASSET.fullmatch(asset) is not None


def _rewrite_manifest(
    hass: HomeAssistant,
    manifest: str,
    entity_id: str,
    start_time: float,
    end_time: float,
) -> str:
    """Sign every receiver request named by one provider HLS manifest."""

    def signed_uri(uri: str) -> str:
        parsed = urlsplit(uri)
        asset = parsed.path.rsplit("/", 1)[-1]
        if not _valid_asset(asset):
            raise web.HTTPBadGateway()
        query = tuple(
            (key, value)
            for key, value in parse_qsl(parsed.query, keep_blank_values=True)
            if key != SIGN_QUERY_PARAM
        )
        return async_sign_path(
            hass,
            recorded_media_path(entity_id, start_time, end_time, asset, query),
            timedelta(hours=1),
        )

    rewritten: list[str] = []
    for line in manifest.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("#"):
            line = signed_uri(stripped)
        elif 'URI="' in line:
            line = _HLS_URI.sub(
                lambda match: f'URI="{signed_uri(match.group(1))}"', line
            )
        rewritten.append(line)
    return "\n".join(rewritten) + "\n"


def _timestamp(value: float) -> str:
    return f"{value:.6f}".rstrip("0").rstrip(".")


@callback
def async_register(hass: HomeAssistant) -> None:
    hass.http.register_view(RecordedMediaView())
