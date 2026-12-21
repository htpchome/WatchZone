"""Provider-neutral recorded-media playback contract."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol
from urllib.parse import quote

from homeassistant.core import HomeAssistant

from ..const import DOMAIN

PlaybackTransport = Literal["file", "hls"]
ACTIVITY_MEDIA_PREFIX = f"/api/{DOMAIN}/activity-media/"


def activity_media_path(
    entity_id: str, item_id: str, asset: str, revision: str | None = None
) -> str:
    """Return a camera-scoped media URL for a provider's native item ID."""
    path = (
        f"{ACTIVITY_MEDIA_PREFIX}{quote(entity_id, safe='')}/"
        f"{quote(item_id, safe='')}/{asset}"
    )
    return f"{path}?v={quote(revision, safe='')}" if revision else path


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
    ) -> RecordedMediaResource:
        """Resolve one bounded recording range for backend proxying."""


class ActivityMediaProvider(Protocol):
    """Optional capability for camera-scoped review and event media."""

    async def async_resolve_activity_media(
        self, hass: HomeAssistant, entity_id: str, item_id: str, asset: str
    ) -> RecordedMediaResource:
        """Resolve a named review or event asset for an authorized camera."""
