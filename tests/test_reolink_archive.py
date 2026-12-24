"""Reolink archive projection, shared listing and lazy playback."""

import asyncio
import sys
from datetime import UTC, datetime, time, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from homeassistant.components.media_source.models import PlayMedia
from homeassistant.config_entries import ConfigEntryState
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.camera_optics import _register_builtin_providers
from custom_components.camera_optics.const import DOMAIN
from custom_components.camera_optics.features.recorded_media import RecordedMediaService
from custom_components.camera_optics.features.reviews import ReviewsService
from custom_components.camera_optics.providers.recordings import RecordingQuery
from custom_components.camera_optics.providers.reolink import archive
from custom_components.camera_optics.providers.reviews import ReviewQuery


async def test_archive_shares_day_and_resolves_selected_quality(hass, monkeypatch):
    await hass.config.async_set_time_zone("UTC")
    day = datetime.now(UTC).date()
    date_id = day.strftime("%Y%m%d")
    root = "media-source://reolink/"
    media_date = f"{day.year}|{day.month}|{day.day}"

    def item(stream, timestamp, label, end=None):
        return SimpleNamespace(
            can_play=True,
            media_content_id=(
                f"{root}FILE|entry|0|{stream}|{timestamp}.mp4|"
                f"{date_id}{timestamp}|{date_id}{end or timestamp[:4] + '59'}"
            ),
            title=f"{timestamp[:2]}:00:00 0:00:59 {label}",
            thumbnail=None,
        )

    timer = item("sub", "120000", "Timer")
    event = item("sub", "162645", "Timer Motion Person", "162712")
    high = item("main", "162644", "Motion Person", "162712")
    unrelated = item("main", "162645", "Timer", "162712")
    listings = {
        f"{root}RES|entry|0|sub": [
            SimpleNamespace(media_content_id=f"{root}DAY|entry|0|sub|{media_date}")
        ],
        f"{root}DAY|entry|0|sub|{media_date}": [timer, event, event],
        f"{root}DAY|entry|0|main|{media_date}": [unrelated, high],
    }

    async def browse(hass, path):
        await asyncio.sleep(0)
        return SimpleNamespace(children=listings[path])

    resolve = AsyncMock(
        return_value=PlayMedia(
            "/api/reolink/hls/entry/token/index.m3u8", "application/x-mpegURL"
        )
    )
    get_folder = AsyncMock(side_effect=browse)
    monkeypatch.setitem(
        sys.modules,
        "reolink_aio.exceptions",
        SimpleNamespace(ReolinkError=RuntimeError),
    )
    monkeypatch.setattr(archive.media_source, "async_browse_media", get_folder)
    monkeypatch.setattr(archive.media_source, "async_resolve_media", resolve)
    monkeypatch.setattr(
        archive,
        "_archive",
        lambda hass, entity_id, **kwargs: archive.Archive("entry", 0, ("sub", "main")),
    )
    provider = archive.ArchiveProvider(hass)
    start = datetime.combine(day, datetime.min.time(), UTC).timestamp()
    reviews, recordings = await asyncio.gather(
        provider.async_list_reviews(
            hass, "camera.baby", ReviewQuery(start, start + 86400, 20)
        ),
        provider.async_list_recordings(
            hass, "camera.baby", RecordingQuery(day.isoformat(), "UTC")
        ),
    )
    assert get_folder.await_count == 2
    resolve.assert_not_awaited()
    (review,) = reviews
    assert review.labels == ("motion", "person")
    assert review.classification == "alert"
    assert review.playback_only
    assert review.download_url == (
        f"/api/camera_optics/activity-media/camera.baby/{review.id}/review-clip.mp4"
    )
    assert review.snapshot_url is None
    (recording,) = recordings.hours
    assert recording.start_time == start + 12 * 3600
    assert not recording.download_url
    assert (recording.spans[0].start_time, recording.spans[0].end_time) == (
        recording.start_time,
        recording.end_time,
    )

    async def chunks():
        yield b"clip bytes"

    download = AsyncMock(
        return_value=SimpleNamespace(
            stream=SimpleNamespace(iter_chunked=lambda size: chunks()),
            length=10,
            close=Mock(),
        )
    )
    monkeypatch.setattr(
        hass.config_entries,
        "async_get_entry",
        lambda entry: SimpleNamespace(
            state=archive.ConfigEntryState.LOADED,
            runtime_data=SimpleNamespace(
                host=SimpleNamespace(api=SimpleNamespace(download_vod=download))
            ),
        ),
    )
    with pytest.raises(HomeAssistantError, match="Review download is unavailable"):
        await provider.async_resolve_activity_media(
            hass, "camera.baby", recording.id, "review-clip.mp4"
        )
    with pytest.raises(HomeAssistantError, match="Review download is unavailable"):
        await provider.async_resolve_activity_media(
            hass, "camera.baby", review.id, "review-preview.gif"
        )
    download.assert_not_awaited()
    resource = await provider.async_resolve_activity_media(
        hass, "camera.baby", review.id, "review-clip.mp4"
    )
    download.assert_awaited_once_with(
        "162645.mp4",
        wanted_filename=f"camera.baby-{date_id}162645.mp4",
        start_time=f"{date_id}162645",
        end_time=f"{date_id}162712",
        channel=0,
        stream="sub",
    )
    assert resource.content_type == "video/mp4"
    assert b"".join([chunk async for chunk in resource.chunks]) == b"clip bytes"
    resolve.assert_not_awaited()

    source = await provider.async_resolve_archive_clip(
        hass, "camera.baby", review.id, "high"
    )
    assert source.transport == "hls"
    resolve.assert_awaited_once_with(hass, high.media_content_id, None)

    resolve.return_value = PlayMedia(
        "/api/reolink/video/entry/0/sub/Playback/file.mp4", "video/mp4"
    )
    source = await provider.async_resolve_archive_clip(
        hass, "camera.baby", review.id, "low"
    )
    assert source.transport == "file"

    resolve.return_value = PlayMedia("http://camera.invalid/file.mp4", "video/mp4")
    with pytest.raises(HomeAssistantError, match="local recording URL"):
        await provider.async_resolve_archive_clip(hass, "camera.baby", review.id, "low")

    # Explicit high-only selection must not use the automatically detected low folder.
    get_folder.reset_mock()
    resolve.return_value = PlayMedia(
        "/api/reolink/video/entry/0/main/file.mp4", "video/mp4"
    )
    manual = archive.ArchiveProvider(
        hass, lambda entity: {"high": f"{root}RES|entry|0|main"}
    )
    listings[f"{root}RES|entry|0|main"] = [
        SimpleNamespace(media_content_id=f"{root}DAY|entry|0|main|{media_date}")
    ]
    (manual_review,) = await manual.async_list_reviews(
        hass, "camera.baby", ReviewQuery(start, start + 86400, 20)
    )
    assert [source.quality for source in manual_review.playback_sources] == ["high"]
    source = await manual.async_resolve_archive_clip(
        hass, "camera.baby", manual_review.id, "high"
    )
    assert source.transport == "file"
    resolve.assert_awaited_with(hass, high.media_content_id, None)
    assert all("|sub" not in call.args[1] for call in get_folder.await_args_list)

    paired = archive.ArchiveProvider(
        hass,
        lambda entity: {
            "low": f"{root}RES|entry|0|sub",
            "high": f"{root}RES|entry|0|main",
        },
    )
    (paired_review,) = await paired.async_list_reviews(
        hass, "camera.baby", ReviewQuery(start, start + 86400, 20)
    )
    assert [source.quality for source in paired_review.playback_sources] == [
        "low",
        "high",
    ]
    await paired.async_resolve_archive_clip(
        hass, "camera.baby", paired_review.id, "high"
    )
    resolve.assert_awaited_with(hass, high.media_content_id, None)

    # Some cameras expose a fluent feed without saving a fluent archive.
    listings[f"{root}RES|entry|0|sub"] = []
    listings[f"{root}RES|entry|0|main"] = [
        SimpleNamespace(media_content_id=f"{root}DAY|entry|0|main|{media_date}")
    ]
    provider = archive.ArchiveProvider(hass)
    (review,) = await provider.async_list_reviews(
        hass, "camera.baby", ReviewQuery(start, start + 86400, 20)
    )
    assert [source.quality for source in review.playback_sources] == ["high"]


def test_quality_matching_rejects_ambiguous_or_adjacent_clips():
    clip = archive.Clip("low", "low-id", 100, 102, ("motion",), None)
    left = archive.Clip("left", "left-id", 99, 101, ("motion",), None)
    right = archive.Clip("right", "right-id", 101, 103, ("motion",), None)
    adjacent = archive.Clip("next", "next-id", 102, 104, ("motion",), None)

    assert archive._matching_quality(clip, (left,)) is left
    assert archive._matching_quality(clip, (left, right)) is None
    assert archive._matching_quality(clip, (adjacent,)) is None


async def test_single_copied_folder_serves_only_its_recording(
    hass, monkeypatch, tmp_path
):
    await hass.config.async_set_time_zone("UTC")
    day = datetime.now(UTC).date() - timedelta(days=40)
    hass.config.media_dirs = {"local": str(tmp_path)}
    root = archive.LOCAL_MEDIA_ROOT
    copied = tmp_path / "baby"
    copied.mkdir()
    video = copied / "older-original.mp4"
    video.write_bytes(b"video")
    file = SimpleNamespace(
        can_expand=False,
        can_play=True,
        title=video.name,
        media_content_id=f"{root}local/baby/{video.name}",
    )
    monkeypatch.setitem(
        sys.modules,
        "reolink_aio.exceptions",
        SimpleNamespace(ReolinkError=RuntimeError),
    )
    monkeypatch.setitem(
        sys.modules,
        "reolink_aio.typings",
        SimpleNamespace(
            parse_file_name=lambda name: SimpleNamespace(
                date=day,
                start=time(8),
                end=time(8, 0, 20),
                triggers=[SimpleNamespace(name="PERSON")],
            )
        ),
    )
    monkeypatch.setattr(
        archive.media_source,
        "async_browse_media",
        AsyncMock(return_value=SimpleNamespace(children=[file])),
    )
    camera = er.async_get(hass).async_get_or_create("camera", "onvif", "baby")
    entity_id = camera.entity_id
    settings = MockConfigEntry(
        domain=DOMAIN,
        options={"archive_folders": {entity_id: {"low": f"{root}local/baby"}}},
    )
    settings.add_to_hass(hass)
    settings.mock_state(hass, ConfigEntryState.LOADED)
    providers = _register_builtin_providers(hass)
    reviews = ReviewsService(hass, providers)
    media_service = RecordedMediaService(hass, providers)
    start = datetime.combine(day, time.min, UTC).timestamp()
    (review,) = await reviews.async_list(
        entity_id, ReviewQuery(start, start + 86400, 20)
    )
    assert [source.quality for source in review.playback_sources] == ["low"]
    assert review.classification == "alert"
    source = await media_service.async_resolve_archive_clip(entity_id, review.id, "low")
    assert source.transport == "file" and source.url.endswith("/archive-low.mp4")
    media = await media_service.async_resolve_activity(
        entity_id, review.id, "archive-low.mp4"
    )
    assert media.path == video
    with pytest.raises(HomeAssistantError):
        await media_service.async_resolve_archive_clip(entity_id, review.id, "high")
    outside_assignment = tmp_path / "unexpected.mp4"
    outside_assignment.write_bytes(b"unexpected")
    video.unlink()
    video.symlink_to(outside_assignment)
    with pytest.raises(HomeAssistantError):
        await media_service.async_resolve_activity(
            entity_id, review.id, "archive-low.mp4"
        )


def test_archive_uses_registry_identity_and_checks_storage(hass, monkeypatch):
    config_entry_state = archive.ConfigEntryState.LOADED
    camera = SimpleNamespace(
        domain="camera",
        platform="reolink",
        config_entry_id="hub",
        unique_id="hub_NODE123_fluent",
    )
    api = SimpleNamespace(
        channel_for_uid=lambda uid: 3 if uid == "NODE123" else None,
        supported=lambda channel, capability: (
            channel == 3 and capability in {"replay", "sub"}
        ),
        hdd_info=[{"number": 0}],
    )
    monkeypatch.setattr(
        archive.er,
        "async_get",
        lambda hass: SimpleNamespace(async_get=lambda entity_id: camera),
    )
    monkeypatch.setattr(
        hass.config_entries,
        "async_get_entry",
        lambda entry_id: SimpleNamespace(
            state=config_entry_state,
            entry_id=entry_id,
            runtime_data=SimpleNamespace(host=SimpleNamespace(api=api)),
        ),
    )
    assert archive._archive(hass, "camera.any_display_name") == archive.Archive(
        "hub", 3, ("sub", "main")
    )
    camera.unique_id = "hub_NODE123_snapshots_sub"
    catalog = archive.ArchiveProvider(hass).folder_catalog(hass, "camera.snapshot")
    assert catalog.native["low"] == "media-source://reolink/RES|hub|3|sub"
    api.hdd_info = []
    assert archive._archive(hass, "camera.any_display_name") is None
    api.hdd_info = [{"number": 0}]
    camera.domain = "binary_sensor"
    assert archive._archive(hass, "binary_sensor.motion") is None
