"""Authenticated receiver-safe recorded-media boundary."""

from __future__ import annotations

import math
import re
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import asdict
from datetime import timedelta
from time import monotonic
from typing import Any
from urllib.parse import quote

import voluptuous as vol
from aiohttp import web
from aiohttp.helpers import content_disposition_header
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.http.auth import async_sign_path
from homeassistant.components.http.const import KEY_HASS_REFRESH_TOKEN_ID, KEY_HASS_USER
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
from ..providers.media import (
    ACTIVITY_MEDIA_PREFIX,
    ActivityMediaDownload,
    ActivityMediaFile,
    activity_media_path,
)
from . import runtime_from_hass
from .media_proxy import fetch_media_text, proxy_media_resource

_MAX_RECORDED_RANGE_SECONDS = 4200
_HLS_ASSET = re.compile(r"^[A-Za-z0-9_.-]+\.(?:m3u8|m4s|mp4|ts)$")
_HLS_URI = re.compile(r'URI="([^"]+)"')
_ACTIVITY_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}")
_ACTIVITY_IMAGES = {
    "review-thumbnail.webp",
    "review-preview.gif",
    "event-thumbnail.jpg",
    "event-snapshot.jpg",
    "event-annotated.jpg",
}
_IMAGE_FIELDS = (
    "thumbnail_url",
    "snapshot_url",
    "annotated_snapshot_url",
    "preview_url",
)
_ACTIVITY_SIGNATURES = "camera_optics_activity_media_signatures"
_ACTIVITY_SIGNATURE_TTL = timedelta(hours=1)


def sign_activity_media_images(
    hass: HomeAssistant, payload: dict[str, object], token_id: str | None
) -> dict[str, object]:
    """Sign provider-owned local images and keep URLs stable across list refreshes."""
    if token_id is None:
        return payload
    for field in _IMAGE_FIELDS:
        if isinstance(path := payload.get(field), str) and (
            path.startswith(ACTIVITY_MEDIA_PREFIX)
            or (
                payload.get("playback_only") is True
                and field == "thumbnail_url"
                and path.startswith("/api/")
            )
        ):
            payload[field] = _sign_activity_media(hass, path, token_id)
    return payload


def _sign_activity_media(hass: HomeAssistant, path: str, token_id: str) -> str:
    signatures: OrderedDict[tuple[str, str], tuple[float, str]] = hass.data.setdefault(
        _ACTIVITY_SIGNATURES, OrderedDict()
    )
    key = (token_id, path)
    now = monotonic()
    if (cached := signatures.get(key)) and cached[0] > now:
        return cached[1]
    signed = async_sign_path(
        hass, path, _ACTIVITY_SIGNATURE_TTL, refresh_token_id=token_id
    )
    signatures[key] = (now + 3300, signed)
    signatures.move_to_end(key)
    if len(signatures) > 16384:
        signatures.popitem(last=False)
    return signed


class ActivityMediaView(HomeAssistantView):
    """Permission-checked review and individual event media."""

    url = ACTIVITY_MEDIA_PREFIX + "{entity_id}/{item_id}/{asset}"
    name = "api:camera_optics:activity-media"

    async def get(
        self, request: web.Request, entity_id: str, item_id: str, asset: str
    ) -> web.StreamResponse:
        """Stream an authorized camera's asset using its provider connection."""
        user = request.get(KEY_HASS_USER)
        if user is None or not user.permissions.check_entity(entity_id, POLICY_READ):
            raise web.HTTPForbidden()
        if not _ACTIVITY_ID.fullmatch(item_id) or not (
            asset in _ACTIVITY_IMAGES or _valid_asset(asset)
        ):
            raise web.HTTPBadRequest()
        hass = request.app[KEY_HASS]
        try:
            resource = await runtime_from_hass(
                hass
            ).recorded_media.async_resolve_activity(entity_id, item_id, asset)
        except HomeAssistantError as err:
            raise web.HTTPNotFound() from err
        if isinstance(resource, ActivityMediaFile):
            headers = {"Cache-Control": "private, no-store"}
            if request.query.get("download") == "true":
                headers["Content-Disposition"] = content_disposition_header(
                    "attachment", filename=resource.path.name
                )
            return web.FileResponse(resource.path, headers=headers)
        if isinstance(resource, ActivityMediaDownload):
            try:
                response = web.StreamResponse(
                    headers={
                        "Cache-Control": "private, no-store",
                        "Content-Type": resource.content_type,
                        "Content-Length": str(resource.content_length),
                        "Content-Disposition": content_disposition_header(
                            "attachment", filename=resource.filename
                        ),
                    },
                )
                await response.prepare(request)
                async for chunk in resource.chunks:
                    await response.write(chunk)
                await response.write_eof()
                return response
            finally:
                resource.release()
        if asset.endswith(".m3u8"):
            token_id = request.get(KEY_HASS_REFRESH_TOKEN_ID)
            if not isinstance(token_id, str) or not token_id:
                raise web.HTTPForbidden()
            manifest = await fetch_media_text(
                request,
                url=resource.url,
                headers=resource.headers,
                verify_ssl=resource.verify_ssl,
            )
            return web.Response(
                text=_rewrite_manifest_uris(
                    manifest,
                    lambda child: _sign_activity_media(
                        hass, activity_media_path(entity_id, item_id, child), token_id
                    ),
                ),
                content_type=resource.content_type,
                headers={"Cache-Control": "no-store"},
            )
        return await proxy_media_resource(
            request,
            url=resource.url,
            headers=resource.headers,
            content_type=resource.content_type,
            filename=resource.filename,
            verify_ssl=resource.verify_ssl,
            private_cache=asset in _ACTIVITY_IMAGES,
            missing_is_not_found=True,
        )


def recorded_media_path(
    entity_id: str, start_time: float, end_time: float, asset: str
) -> str:
    """Return the frontend-signable path for one recorded range."""
    return (
        "/api/camera_optics/recorded-media/"
        f"{quote(entity_id, safe='')}/{_timestamp(start_time)}/"
        f"{_timestamp(end_time)}/{asset}"
    )


def add_remote_playback_source(
    payload: dict[str, object],
    entity_id: str,
    start_time: float,
    end_time: float,
) -> dict[str, object]:
    """Add one receiver-only source to an existing serialized media item."""
    if payload.get("playback_only") is True:
        return payload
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
        try:
            resource = await runtime_from_hass(
                request.app[KEY_HASS]
            ).recorded_media.async_resolve(entity_id, start, end, asset)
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

    return _rewrite_manifest_uris(
        manifest,
        lambda asset: async_sign_path(
            hass,
            recorded_media_path(entity_id, start_time, end_time, asset),
            timedelta(hours=1),
        ),
    )


def _rewrite_manifest_uris(manifest: str, sign_asset: Callable[[str], str]) -> str:
    def signed_uri(uri: str) -> str:
        asset = uri.split("?", 1)[0].rsplit("/", 1)[-1]
        if not _valid_asset(asset):
            raise web.HTTPBadGateway()
        return sign_asset(asset)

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


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/recorded_media/resolve_clip",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("clip_id"): vol.All(str, vol.Length(min=1, max=160)),
        vol.Required("quality"): vol.In(("low", "high")),
    }
)
@async_response
async def ws_resolve_archive_clip(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Resolve a finite archive source for a user authorized to view its camera."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "recorded_media_forbidden", "Camera access is not permitted"
        )
        return
    try:
        source = await runtime_from_hass(
            hass
        ).recorded_media.async_resolve_archive_clip(
            entity_id, msg["clip_id"], msg["quality"]
        )
    except HomeAssistantError:
        connection.send_error(
            msg["id"], "archive_clip_unavailable", "Recording clip is unavailable"
        )
        return
    connection.send_result(msg["id"], asdict(source))


@callback
def async_register(hass: HomeAssistant) -> None:
    hass.http.register_view(RecordedMediaView())
    hass.http.register_view(ActivityMediaView())
    async_register_command(hass, ws_resolve_archive_clip)
