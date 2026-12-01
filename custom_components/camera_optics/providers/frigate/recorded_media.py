"""Frigate recorded-media resources for receiver-safe backend proxying."""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from yarl import URL

from ..media import RecordedMediaProvider, RecordedMediaResource
from .source import async_resolve_source


class FrigateRecordedMediaProvider:
    """Resolve one recording range without exposing Frigate authentication."""

    async def async_resolve_recorded_media(
        self,
        hass: HomeAssistant,
        entity_id: str,
        start_time: float,
        end_time: float,
    ) -> RecordedMediaResource:
        source = await async_resolve_source(hass, entity_id)
        url = URL(source.base_url)
        for segment in (
            "api",
            source.camera_name,
            "start",
            _timestamp(start_time),
            "end",
            _timestamp(end_time),
            "clip.mp4",
        ):
            url /= segment
        return RecordedMediaResource(
            url=str(url),
            headers=await source.client.get_auth_headers(),
            content_type="video/mp4",
            filename="recording.mp4",
            verify_ssl=source.client.validate_ssl,
        )


def _timestamp(value: float) -> str:
    return f"{value:.6f}".rstrip("0").rstrip(".")


recorded_media: RecordedMediaProvider = FrigateRecordedMediaProvider()
