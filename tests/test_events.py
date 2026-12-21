"""Tests for normalized Frigate event data."""

from types import SimpleNamespace
from typing import Any, cast

import pytest

from custom_components.camera_optics.providers.frigate.events import (
    FrigateEventsProvider,
    _normalize_event,
)
from custom_components.camera_optics.providers.frigate.source import FrigateSource


async def test_event_provider_gets_one_native_id_without_listing_history(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Direct lookup validates camera ownership and returns normalized media."""

    async def get_auth_headers() -> dict[str, str]:
        return {"Authorization": "Bearer token"}

    source = cast(
        FrigateSource,
        SimpleNamespace(
            base_url="http://frigate.local",
            camera_name="front",
            client=SimpleNamespace(
                get_auth_headers=get_auth_headers,
                validate_ssl=True,
            ),
            frigate_instance_id="frigate_workshop",
        ),
    )
    requests: list[str] = []

    async def resolve_source(hass: Any, entity_id: str) -> FrigateSource:
        del hass, entity_id
        return source

    async def get_json(
        hass: Any,
        resolved_source: FrigateSource,
        path: str,
        params: dict[str, str | int | float],
        headers: dict[str, str],
    ) -> object:
        del hass, resolved_source, params, headers
        requests.append(path)
        return {
            "camera": "front",
            "has_clip": True,
            "has_snapshot": True,
            "id": "event-1",
            "label": "person",
            "start_time": 100,
        }

    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.events.async_resolve_source",
        resolve_source,
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.events._get_json", get_json
    )

    item = await FrigateEventsProvider().async_get_event(
        cast(Any, SimpleNamespace()), "camera.front", "event-1"
    )

    assert item is not None
    assert item.id == "frigate_workshop:event-1"
    assert requests == ["api/events/event-1"]


def test_event_revision_changes_with_mutable_media_and_end_time() -> None:
    """Same-ID updates produce a new cache key and normalized media URLs."""
    pending = _normalize_event(
        {
            "id": "1700000000.1-abc",
            "camera": "front",
            "label": "person",
            "top_score": 0.94,
            "start_time": 1700000000.1,
            "end_time": None,
            "has_snapshot": False,
            "has_clip": False,
        },
        "frigate_workshop",
        "camera.front",
    )
    complete = _normalize_event(
        {
            "id": "1700000000.1-abc",
            "camera": "front",
            "label": "person",
            "sub_label": ["Resident", 0.91],
            "top_score": 0.94,
            "start_time": 1700000000.1,
            "end_time": 1700000024.2,
            "has_snapshot": True,
            "has_clip": True,
            "zones": ["driveway", "front_yard", "driveway", ""],
        },
        "frigate_workshop",
        "camera.front",
    )

    assert pending is not None
    assert complete is not None
    assert pending.id == complete.id == "frigate_workshop:1700000000.1-abc"
    assert pending.revision != complete.revision
    assert complete.sub_label == "Resident"
    assert complete.score == 0.94
    assert complete.zones == ("driveway", "front_yard")
    assert complete.thumbnail_url is not None
    assert complete.thumbnail_url.startswith(
        "/api/camera_optics/activity-media/camera.front/1700000000.1-abc/"
    )
    assert f"v={complete.revision}" in complete.thumbnail_url
    assert complete.preferred_transport == "hls"
    assert [source.transport for source in complete.playback_sources] == [
        "file",
        "hls",
    ]
    assert complete.playback_sources[0].url == complete.clip_url
    assert complete.playback_sources[1].url.endswith(
        f"master.m3u8?v={complete.revision}"
    )


def test_invalid_event_is_not_exposed() -> None:
    """Provider payloads without stable presentation identity are discarded."""
    assert _normalize_event({"id": "incomplete"}, "frigate", "camera.front") is None


@pytest.mark.parametrize(
    ("selected_date", "timezone", "hours"),
    [
        ("2026-03-08", "America/Chicago", 23),
        ("2026-11-01", "America/Chicago", 25),
        ("2026-12-05", "UTC", 24),
    ],
)
async def test_selected_event_day_uses_civil_bounds(
    hass: Any,
    monkeypatch: pytest.MonkeyPatch,
    selected_date: str,
    timezone: str,
    hours: int,
) -> None:
    """Historical event days use timezone-aware bounds independent of retention."""
    from unittest.mock import AsyncMock, Mock

    from custom_components.camera_optics.api.activity_dates import activity_day_bounds
    from custom_components.camera_optics.api.events import ws_events_list

    events = SimpleNamespace(async_list=AsyncMock(return_value=[]))
    monkeypatch.setattr(
        "custom_components.camera_optics.api.events.runtime_from_hass",
        lambda _: SimpleNamespace(events=events),
    )
    connection = Mock()
    connection.user.permissions.check_entity.return_value = True
    msg = {
        "id": 17,
        "type": "camera_optics/events/list",
        "entity_id": "camera.front",
        "selected_date": selected_date,
        "timezone": timezone,
        "limit": 50,
        "bypass_cache": False,
    }
    await ws_events_list.__wrapped__(hass, connection, msg)
    after, before = activity_day_bounds(selected_date, timezone)
    query = events.async_list.call_args.args[1]
    assert query.after == after
    assert query.before == before
    assert query.before - query.after == hours * 60 * 60
    connection.send_result.assert_called_once_with(17, {"items": []})


@pytest.mark.parametrize(
    "query",
    [
        {"selected_date": "2026-12-05"},
        {"timezone": "UTC"},
        {"selected_date": "2026-02-30", "timezone": "UTC"},
        {"selected_date": "2026-12-05", "timezone": "Unknown/Zone"},
    ],
)
async def test_invalid_event_day_stops_before_provider_work(
    hass: Any, monkeypatch: pytest.MonkeyPatch, query: dict[str, str]
) -> None:
    """Partial, invalid and unknown-zone dates fail at the authenticated boundary."""
    from unittest.mock import Mock

    from custom_components.camera_optics.api.events import ws_events_list

    runtime = Mock()
    monkeypatch.setattr(
        "custom_components.camera_optics.api.events.runtime_from_hass", runtime
    )
    connection = Mock()
    connection.user.permissions.check_entity.return_value = True
    await ws_events_list.__wrapped__(
        hass,
        connection,
        {
            "id": 18,
            "entity_id": "camera.front",
            "limit": 50,
            "bypass_cache": False,
            **query,
        },
    )
    connection.send_error.assert_called_once_with(
        18, "events_invalid_query", "Invalid event date or timezone"
    )
    runtime.assert_not_called()
