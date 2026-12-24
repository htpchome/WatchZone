"""Normalize Home Assistant's Reolink Media Source archive."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from dataclasses import dataclass, replace
from datetime import date, datetime
from hashlib import sha256
from time import monotonic
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from homeassistant.components import media_source
from homeassistant.components.media_player.browse_media import BrowseMedia
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..media import (
    ActivityMediaDownload,
    ArchivePlaybackSource,
    PlaybackSource,
    RecordedMediaResource,
    RecordingQuality,
    activity_media_path,
)
from ..recordings import (
    RecordingAvailabilitySpan,
    RecordingHour,
    RecordingQuery,
    RecordingSegmentMedia,
    RecordingSegmentRequest,
    RecordingSpan,
    RecordingTimelineQuery,
    RecordingTimelineWindow,
    RecordingWindow,
)
from ..reviews import ReviewItem, ReviewQuery, ReviewTrackingDetails
from .camera import PROVIDER

_ROOT = "media-source://reolink/"
_ALERTS = {"person", "cry", "crying", "baby_crying", "doorbell", "visitor"}
_CACHE_TTL = 55
_DAYS = 31
_DOWNLOAD_ASSET = "review-clip.mp4"


@dataclass(frozen=True, slots=True)
class Archive:
    entry: str
    channel: int
    streams: tuple[str, ...]

    def folder(self, kind: str, stream: str, *parts: int) -> str:
        return _ROOT + "|".join(
            map(str, (kind, self.entry, self.channel, stream, *parts))
        )


@dataclass(frozen=True, slots=True)
class Clip:
    id: str
    media_id: str
    start: float
    end: float
    labels: tuple[str, ...]
    thumbnail: str | None


def _archive(hass: HomeAssistant, entity_id: str) -> Archive | None:
    entity = er.async_get(hass).async_get(entity_id)
    if (
        entity is None
        or entity.domain != "camera"
        or entity.platform != PROVIDER
        or not entity.config_entry_id
    ):
        return None
    config = hass.config_entries.async_get_entry(entity.config_entry_id)
    parts = entity.unique_id.split("_")
    if config is None or config.state is not ConfigEntryState.LOADED or len(parts) < 3:
        return None
    # HA stores either a channel number or a hub camera UID in this position.
    host = config.runtime_data.host
    channel = (
        int(parts[1])
        if parts[1].isdecimal() and len(parts[1]) <= 3
        else host.api.channel_for_uid(parts[1])
    )
    if (
        channel is None
        or not host.api.supported(channel, "replay")
        or not host.api.hdd_info
    ):
        return None
    streams = ("sub", "main") if host.api.supported(channel, "sub") else ("main",)
    return Archive(config.entry_id, channel, streams)


def _clip(
    item: BrowseMedia, archive: Archive, day: date, zone: ZoneInfo
) -> Clip | None:
    media_id = item.media_content_id
    parts = media_id.removeprefix(_ROOT).split("|", 6)
    if not media_id.startswith(_ROOT) or len(parts) != 7 or parts[0] != "FILE":
        return None
    try:
        start, end = (
            datetime.strptime(value, "%Y%m%d%H%M%S").replace(tzinfo=zone).timestamp()
            for value in parts[-2:]
        )
    except ValueError:
        return None
    if end < start:
        return None
    labels = tuple(
        dict.fromkeys(
            label.lower()
            for label in item.title.split()[2:]
            if label.lower() not in {"timer", "none", "unknown"}
        )
    )
    return Clip(
        f"{day.isoformat()}-{sha256(media_id.encode()).hexdigest()[:24]}",
        media_id,
        start,
        end,
        labels,
        item.thumbnail
        if item.thumbnail
        and item.thumbnail.startswith(
            f"/api/reolink/thumbnail/{archive.entry}/{archive.channel}/"
        )
        else None,
    )


def _matching_quality(clip: Clip, variants: tuple[Clip, ...]) -> Clip | None:
    """Find the same recording across streams with independently rounded times."""
    best: Clip | None = None
    best_rank: tuple[float, bool] | None = None
    ambiguous = False
    labels = set(clip.labels)
    for variant in variants:
        start_delta = abs(variant.start - clip.start)
        end_delta = abs(variant.end - clip.end)
        if start_delta > 2 or end_delta > 2:
            continue
        variant_labels = set(variant.labels)
        if bool(labels) != bool(variant_labels):
            continue
        if start_delta or end_delta:
            overlap = min(variant.end, clip.end) - max(variant.start, clip.start)
            if overlap <= 0 or (labels and not labels.intersection(variant_labels)):
                continue
        rank = (start_delta + end_delta, labels != variant_labels)
        if best_rank is None or rank < best_rank:
            best, best_rank, ambiguous = variant, rank, False
        elif rank == best_rank:
            ambiguous = True
    return None if ambiguous else best


class ArchiveProvider:
    """Share bounded day listings across playback, Reviews and Recordings."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._hass = hass
        self._folders: OrderedDict[str, tuple[float, tuple[BrowseMedia, ...]]] = (
            OrderedDict()
        )
        self._pending: dict[str, asyncio.Task[tuple[BrowseMedia, ...]]] = {}
        self._entry_locks: dict[str, asyncio.Lock] = {}

    def _zone(self) -> ZoneInfo:
        return ZoneInfo(self._hass.config.time_zone)

    async def _folder(self, entry: str, path: str) -> tuple[BrowseMedia, ...]:
        cached = self._folders.get(path)
        if cached and monotonic() < cached[0]:
            self._folders.move_to_end(path)
            return cached[1]
        if (pending := self._pending.get(path)) is None:
            lock = self._entry_locks.setdefault(entry, asyncio.Lock())

            async def browse() -> tuple[BrowseMedia, ...]:
                try:
                    # The upstream dependency is optional at CameraOptics startup.
                    from reolink_aio.exceptions import ReolinkError  # type: ignore[import-not-found]

                    try:
                        async with asyncio.timeout(30):
                            async with lock:
                                result = await media_source.async_browse_media(
                                    self._hass, path
                                )
                    except (ReolinkError, TimeoutError) as err:
                        raise HomeAssistantError(
                            "Reolink archive listing failed"
                        ) from err
                    children = tuple(result.children or ())
                    self._folders[path] = (monotonic() + _CACHE_TTL, children)
                    self._folders.move_to_end(path)
                    while len(self._folders) > 96:
                        self._folders.popitem(last=False)
                    return children
                finally:
                    self._pending.pop(path, None)

            pending = self._hass.async_create_task(browse())
            self._pending[path] = pending
        return await asyncio.shield(pending)

    async def _days(self, archive: Archive) -> tuple[date, ...]:
        scope = archive.folder("DAY", archive.streams[0]) + "|"
        folders = await self._folder(
            archive.entry, archive.folder("RES", archive.streams[0])
        )
        days = []
        for child in folders:
            if child.media_content_id.startswith(scope):
                try:
                    days.append(
                        date(*map(int, child.media_content_id[len(scope) :].split("|")))
                    )
                except TypeError, ValueError:
                    continue
        return tuple(sorted(set(days), reverse=True))

    async def _index(self, archive: Archive) -> tuple[Archive, tuple[date, ...]]:
        days = await self._days(archive)
        if days or len(archive.streams) == 1:
            return archive, days
        # A camera can support a fluent feed without recording it to storage.
        high_only = replace(archive, streams=("main",))
        return high_only, await self._days(high_only)

    async def _clips(
        self, archive: Archive, day: date, stream: str
    ) -> tuple[Clip, ...]:
        path = archive.folder("DAY", stream, day.year, day.month, day.day)
        prefix = archive.folder("FILE", stream) + "|"
        clips = {}
        zone = self._zone()
        for child in await self._folder(archive.entry, path):
            if child.can_play and child.media_content_id.startswith(prefix):
                if (clip := _clip(child, archive, day, zone)) is not None:
                    clips[clip.id] = clip
        return tuple(sorted(clips.values(), key=lambda clip: (-clip.start, clip.id)))

    @staticmethod
    def _sources(
        entity_id: str, archive: Archive, clip: Clip
    ) -> tuple[PlaybackSource, ...]:
        return tuple(
            ArchivePlaybackSource(
                "",
                "application/vnd.apple.mpegurl",
                "hls",
                entity_id,
                clip.id,
                "low" if stream == "sub" else "high",
            )
            for stream in archive.streams
        )

    async def _find_clip(
        self, hass: HomeAssistant, entity_id: str, clip_id: str
    ) -> tuple[Archive, date, Clip] | None:
        archive = _archive(hass, entity_id)
        try:
            day = date.fromisoformat(clip_id[:10])
        except ValueError:
            return None
        if (
            not archive
            or not 0 <= (datetime.now(self._zone()).date() - day).days <= _DAYS
        ):
            return None
        archive, _ = await self._index(archive)
        clips = await self._clips(archive, day, archive.streams[0])
        clip = next((item for item in clips if item.id == clip_id), None)
        return (archive, day, clip) if clip is not None else None

    async def async_resolve_archive_clip(
        self,
        hass: HomeAssistant,
        entity_id: str,
        clip_id: str,
        quality: RecordingQuality,
    ) -> PlaybackSource:
        match = await self._find_clip(hass, entity_id, clip_id)
        if match is None:
            raise HomeAssistantError("Recording clip is unavailable")
        archive, day, clip = match
        stream = "sub" if quality == "low" else "main"
        if stream not in archive.streams:
            raise HomeAssistantError("Recording clip is unavailable")
        if stream != archive.streams[0]:
            variants = await self._clips(archive, day, stream)
            variant = _matching_quality(clip, variants)
            if variant is None:
                raise HomeAssistantError(
                    "This clip is unavailable at the selected resolution"
                )
            clip = variant
        from reolink_aio.exceptions import ReolinkError

        try:
            result = await media_source.async_resolve_media(hass, clip.media_id, None)
        except ReolinkError as err:
            raise HomeAssistantError("Reolink archive playback failed") from err
        path = urlsplit(result.url)
        if (
            path.scheme
            or path.netloc
            or not path.path.startswith(("/api/reolink/", "/api/hls/"))
        ):
            raise HomeAssistantError(
                "Home Assistant did not provide a local recording URL"
            )
        if path.path.endswith(".m3u8"):
            return PlaybackSource(result.url, "application/vnd.apple.mpegurl", "hls")
        return PlaybackSource(result.url, result.mime_type, "file")

    async def async_list_review_dates(
        self, hass: HomeAssistant, entity_id: str, timezone: str
    ) -> tuple[str, ...]:
        if (archive := _archive(hass, entity_id)) is None:
            return ()
        _, days = await self._index(archive)
        return tuple(day.isoformat() for day in days)

    async def async_list_reviews(
        self, hass: HomeAssistant, entity_id: str, query: ReviewQuery
    ) -> list[ReviewItem]:
        if (archive := _archive(hass, entity_id)) is None:
            return []
        zone = self._zone()
        after = datetime.fromtimestamp(query.after, zone).date()
        before = datetime.fromtimestamp(query.before, zone).date()
        items: list[ReviewItem] = []
        archive, days = await self._index(archive)
        for day in days:
            if after <= day <= before:
                for clip in await self._clips(archive, day, archive.streams[0]):
                    if clip.labels and query.after <= clip.start < query.before:
                        item = self._review(entity_id, archive, clip)
                        if query.classification in (None, item.classification):
                            items.append(item)
                            if len(items) >= query.limit:
                                return items
        return items

    def _review(self, entity_id: str, archive: Archive, clip: Clip) -> ReviewItem:
        return ReviewItem(
            id=clip.id,
            camera=entity_id,
            labels=clip.labels,
            sub_labels=(),
            classification="alert"
            if _ALERTS.intersection(clip.labels)
            else "detection",
            start_time=clip.start,
            end_time=clip.end,
            media_start_time=clip.start,
            media_end_time=clip.end,
            related_event_ids=(),
            reviewed=False,
            analysis_title=None,
            analysis_description=None,
            analysis_score=None,
            score=None,
            analysis_concerns=(),
            preview_url=None,
            thumbnail_url=clip.thumbnail,
            snapshot_url=None,
            clip_url=None,
            download_url=activity_media_path(entity_id, clip.id, _DOWNLOAD_ASSET),
            playback_sources=self._sources(entity_id, archive, clip),
            preferred_transport="hls",
            zones=(),
            revision=clip.id,
            playback_only=True,
        )

    async def async_get_review(
        self, hass: HomeAssistant, entity_id: str, review_id: str
    ) -> ReviewItem | None:
        match = await self._find_clip(hass, entity_id, review_id)
        if match is None:
            return None
        archive, _, clip = match
        return self._review(entity_id, archive, clip) if clip.labels else None

    async def async_resolve_activity_media(
        self, hass: HomeAssistant, entity_id: str, item_id: str, asset: str
    ) -> ActivityMediaDownload:
        """Open the saved event file through the configured Reolink client."""
        match = (
            await self._find_clip(hass, entity_id, item_id)
            if asset == _DOWNLOAD_ASSET
            else None
        )
        if match is None or not match[2].labels:
            raise HomeAssistantError("Review download is unavailable")
        archive, _, clip = match
        config = hass.config_entries.async_get_entry(archive.entry)
        if config is None or config.state is not ConfigEntryState.LOADED:
            raise HomeAssistantError("Reolink archive is unavailable")

        from reolink_aio.exceptions import ReolinkError

        _, _, _, stream, filename, start, end = clip.media_id.removeprefix(_ROOT).split(
            "|", 6
        )
        download_name = f"{entity_id}-{start}.mp4"
        try:
            download = await config.runtime_data.host.api.download_vod(
                filename,
                wanted_filename=download_name,
                start_time=start,
                end_time=end,
                channel=archive.channel,
                stream=stream,
            )
        except ReolinkError, TimeoutError:
            raise HomeAssistantError("Reolink review download failed") from None
        return ActivityMediaDownload(
            download.stream.iter_chunked(64 * 1024),
            download.length,
            "video/mp4",
            download_name,
            download.close,
        )

    async def async_set_reviewed(
        self, hass: HomeAssistant, entity_id: str, review_id: str, reviewed: bool
    ) -> None:
        raise HomeAssistantError("This archive does not provide review state")

    async def async_get_tracking_details(
        self, hass: HomeAssistant, entity_id: str, review_id: str
    ) -> ReviewTrackingDetails:
        raise HomeAssistantError("This archive does not provide tracking details")

    async def async_resolve_segment(
        self, hass: HomeAssistant, entity_id: str, request: RecordingSegmentRequest
    ) -> RecordingSegmentMedia:
        raise HomeAssistantError("This archive does not provide recording downloads")

    async def async_get_timeline(
        self, hass: HomeAssistant, entity_id: str, query: RecordingTimelineQuery
    ) -> RecordingTimelineWindow:
        return RecordingTimelineWindow("unavailable", "unavailable", (), ())

    async def async_resolve_preview(
        self, hass: HomeAssistant, entity_id: str, preview_id: str
    ) -> RecordedMediaResource:
        raise HomeAssistantError("This archive does not provide recording previews")

    async def async_list_recordings(
        self, hass: HomeAssistant, entity_id: str, query: RecordingQuery
    ) -> RecordingWindow:
        if (archive := _archive(hass, entity_id)) is None:
            return RecordingWindow((), ())
        archive, days = await self._index(archive)
        selected = date.fromisoformat(query.selected_date)
        if selected not in days:
            return RecordingWindow(tuple(day.isoformat() for day in days), ())
        clips = await self._clips(archive, selected, archive.streams[0])
        return RecordingWindow(
            tuple(day.isoformat() for day in days),
            tuple(
                RecordingHour(
                    id=clip.id,
                    camera=entity_id,
                    start_time=clip.start,
                    end_time=clip.end,
                    duration=clip.end - clip.start,
                    timeline_start_time=clip.start,
                    timeline_end_time=clip.end,
                    spans=(RecordingSpan(clip.start, clip.end, 0),),
                    selection_start_time=clip.start,
                    selection_end_time=clip.end,
                    selection_spans=(RecordingAvailabilitySpan(clip.start, clip.end),),
                    markers=(),
                    playback_sources=self._sources(entity_id, archive, clip),
                    preferred_transport="hls",
                    download_url="",
                    revision=clip.id,
                    playback_only=True,
                )
                for clip in clips
                if not clip.labels
            ),
        )
