"""Provider-neutral recorded-media playback contract."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol
from urllib.parse import quote

from homeassistant.core import HomeAssistant

from ..const import DOMAIN

PlaybackTransport = Literal["file", "hls"]
RecordingQuality = Literal["low", "high"]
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
class ArchivePlaybackSource(PlaybackSource):
    """A named clip quality resolved only when selected for playback."""

    archive_entity_id: str
    archive_clip_id: str
    quality: RecordingQuality


class ArchivePlaybackProvider(Protocol):
    """Resolve a provider-owned archive clip for authorized playback."""

    async def async_resolve_archive_clip(
        self,
        hass: HomeAssistant,
        entity_id: str,
        clip_id: str,
        quality: RecordingQuality,
    ) -> PlaybackSource:
        """Resolve one quality on demand."""


@dataclass(frozen=True, slots=True)
class ArchiveFolderCatalog:
    """The recording format and camera-owned Media Browser folders."""

    recording_format: str
    source: str | None
    camera: str | None
    native: dict[RecordingQuality, str]


class ArchiveFolderProvider(Protocol):
    """Optional folder assignment support for a camera archive."""

    def folder_catalog(
        self, hass: HomeAssistant, entity_id: str
    ) -> ArchiveFolderCatalog | None:
        """Return the camera's selectable folders, or None if it is ineligible."""


@dataclass(frozen=True, slots=True)
class RecordedMediaResource:
    """One authenticated upstream recording range for receiver playback."""

    url: str
    headers: dict[str, str]
    content_type: str
    filename: str
    verify_ssl: bool


@dataclass(frozen=True, slots=True)
class ActivityMediaDownload:
    """An open file stream owned by the provider's authenticated client."""

    chunks: AsyncIterator[bytes]
    content_length: int
    content_type: str
    filename: str
    release: Callable[[], None]


@dataclass(frozen=True, slots=True)
class ActivityMediaFile:
    """A verified local video file."""

    path: Path


ActivityMediaResource = (
    RecordedMediaResource | ActivityMediaDownload | ActivityMediaFile
)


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
    ) -> ActivityMediaResource:
        """Resolve a named review or event asset for an authorized camera."""
