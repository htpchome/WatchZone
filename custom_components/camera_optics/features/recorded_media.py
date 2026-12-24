"""Provider-resolved receiver-safe recorded media."""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..extensions import ProviderRegistry
from ..providers.media import (
    ActivityMediaResource,
    PlaybackSource,
    RecordedMediaResource,
    RecordingQuality,
)
from .archive_folders import assigned_archive_extension


class RecordedMediaService:
    """Resolve recorded ranges without exposing provider details."""

    def __init__(self, hass: HomeAssistant, providers: ProviderRegistry) -> None:
        self._hass = hass
        self._providers = providers

    async def async_resolve(
        self, entity_id: str, start_time: float, end_time: float, asset: str
    ) -> RecordedMediaResource:
        """Resolve a bounded recording range through the camera owner."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.recorded_media(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Recorded media is unavailable for this camera")
        return await provider.async_resolve_recorded_media(
            self._hass, entity_id, start_time, end_time, asset
        )

    async def async_resolve_archive_clip(
        self, entity_id: str, clip_id: str, quality: RecordingQuality
    ) -> PlaybackSource:
        """Resolve a clip through the selected camera's archive provider."""
        assigned = assigned_archive_extension(self._hass, self._providers, entity_id)
        provider = assigned.archive_playback if assigned else None
        if provider is None:
            entry = er.async_get(self._hass).async_get(entity_id)
            provider = (
                self._providers.archive_playback(entry.platform) if entry else None
            )
        if provider is None:
            raise HomeAssistantError("Archive playback is unavailable for this camera")
        return await provider.async_resolve_archive_clip(
            self._hass, entity_id, clip_id, quality
        )

    async def async_close(self) -> None:
        """Release service resources."""

    async def async_resolve_activity(
        self, entity_id: str, item_id: str, asset: str
    ) -> ActivityMediaResource:
        """Resolve an activity asset through the camera's provider."""
        assigned = assigned_archive_extension(self._hass, self._providers, entity_id)
        provider = assigned.activity_media if assigned else None
        if provider is None:
            entry = er.async_get(self._hass).async_get(entity_id)
            provider = self._providers.activity_media(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Activity media is unavailable for this camera")
        return await provider.async_resolve_activity_media(
            self._hass, entity_id, item_id, asset
        )
