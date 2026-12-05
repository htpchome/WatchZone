"""Provider-resolved recording query service."""

from __future__ import annotations

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..extensions import ProviderRegistry
from ..providers.media import RecordedMediaResource
from ..providers.recordings import (
    RecordingQuery,
    RecordingSegmentMedia,
    RecordingSegmentRequest,
    RecordingTimelineQuery,
    RecordingTimelineWindow,
    RecordingWindow,
)


class RecordingsService:
    """Resolve recordings without exposing provider details to the frontend."""

    def __init__(self, hass: HomeAssistant, providers: ProviderRegistry) -> None:
        self._hass = hass
        self._providers = providers

    async def async_list(
        self, entity_id: str, query: RecordingQuery
    ) -> RecordingWindow:
        """Return one camera's recording availability and selected day."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.recordings(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Recordings are unavailable for this camera")
        return await provider.async_list_recordings(self._hass, entity_id, query)

    async def async_resolve_segment(
        self, entity_id: str, request: RecordingSegmentRequest
    ) -> RecordingSegmentMedia:
        """Resolve one selected segment through the camera's provider."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.recordings(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Recording downloads are unavailable")
        return await provider.async_resolve_segment(self._hass, entity_id, request)

    async def async_close(self) -> None:
        """Release service resources."""

    async def async_timeline(
        self, entity_id: str, query: RecordingTimelineQuery
    ) -> RecordingTimelineWindow:
        """Return optional timeline enrichment without changing availability."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.recordings(entry.platform) if entry else None
        if provider is None:
            return RecordingTimelineWindow("unavailable", "unavailable", (), ())
        return await provider.async_get_timeline(self._hass, entity_id, query)

    async def async_preview(
        self, entity_id: str, preview_id: str
    ) -> RecordedMediaResource:
        """Resolve an existing preview through its camera's provider."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.recordings(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Recording previews are unavailable")
        return await provider.async_resolve_preview(self._hass, entity_id, preview_id)
