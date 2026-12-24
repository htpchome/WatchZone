"""Normalize Home Assistant's Reolink Media Source archive."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from functools import lru_cache
from hashlib import sha256
from time import monotonic
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from homeassistant.components import media_source
from homeassistant.components.media_player.browse_media import BrowseMedia
from homeassistant.components.media_player.errors import BrowseError
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..local_media import LOCAL_MEDIA_ROOT, confined_path, local_media_path
from ..media import (
    ActivityMediaDownload,
    ActivityMediaFile,
    ActivityMediaResource,
    ArchiveFolderCatalog,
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
_QUALITY: dict[str, RecordingQuality] = {"sub": "low", "main": "high"}
_STREAM = {quality: stream for stream, quality in _QUALITY.items()}
_LOCAL_ASSETS = {f"archive-{quality}.mp4": quality for quality in _STREAM}


@dataclass(frozen=True, slots=True)
class Archive:
    entry: str
    channel: int
    streams: tuple[str, ...]
    local_folders: tuple[tuple[str, str], ...] = ()
    manual: bool = False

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


def _archive(
    hass: HomeAssistant, entity_id: str, *, allow_without_storage: bool = False
) -> Archive | None:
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
    if channel is None:
        return None
    if not host.api.supported(channel, "replay") or not host.api.hdd_info:
        return Archive(config.entry_id, channel, ()) if allow_without_storage else None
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
    labels = _labels(item.title.split()[2:])
    return Clip(
        _clip_id(day, media_id),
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


def _labels(labels: list[str]) -> tuple[str, ...]:
    return tuple(
        dict.fromkeys(
            label.lower()
            for label in labels
            if label.lower() not in {"timer", "none", "unknown"}
        )
    )


def _clip_id(day: date, media_id: str) -> str:
    return f"{day.isoformat()}-{sha256(media_id.encode()).hexdigest()[:24]}"


@lru_cache(maxsize=4096)
def _copied_clip_metadata(
    filename: str, zone: ZoneInfo
) -> tuple[date, float, float, tuple[str, ...]] | None:
    """Reuse metadata when the same copied files appear in calendar and day lists."""
    if not filename.lower().endswith(".mp4"):
        return None
    try:
        from reolink_aio.typings import parse_file_name  # type: ignore[import-not-found]
    except ImportError:
        return None

    try:
        parsed = parse_file_name(filename)
    except ValueError, KeyError:
        return None
    if parsed is None:
        return None
    start = datetime.combine(parsed.date, parsed.start, zone)
    end = datetime.combine(parsed.date, parsed.end, zone)
    if end < start:
        end += timedelta(days=1)
    return (
        parsed.date,
        start.timestamp(),
        end.timestamp(),
        _labels([trigger.name for trigger in parsed.triggers]),
    )


def _local_clip(item: BrowseMedia, zone: ZoneInfo) -> Clip | None:
    """Read the capture time and triggers from an original Reolink MP4 name."""
    metadata = _copied_clip_metadata(item.title, zone) if item.can_play else None
    if metadata is None:
        return None
    day, start, end, labels = metadata
    return Clip(
        _clip_id(day, item.media_content_id),
        item.media_content_id,
        start,
        end,
        labels,
        None,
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

    def __init__(
        self,
        hass: HomeAssistant,
        assignments: Callable[[str], dict[RecordingQuality, str]] | None = None,
    ) -> None:
        self._hass = hass
        self._assignments = assignments
        self._folders: OrderedDict[str, tuple[float, tuple[BrowseMedia, ...]]] = (
            OrderedDict()
        )
        self._pending: dict[str, asyncio.Task[tuple[BrowseMedia, ...]]] = {}
        self._entry_locks: dict[str, asyncio.Lock] = {}

    def _zone(self) -> ZoneInfo:
        return ZoneInfo(self._hass.config.time_zone)

    def folder_catalog(
        self, hass: HomeAssistant, entity_id: str
    ) -> ArchiveFolderCatalog | None:
        archive = _archive(hass, entity_id)
        if archive is None:
            return ArchiveFolderCatalog("Reolink", None, None, {})
        return ArchiveFolderCatalog(
            recording_format="Reolink",
            source=_ROOT.removesuffix("/"),
            camera=f"{_ROOT}CAM|{archive.entry}|{archive.channel}",
            native={
                quality: archive.folder("RES", stream)
                for quality, stream in _STREAM.items()
                if stream in archive.streams
            },
        )

    def _camera_archive(self, hass: HomeAssistant, entity_id: str) -> Archive | None:
        selected = self._assignments(entity_id) if self._assignments else {}
        if not selected:
            return _archive(hass, entity_id)
        archive = _archive(hass, entity_id, allow_without_storage=True)
        folders: list[tuple[str, str]] = []
        streams = []
        for quality, stream in _STREAM.items():
            folder = selected.get(quality)
            if (
                archive
                and stream in archive.streams
                and folder == archive.folder("RES", stream)
            ):
                streams.append(stream)
            elif folder and local_media_path(hass, folder):
                streams.append(stream)
                folders.append((stream, folder))
        return (
            replace(
                archive or Archive(entity_id, 0, ()),
                streams=tuple(streams),
                local_folders=tuple(folders),
                manual=True,
            )
            if streams
            else None
        )

    async def _folder(self, entry: str, path: str) -> tuple[BrowseMedia, ...]:
        cached = self._folders.get(path)
        if cached and monotonic() < cached[0]:
            self._folders.move_to_end(path)
            return cached[1]
        if (pending := self._pending.get(path)) is None:
            lock = self._entry_locks.setdefault(entry, asyncio.Lock())

            async def browse() -> tuple[BrowseMedia, ...]:
                try:
                    listing_errors: tuple[type[Exception], ...] = (
                        BrowseError,
                        TimeoutError,
                    )
                    if path.startswith(_ROOT):
                        from reolink_aio.exceptions import ReolinkError  # type: ignore[import-not-found]

                        listing_errors += (ReolinkError,)

                    try:
                        async with asyncio.timeout(30):
                            async with lock:
                                result = await media_source.async_browse_media(
                                    self._hass, path
                                )
                    except listing_errors as err:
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

    async def _days(self, archive: Archive, stream: str) -> tuple[date, ...]:
        if local := dict(archive.local_folders).get(stream):
            children = await self._local_folder(archive, local)
            zone = self._zone()
            today = datetime.now(zone).date()
            return tuple(
                sorted(
                    {
                        day
                        for child in children
                        if (day := self._local_day(child, zone)) is not None
                        and day <= today
                    },
                    reverse=True,
                )
            )
        scope = archive.folder("DAY", stream) + "|"
        folders = await self._folder(archive.entry, archive.folder("RES", stream))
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
        days = await self._days(archive, archive.streams[0])
        if archive.manual and len(archive.streams) > 1:
            other_days = await self._days(archive, archive.streams[1])
            return archive, tuple(sorted(set(days) | set(other_days), reverse=True))
        if days or len(archive.streams) == 1:
            return archive, days
        # A camera can support a fluent feed without recording it to storage.
        high_only = replace(archive, streams=("main",))
        return high_only, await self._days(high_only, "main")

    async def _local_folder(
        self, archive: Archive, folder: str
    ) -> tuple[BrowseMedia, ...]:
        paths = local_media_path(self._hass, folder)
        if (
            paths is None
            or await self._hass.async_add_executor_job(confined_path, *paths) is None
        ):
            raise HomeAssistantError("The selected media folder is unavailable")
        return await self._folder(archive.entry, folder)

    @staticmethod
    def _local_day(item: BrowseMedia, zone: ZoneInfo) -> date | None:
        if item.can_expand:
            try:
                return date.fromisoformat(item.title)
            except ValueError:
                return None
        if clip := _local_clip(item, zone):
            return datetime.fromtimestamp(clip.start, zone).date()
        return None

    async def _clips(
        self, archive: Archive, day: date, stream: str
    ) -> tuple[Clip, ...]:
        if local := dict(archive.local_folders).get(stream):
            children = await self._local_folder(archive, local)
            day_folders = [
                child.media_content_id
                for child in children
                if child.can_expand
                and child.title == day.isoformat()
                and child.media_content_id.startswith(local.rstrip("/") + "/")
            ]
            if day_folders:
                children += await self._local_folder(archive, day_folders[0])
            zone = self._zone()
            clips = {
                clip.id: clip
                for child in children
                if child.media_content_id.startswith(local.rstrip("/") + "/")
                and (clip := _local_clip(child, zone)) is not None
                and clip.id.startswith(day.isoformat())
            }
            return tuple(
                sorted(clips.values(), key=lambda clip: (-clip.start, clip.id))
            )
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
                _QUALITY[stream],
            )
            for stream in archive.streams
        )

    async def _day_clips(
        self, archive: Archive, day: date
    ) -> tuple[Archive, tuple[Clip, ...]]:
        age = (datetime.now(self._zone()).date() - day).days
        if age < 0:
            return archive, ()
        if age > _DAYS:
            local_streams = dict(archive.local_folders)
            archive = replace(
                archive,
                streams=tuple(
                    stream for stream in archive.streams if stream in local_streams
                ),
            )
            if not archive.streams:
                return archive, ()
        clips = await self._clips(archive, day, archive.streams[0])
        if clips or not archive.manual or len(archive.streams) == 1:
            return archive, clips
        alternate = replace(archive, streams=archive.streams[::-1])
        return alternate, await self._clips(alternate, day, alternate.streams[0])

    async def _find_clip(
        self, hass: HomeAssistant, entity_id: str, clip_id: str
    ) -> tuple[Archive, date, Clip] | None:
        archive = self._camera_archive(hass, entity_id)
        try:
            day = date.fromisoformat(clip_id[:10])
        except ValueError:
            return None
        age = (datetime.now(self._zone()).date() - day).days
        if not archive or age < 0 or (age > _DAYS and not archive.local_folders):
            return None
        if not archive.manual:
            archive, _ = await self._index(archive)
        archive, clips = await self._day_clips(archive, day)
        clip = next((item for item in clips if item.id == clip_id), None)
        if clip is None and archive.manual and len(archive.streams) > 1:
            alternate = replace(archive, streams=archive.streams[::-1])
            clips = await self._clips(alternate, day, alternate.streams[0])
            clip = next((item for item in clips if item.id == clip_id), None)
            archive = alternate
        return (archive, day, clip) if clip is not None else None

    async def async_resolve_archive_clip(
        self,
        hass: HomeAssistant,
        entity_id: str,
        clip_id: str,
        quality: RecordingQuality,
    ) -> PlaybackSource:
        clip = await self._quality_clip(hass, entity_id, clip_id, quality)
        if clip.media_id.startswith(LOCAL_MEDIA_ROOT):
            return PlaybackSource(
                activity_media_path(entity_id, clip_id, f"archive-{quality}.mp4"),
                "video/mp4",
                "file",
            )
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

    async def _quality_clip(
        self,
        hass: HomeAssistant,
        entity_id: str,
        clip_id: str,
        quality: RecordingQuality,
    ) -> Clip:
        match = await self._find_clip(hass, entity_id, clip_id)
        if match is None:
            raise HomeAssistantError("Recording clip is unavailable")
        archive, day, clip = match
        stream = _STREAM[quality]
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
        return clip

    async def async_list_review_dates(
        self, hass: HomeAssistant, entity_id: str, timezone: str
    ) -> tuple[str, ...]:
        if (archive := self._camera_archive(hass, entity_id)) is None:
            return ()
        _, days = await self._index(archive)
        return tuple(day.isoformat() for day in days)

    async def async_list_reviews(
        self, hass: HomeAssistant, entity_id: str, query: ReviewQuery
    ) -> list[ReviewItem]:
        if (archive := self._camera_archive(hass, entity_id)) is None:
            return []
        zone = self._zone()
        after = datetime.fromtimestamp(query.after, zone).date()
        before = datetime.fromtimestamp(query.before, zone).date()
        items: list[ReviewItem] = []
        archive, days = await self._index(archive)
        for day in days:
            if after <= day <= before:
                day_archive, clips = await self._day_clips(archive, day)
                for clip in clips:
                    if clip.labels and query.after <= clip.start < query.before:
                        item = self._review(entity_id, day_archive, clip)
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
            download_url=(
                activity_media_path(entity_id, clip.id, _DOWNLOAD_ASSET)
                + (
                    "?download=true"
                    if clip.media_id.startswith(LOCAL_MEDIA_ROOT)
                    else ""
                )
            ),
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
    ) -> ActivityMediaResource:
        """Open the saved event file through the configured Reolink client."""
        if quality := _LOCAL_ASSETS.get(asset):
            clip = await self._quality_clip(hass, entity_id, item_id, quality)
            return await self._local_file(clip)
        match = (
            await self._find_clip(hass, entity_id, item_id)
            if asset == _DOWNLOAD_ASSET
            else None
        )
        if match is None or not match[2].labels:
            raise HomeAssistantError("Review download is unavailable")
        archive, _, clip = match
        if clip.media_id.startswith(LOCAL_MEDIA_ROOT):
            return await self._local_file(clip)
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

    async def _local_file(self, clip: Clip) -> ActivityMediaFile:
        paths = local_media_path(self._hass, clip.media_id)
        if paths is None:
            raise HomeAssistantError("Recording is unavailable")

        def resolve() -> ActivityMediaFile | None:
            path = confined_path(*paths)
            return (
                ActivityMediaFile(path)
                if path is not None and path.suffix.lower() == ".mp4" and path.is_file()
                else None
            )

        resource = await self._hass.async_add_executor_job(resolve)
        if resource is None:
            raise HomeAssistantError("Recording is unavailable")
        return resource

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
        if (archive := self._camera_archive(hass, entity_id)) is None:
            return RecordingWindow((), ())
        archive, days = await self._index(archive)
        selected = date.fromisoformat(query.selected_date)
        if selected not in days:
            return RecordingWindow(tuple(day.isoformat() for day in days), ())
        archive, clips = await self._day_clips(archive, selected)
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
