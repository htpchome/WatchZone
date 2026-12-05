"""Read existing Frigate motion metadata and lightweight preview assets.

Only static preview files and cached frames are used. In particular, none of
the preview-clip endpoints that run FFmpeg on demand are called here.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import json
import math
import re
from collections.abc import Sequence
from typing import Literal
from urllib.parse import unquote, urlsplit

from aiohttp import ClientError
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from yarl import URL

from ...const import DOMAIN
from ..live import ProviderPreparationError
from ..media import RecordedMediaResource
from ..recordings import (
    RecordingMotionSample,
    RecordingPreview,
    RecordingTimelineQuery,
    RecordingTimelineWindow,
)
from .http import async_request
from .source import FrigateSource, async_resolve_source

_MAX_METADATA_BYTES = 2 * 1024 * 1024
_MAX_MOTION_SAMPLES = 2000
_MAX_PREVIEW_VIDEOS = 32
_MAX_PREVIEW_FRAMES = 1200
_FRAME_CONTEXT_SECONDS = 300
_TIMESTAMP = re.compile(r"[0-9]{1,13}(?:\.[0-9]{1,6})?\Z")
_ASSET_ID = re.compile(r"[A-Za-z0-9_-]{1,160}\Z")
_Status = Literal["ready", "unavailable", "error"]


async def async_get_timeline(
    hass: HomeAssistant, entity_id: str, query: RecordingTimelineQuery
) -> RecordingTimelineWindow:
    """Independently enrich availability with motion and prebuilt previews."""
    source = await _resolve_source(hass, entity_id)
    motion_result, preview_result = await asyncio.gather(
        _optional_metadata(
            hass,
            source,
            "api/review/activity/motion",
            {
                "cameras": source.camera_name,
                "after": str(query.start_time),
                "before": str(query.end_time),
                "scale": str(query.scale_seconds),
            },
        ),
        _optional_metadata(
            hass,
            source,
            f"api/preview/{source.camera_name}/"
            f"start/{query.start_time}/end/{query.end_time}",
        ),
    )
    motion_status, motion_payload = motion_result
    preview_status, preview_payload = preview_result
    videos = _video_previews(entity_id, source, preview_payload, query)
    images: tuple[RecordingPreview, ...] = ()
    if not any(p.start_time <= query.preview_time <= p.end_time for p in videos):
        frame_start = max(query.start_time, query.preview_time - _FRAME_CONTEXT_SECONDS)
        frame_end = min(query.end_time, query.preview_time + _FRAME_CONTEXT_SECONDS)
        frame_status, frame_payload = await _optional_metadata(
            hass,
            source,
            f"api/preview/{source.camera_name}/"
            f"start/{frame_start}/end/{frame_end}/frames",
        )
        images = _image_previews(
            entity_id, source, frame_payload, frame_start, frame_end
        )
        if images:
            preview_status = "ready"
        elif preview_status != "error":
            preview_status = frame_status
    previews = tuple(sorted((*videos, *images), key=lambda p: p.start_time))
    if previews:
        preview_status = "ready"
    elif preview_status == "ready":
        preview_status = "unavailable"
    return RecordingTimelineWindow(
        motion_status=motion_status,
        preview_status=preview_status,
        motion=_motion_samples(source, motion_payload, query),
        previews=previews,
    )


async def async_resolve_preview(
    hass: HomeAssistant, entity_id: str, preview_id: str
) -> RecordedMediaResource:
    """Resolve a numeric asset identity exclusively beneath this camera."""
    kind, tokens = _decode_preview_id(preview_id)
    source = await _resolve_source(hass, entity_id)
    if kind == "v":
        filename = f"{tokens[0]}-{tokens[1]}.mp4"
        url = (
            URL(source.base_url) / "clips" / "previews" / source.camera_name / filename
        )
        content_type = "video/mp4"
    else:
        filename = f"preview_{source.camera_name}-{tokens[0]}.webp"
        url = URL(source.base_url) / "api" / "preview" / filename / "thumbnail.webp"
        content_type = "image/webp"
    return RecordedMediaResource(
        url=str(url),
        headers=await source.client.get_auth_headers(),
        content_type=content_type,
        filename=filename,
        verify_ssl=source.client.validate_ssl,
    )


async def _optional_metadata(
    hass: HomeAssistant,
    source: FrigateSource,
    path: str,
    params: dict[str, str] | None = None,
) -> tuple[_Status, object]:
    """Missing optional metadata does not fail the recording window."""
    try:
        response = await async_request(
            hass, source, "GET", path, params=params, accepted_errors={404}
        )
        try:
            if response.status == 404:
                return "unavailable", []
            data = bytearray()
            async for chunk in response.content.iter_chunked(64 * 1024):
                if len(data) + len(chunk) > _MAX_METADATA_BYTES:
                    return "error", []
                data.extend(chunk)
            payload = json.loads(data)
            if isinstance(payload, list):
                return "ready", payload
            return "error", []
        finally:
            response.release()
    except HomeAssistantError, ClientError, ValueError, UnicodeError, TimeoutError:
        return "error", []


def _motion_samples(
    source: FrigateSource, payload: object, query: RecordingTimelineQuery
) -> tuple[RecordingMotionSample, ...]:
    if not isinstance(payload, list):
        return ()
    samples: dict[float, RecordingMotionSample] = {}
    for raw in payload:
        if not isinstance(raw, dict) or raw.get("camera") != source.camera_name:
            continue
        start = _finite_number(raw.get("start_time"))
        level = _finite_number(raw.get("motion"))
        if start is None or level is None:
            continue
        end = min(start + query.scale_seconds, query.end_time)
        if end <= query.start_time or start >= query.end_time:
            continue
        samples[start] = RecordingMotionSample(
            max(start, query.start_time), end, min(100.0, max(0.0, level))
        )
        if len(samples) >= _MAX_MOTION_SAMPLES:
            break
    return tuple(samples[key] for key in sorted(samples))


def _video_previews(
    entity_id: str,
    source: FrigateSource,
    payload: object,
    query: RecordingTimelineQuery,
) -> tuple[RecordingPreview, ...]:
    if not isinstance(payload, list):
        return ()
    videos: dict[str, RecordingPreview] = {}
    for raw in payload:
        if not isinstance(raw, dict) or raw.get("camera") != source.camera_name:
            continue
        src = raw.get("src")
        if not isinstance(src, str) or raw.get("type") != "video/mp4":
            continue
        parsed = urlsplit(src)
        if parsed.scheme or parsed.netloc or parsed.query or parsed.fragment:
            continue
        prefix = f"/clips/previews/{source.camera_name}/"
        path = unquote(parsed.path)
        if not path.startswith(prefix) or not path.endswith(".mp4"):
            continue
        tokens = path[len(prefix) : -4].split("-")
        if not _valid_tokens("v", tokens):
            continue
        start, end = (float(token) for token in tokens)
        reported_start = _finite_number(raw.get("start"))
        reported_end = _finite_number(raw.get("end"))
        if reported_start != start or reported_end != end:
            continue
        if end <= query.start_time or start >= query.end_time:
            continue
        preview = _preview(entity_id, "v", tokens, start, end)
        videos[preview.id] = preview
        if len(videos) >= _MAX_PREVIEW_VIDEOS:
            break
    return tuple(videos.values())


def _image_previews(
    entity_id: str,
    source: FrigateSource,
    payload: object,
    start_time: float,
    end_time: float,
) -> tuple[RecordingPreview, ...]:
    if not isinstance(payload, list):
        return ()
    prefix = f"preview_{source.camera_name}-"
    frames: dict[float, str] = {}
    for raw in payload:
        if (
            not isinstance(raw, str)
            or not raw.startswith(prefix)
            or not raw.endswith(".webp")
        ):
            continue
        token = raw[len(prefix) : -5]
        if not _valid_tokens("i", [token]):
            continue
        timestamp = float(token)
        if start_time <= timestamp <= end_time:
            frames[timestamp] = token
        if len(frames) >= _MAX_PREVIEW_FRAMES:
            break
    times = sorted(frames)
    return tuple(
        _preview(
            entity_id,
            "i",
            [frames[timestamp]],
            timestamp,
            times[index + 1] if index + 1 < len(times) else timestamp + 30,
        )
        for index, timestamp in enumerate(times)
    )


def _preview(
    entity_id: str, kind: str, tokens: list[str], start: float, end: float
) -> RecordingPreview:
    identifier = (
        base64.urlsafe_b64encode(
            json.dumps([kind, *tokens], separators=(",", ":")).encode("ascii")
        )
        .decode("ascii")
        .rstrip("=")
    )
    return RecordingPreview(
        id=identifier,
        kind="video" if kind == "v" else "image",
        start_time=start,
        end_time=end,
        url=f"/api/{DOMAIN}/recordings/preview/{entity_id}/{identifier}",
        content_type="video/mp4" if kind == "v" else "image/webp",
    )


def _decode_preview_id(preview_id: str) -> tuple[str, list[str]]:
    if not _ASSET_ID.fullmatch(preview_id):
        raise HomeAssistantError("Invalid recording preview identity")
    try:
        value = json.loads(
            base64.urlsafe_b64decode(preview_id + "=" * (-len(preview_id) % 4))
        )
    except (ValueError, UnicodeError, binascii.Error) as err:
        raise HomeAssistantError("Invalid recording preview identity") from err
    if (
        not isinstance(value, list)
        or not value
        or value[0] not in ("v", "i")
        or not _valid_tokens(value[0], value[1:])
    ):
        raise HomeAssistantError("Invalid recording preview identity")
    return value[0], value[1:]


def _valid_tokens(kind: str, tokens: Sequence[object]) -> bool:
    if len(tokens) != (2 if kind == "v" else 1):
        return False
    if any(
        not isinstance(token, str) or not _TIMESTAMP.fullmatch(token)
        for token in tokens
    ):
        return False
    values = [float(str(token)) for token in tokens]
    return kind != "v" or 0 < values[1] - values[0] <= 4200


def _finite_number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value) if math.isfinite(value) else None


async def _resolve_source(hass: HomeAssistant, entity_id: str) -> FrigateSource:
    """Resolve once and translate preparation errors at the provider boundary."""
    try:
        source = await async_resolve_source(hass, entity_id)
    except ProviderPreparationError as err:
        raise HomeAssistantError("Recording previews are unavailable") from err
    camera = source.camera_name
    if (
        not camera
        or camera in (".", "..")
        or len(camera) > 255
        or any(character in "/\\" or ord(character) < 32 for character in camera)
    ):
        raise HomeAssistantError("Invalid recording camera identity")
    return source
