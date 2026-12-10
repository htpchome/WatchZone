"""Frigate recorded-media resources for receiver-safe backend proxying."""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from yarl import URL

from ..media import PlaybackSource, RecordedMediaProvider, RecordedMediaResource
from .source import async_resolve_source


class FrigateRecordedMediaProvider:
    """Resolve one recording range without exposing Frigate authentication."""

    async def async_resolve_recorded_media(
        self,
        hass: HomeAssistant,
        entity_id: str,
        start_time: float,
        end_time: float,
        asset: str,
    ) -> RecordedMediaResource:
        source = await async_resolve_source(hass, entity_id)
        url = URL(source.base_url)
        upstream_asset = "clip.mp4" if asset == "recording.mp4" else asset
        for segment in (
            "api" if asset == "recording.mp4" else "vod",
            source.camera_name,
            "start",
            _timestamp(start_time),
            "end",
            _timestamp(end_time),
            upstream_asset,
        ):
            url /= segment
        return RecordedMediaResource(
            url=str(url),
            headers=await source.client.get_auth_headers(),
            content_type=_content_type(asset),
            filename=asset,
            verify_ssl=source.client.validate_ssl,
        )


def recording_playback_sources(
    vod_base: str, file_url: str, revision: str | None = None
) -> tuple[PlaybackSource, ...]:
    """Keep audio first; allow silent playback of mixed-audio recording ranges."""
    query = f"?v={revision}" if revision else ""
    return (
        PlaybackSource(
            f"{vod_base}/index.m3u8{query}", "application/vnd.apple.mpegurl", "hls"
        ),
        PlaybackSource(
            f"{vod_base}/index-v1.m3u8{query}", "application/vnd.apple.mpegurl", "hls"
        ),
        PlaybackSource(file_url, "video/mp4", "file"),
    )


def _timestamp(value: float) -> str:
    return f"{value:.6f}".rstrip("0").rstrip(".")


def _content_type(asset: str) -> str:
    if asset.endswith(".m3u8"):
        return "application/vnd.apple.mpegurl"
    if asset.endswith(".ts"):
        return "video/mp2t"
    return "video/mp4"


recorded_media: RecordedMediaProvider = FrigateRecordedMediaProvider()
