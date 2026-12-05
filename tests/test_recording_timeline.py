"""Existing-preview contracts shared by released Frigate 0.16 through 0.18."""

from __future__ import annotations

import asyncio
import base64
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from homeassistant.exceptions import HomeAssistantError

from custom_components.camera_optics.providers.frigate import (
    recording_timeline as timeline,
)
from custom_components.camera_optics.providers.frigate.reviews import (
    _async_tracking_timeline,
)
from custom_components.camera_optics.providers.recordings import RecordingTimelineQuery


def _source(camera: str = "front") -> SimpleNamespace:
    return SimpleNamespace(
        camera_name=camera,
        base_url="https://frigate.test/prefix",
        client=SimpleNamespace(
            get_auth_headers=AsyncMock(return_value={"Authorization": "Bearer secret"}),
            validate_ssl=False,
        ),
    )


def _video(camera: str = "front") -> dict[str, object]:
    # Verified in v0.16.0/v0.16.4, v0.17.1, and v0.18.2:
    # frigate/api/preview.py preview_ts returns these same fields. This is a
    # pre-existing clips/previews file, not the on-demand preview_mp4 API.
    return {
        "camera": camera,
        "src": f"/clips/previews/{camera}/1000.25-4600.25.mp4",
        "type": "video/mp4",
        "start": 1000.25,
        "end": 4600.25,
    }


def test_static_video_and_recent_frame_descriptors_are_camera_scoped() -> None:
    source = _source()
    query = RecordingTimelineQuery(1000, 5000, 10, 4700)
    previews = timeline._video_previews(
        "camera.front", source, [_video(), _video("front-yard")], query
    )
    assert len(previews) == 1
    assert previews[0].kind == "video"
    assert previews[0].start_time == 1000.25
    assert previews[0].end_time == 4600.25
    assert previews[0].url.startswith(
        "/api/camera_optics/recordings/preview/camera.front/"
    )
    assert "frigate" not in previews[0].url

    # 0.16's frame index uses startswith(camera), which can return a camera
    # whose name extends ours. Numeric parsing must enforce our exact identity.
    images = timeline._image_previews(
        "camera.front",
        source,
        [
            "preview_front-4700.125.webp",
            "preview_front-4730.webp",
            "preview_front-yard-4710.webp",
            "preview_front-NaN.webp",
            "preview_front-999999.webp",
            "preview_front-../secret.webp",
        ],
        4600,
        4800,
    )
    assert [(p.start_time, p.end_time) for p in images] == [
        (4700.125, 4730),
        (4730, 4760),
    ]
    assert all(p.kind == "image" for p in images)


@pytest.mark.parametrize(
    "src",
    [
        "https://elsewhere.test/clips/previews/front/1000.25-4600.25.mp4",
        "//elsewhere.test/clips/previews/front/1000.25-4600.25.mp4",
        "/clips/previews/front/../front/1000.25-4600.25.mp4",
        "/clips/previews/front/1000.25-4600.25.mp4?secret=1",
        "/clips/previews/front/1000.25-9999999.mp4",
        "/clips/previews/front-yard/1000.25-4600.25.mp4",
    ],
)
def test_video_descriptors_reject_untrusted_paths(src: str) -> None:
    raw = {**_video(), "src": src}
    assert (
        timeline._video_previews(
            "camera.front",
            _source(),
            [raw],
            RecordingTimelineQuery(1000, 5000, 10, 4700),
        )
        == ()
    )


async def test_preview_resolution_constructs_only_the_authorized_camera_path(
    monkeypatch,
) -> None:
    source = _source("front-door")
    monkeypatch.setattr(
        timeline, "async_resolve_source", AsyncMock(return_value=source)
    )
    query = RecordingTimelineQuery(1000, 5000, 10, 4700)
    preview = timeline._video_previews(
        "camera.door", source, [_video("front-door")], query
    )[0]
    resource = await timeline.async_resolve_preview(None, "camera.door", preview.id)
    assert (
        resource.url
        == "https://frigate.test/prefix/clips/previews/front-door/1000.25-4600.25.mp4"
    )
    assert resource.headers == {"Authorization": "Bearer secret"}
    assert resource.verify_ssl is False
    image = timeline._image_previews(
        "camera.door", source, ["preview_front-door-4700.125.webp"], 4600, 4800
    )[0]
    resource = await timeline.async_resolve_preview(None, "camera.door", image.id)
    assert resource.url.endswith(
        "/api/preview/preview_front-door-4700.125.webp/thumbnail.webp"
    )
    assert resource.content_type == "image/webp"


@pytest.mark.parametrize(
    "value",
    [
        ["v", "../bad", "2000"],
        ["i", "nan"],
        ["v", "5000", "1"],
        ["v", "0", "50000"],
        ["x", "1"],
        {},
        [],
    ],
)
async def test_forged_resource_id_cannot_choose_paths_or_servers(
    monkeypatch, value
) -> None:
    resolve = AsyncMock()
    monkeypatch.setattr(timeline, "async_resolve_source", resolve)
    encoded = base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")
    with pytest.raises(HomeAssistantError, match="Invalid recording preview"):
        await timeline.async_resolve_preview(None, "camera.front", encoded)
    resolve.assert_not_awaited()


def test_motion_normalizes_016_gap_fill_and_ignores_other_cameras() -> None:
    samples = timeline._motion_samples(
        _source(),
        [
            {"start_time": 1000, "motion": 27, "camera": "front"},
            {"start_time": 1010, "motion": 0, "camera": ""},
            {"start_time": 1020, "motion": 150, "camera": "front"},
            {"start_time": 1025, "motion": 70, "camera": "other"},
            {"start_time": 1030, "motion": float("nan"), "camera": "front"},
        ],
        RecordingTimelineQuery(1005, 1035, 10, 1020),
    )
    assert [(p.start_time, p.end_time, p.level) for p in samples] == [
        (1005, 1010, 27),
        (1020, 1030, 100),
    ]


async def test_optional_failures_do_not_hide_other_metadata(monkeypatch) -> None:
    monkeypatch.setattr(
        timeline, "async_resolve_source", AsyncMock(return_value=_source())
    )
    requests = []

    async def metadata(hass, source, path, params=None):
        requests.append(path)
        if "activity/motion" in path:
            return "error", []
        if path.endswith("/frames"):
            return "ready", ["preview_front-4700.125.webp"]
        return "unavailable", []

    monkeypatch.setattr(timeline, "_optional_metadata", metadata)
    window = await timeline.async_get_timeline(
        None, "camera.front", RecordingTimelineQuery(1000, 5000, 10, 4700)
    )
    assert window.motion_status == "error"
    assert window.preview_status == "ready"
    assert len(window.previews) == 1
    assert requests[-1].endswith("/start/4400/end/5000/frames")
    assert all("preview_mp4" not in path for path in requests)


async def test_existing_video_avoids_requesting_recent_frames(monkeypatch) -> None:
    monkeypatch.setattr(
        timeline, "async_resolve_source", AsyncMock(return_value=_source())
    )

    async def metadata(hass, source, path, params=None):
        assert not path.endswith("/frames")
        if "activity/motion" in path:
            return "ready", []
        return "ready", [_video()]

    monkeypatch.setattr(timeline, "_optional_metadata", metadata)
    window = await timeline.async_get_timeline(
        None, "camera.front", RecordingTimelineQuery(1000, 5000, 10, 3000)
    )
    assert window.motion_status == "ready"
    assert window.preview_status == "ready"
    assert window.previews[0].kind == "video"


async def test_optional_metadata_is_bounded_and_always_releases_response(
    monkeypatch,
) -> None:
    async def chunks(size):
        yield b" " * (timeline._MAX_METADATA_BYTES + 1)

    response = SimpleNamespace(
        status=200,
        content=SimpleNamespace(iter_chunked=chunks),
        release=lambda: released.append(True),
    )
    released = []
    monkeypatch.setattr(timeline, "async_request", AsyncMock(return_value=response))
    assert await timeline._optional_metadata(None, _source(), "api/preview") == (
        "error",
        [],
    )
    assert released == [True]


async def test_016_tracking_queries_individual_objects_with_bounded_concurrency(
    monkeypatch,
) -> None:
    requested = []
    active = peak = 0

    async def get_json(hass, source, path, params, headers):
        nonlocal active, peak
        assert path == "api/timeline"
        event_id = params["source_id"]
        assert "," not in event_id
        requested.append(event_id)
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0)
        active -= 1
        return [{"source_id": event_id, "class_type": "entered_zone"}]

    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.reviews._get_json", get_json
    )
    ids = tuple(f"event-{index}" for index in range(10))
    rows = await _async_tracking_timeline(None, _source(), {}, ids)
    assert requested == list(ids)
    assert [row["source_id"] for row in rows] == list(ids)
    assert peak == 4
