"""Provider-neutral recorded-media playback contract."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol

from homeassistant.core import HomeAssistant

PlaybackTransport = Literal["file", "hls"]
RecordedMediaQuery = tuple[tuple[str, str], ...]


@dataclass(frozen=True, slots=True)
class PlaybackSource:
    """One authenticated recorded-media playback candidate."""

    url: str
    content_type: str
    transport: PlaybackTransport


@dataclass(frozen=True, slots=True)
class RecordedMediaResource:
    """One authenticated upstream recording range for receiver playback."""

    url: str
    headers: dict[str, str]
    content_type: str
    filename: str
    verify_ssl: bool


class RecordedMediaProvider(Protocol):
    """Optional provider capability for receiver-safe recorded media."""

    async def async_resolve_recorded_media(
        self,
        hass: HomeAssistant,
        entity_id: str,
        start_time: float,
        end_time: float,
        asset: str,
        query: RecordedMediaQuery = (),
    ) -> RecordedMediaResource:
        """Resolve one bounded recording range for backend proxying."""
