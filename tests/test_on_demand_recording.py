"""Match native Frigate 0.16 recording and contain dev.180 regressions."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.camera_optics.api.camera import ws_camera_recording_set
from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.camera_runtime import CameraRuntimeService
from custom_components.camera_optics.providers.camera import CameraRecordingState
from custom_components.camera_optics.providers.frigate import (
    on_demand_recording as adapter,
)


def _source(camera: str = "front") -> adapter._Source:
    return adapter._Source("http://frigate", Mock(), "instance", camera, True)


def _event(
    label: str = "on_demand", camera: str = "front", event_id: str = "event-1"
) -> dict[str, object]:
    return {"id": event_id, "camera": camera, "label": label, "end_time": None}


async def test_start_uses_exact_native_payload_and_no_confirmation_burst(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(side_effect=[[], {"success": True, "event_id": "native-1"}])
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        state = await provider.async_set_recording(hass, "camera.front", True)
        assert state == CameraRecordingState(True, True, "native-1", ("native-1",))
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
    assert request.await_count == 2
    assert request.call_args.args[2:4] == ("POST", "api/events/front/on_demand/create")
    assert request.call_args.kwargs["json_body"] == {
        "include_recording": True,
        "duration": None,
    }
    assert all("config" not in call.args[3] for call in request.call_args_list)


async def test_status_includes_frigate_recordings_and_batches_cameras(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(return_value=[_event()])

    async def resolve(_hass: HomeAssistant, entity: str) -> adapter._Source:
        return _source(entity.removeprefix("camera."))

    with (
        patch.object(adapter, "_source", resolve),
        patch.object(adapter, "async_request_json", request),
    ):
        front, back = await asyncio.gather(
            provider.async_get_recording_state(hass, "camera.front"),
            provider.async_get_recording_state(hass, "camera.back"),
        )
    assert front.recording and not back.recording
    assert (
        front.recording_id is None
    )  # Observing a native event never grants ownership.
    assert request.await_count == 1
    assert "camera" not in request.call_args.kwargs["params"]


async def test_repairs_only_legacy_open_events_without_deleting_media(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(
        side_effect=[
            [
                _event(adapter._LEGACY_LABEL, event_id="broken"),
                _event(),
                _event("person", event_id="person"),
            ],
            {"success": True},
        ]
    )
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
        patch.object(adapter, "time", return_value=100.25),
    ):
        state = await provider.async_get_recording_state(hass, "camera.front")
    assert state.recording
    assert request.call_args.args[2:4] == ("PUT", "api/events/broken/end")
    assert request.call_args.kwargs["json_body"] == {"end_time": 101}
    assert all(call.args[2] != "DELETE" for call in request.call_args_list)


async def test_stop_observed_native_recording_and_exact_owned_cleanup(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(
        side_effect=[
            [_event(event_id="mine"), _event(event_id="external")],
            {"success": True},
            {"success": True},
        ]
    )
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        still_recording = await provider.async_set_recording(
            hass, "camera.front", False, "mine"
        )
        assert still_recording.recording
        assert request.call_args.args[3] == "api/events/mine/end"
        stopped = await provider.async_set_recording(hass, "camera.front", False)
        assert not stopped.recording
        assert request.call_args.args[3] == "api/events/external/end"


async def test_stale_owner_cannot_end_a_different_native_recording(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(return_value=[_event(event_id="external")])
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        with pytest.raises(HomeAssistantError, match="verify scheduled recording"):
            await provider.async_set_recording(
                hass, "camera.front", False, "old-owned-id"
            )
    assert request.await_count == 2
    assert request.call_args.args[2] == "GET"


async def test_existing_capture_does_not_become_ours_and_failure_is_not_success(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(side_effect=[[_event()], [_event()], {"success": False}])
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        assert await provider.async_set_recording(
            hass, "camera.front", True
        ) == CameraRecordingState(True, True, active_ids=("event-1",))
        with pytest.raises(HomeAssistantError):
            await provider.async_set_recording(hass, "camera.front", False)


async def test_runtime_serializes_commands_and_preserves_known_state_on_failure(
    hass: HomeAssistant,
) -> None:
    entity = er.async_get(hass).async_get_or_create("camera", "example", "front")
    active = False
    concurrent = 0
    peak = 0

    async def set_recording(
        _hass: HomeAssistant,
        _entity: str,
        recording: bool,
        _recording_id: str | None = None,
    ) -> CameraRecordingState:
        nonlocal active, concurrent, peak
        concurrent += 1
        peak = max(peak, concurrent)
        await asyncio.sleep(0)
        active = recording
        concurrent -= 1
        return CameraRecordingState(True, active, "created" if recording else None)

    async def get_state(_hass: HomeAssistant, _entity: str) -> CameraRecordingState:
        return CameraRecordingState(True, active)

    provider = SimpleNamespace(
        async_get_recording_state=AsyncMock(side_effect=get_state),
        async_set_recording=AsyncMock(side_effect=set_recording),
    )
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="example",
            entity_platforms=frozenset({"example"}),
            camera_recording=provider,
        )
    )
    service = CameraRuntimeService(hass, registry)
    try:
        assert (await service.async_snapshot(entity.entity_id)).recording_supported
        listener = Mock()
        unsubscribe = service.async_subscribe(entity.entity_id, listener)
        await asyncio.gather(
            service.async_set_recording(entity.entity_id, True),
            service.async_set_recording(entity.entity_id, False),
        )
        assert peak == 1
        unsubscribe()
        started = await service.async_set_recording(entity.entity_id, True)
        assert started.recording_id == "created"
        assert (await service.async_snapshot(entity.entity_id)).recording_id is None
        provider.async_set_recording.side_effect = HomeAssistantError("unavailable")
        provider.async_get_recording_state.side_effect = HomeAssistantError(
            "unavailable"
        )
        with pytest.raises(HomeAssistantError):
            await service.async_set_recording(entity.entity_id, False, "created")
        state = await service.async_snapshot(entity.entity_id)
        assert state.recording and not state.recording_available
    finally:
        await service.async_close()


async def test_recording_command_requires_control_permission(
    hass: HomeAssistant,
) -> None:
    connection = Mock()
    connection.user.permissions.check_entity.return_value = False
    await ws_camera_recording_set.__wrapped__(
        hass, connection, {"id": 4, "entity_id": "camera.front", "recording": True}
    )
    connection.send_error.assert_called_once()
    connection.send_result.assert_not_called()


def test_legacy_badges_normalize_to_native_without_touching_other_labels() -> None:
    assert adapter.normalize_legacy_recording_labels(
        (
            "camera_optics_recording:CameraOptics",
            "camera_optics_recording: CameraOptics",
            "camera_optics_recording",
            "person",
        ),
        ("CameraOptics", "Resident"),
    ) == (("on_demand", "person"), ("Resident",))
    assert adapter.normalize_legacy_recording_labels(
        ("person",), ("CameraOptics",)
    ) == (("person",), ("CameraOptics",))


async def test_queued_start_is_not_duplicated_or_lost_on_immediate_stop(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(
        side_effect=[[], {"success": True, "event_id": "queued"}, {"success": True}]
    )
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        first, second = await asyncio.gather(
            provider.async_set_recording(hass, "camera.front", True),
            provider.async_set_recording(hass, "camera.front", True),
        )
        assert first.recording_id == "queued"
        assert second.recording and second.recording_id is None
        assert not (
            await provider.async_set_recording(hass, "camera.front", False, "queued")
        ).recording
    assert [call.args[2] for call in request.call_args_list] == ["GET", "POST", "PUT"]


async def test_unavailable_instance_does_not_retry_for_every_camera(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(side_effect=HomeAssistantError("offline"))
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        results = await asyncio.gather(
            *(
                provider.async_get_recording_state(hass, f"camera.test{index}")
                for index in range(8)
            ),
            return_exceptions=True,
        )
    assert all(isinstance(result, HomeAssistantError) for result in results)
    assert request.await_count == 1


async def test_empty_reads_beyond_grace_do_not_lose_accepted_id_or_duplicate_start(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    clock = [100.0]
    request = AsyncMock(
        side_effect=[
            [],
            {"success": True, "event_id": "queued"},
            [],
            [],
            [],
            [],
            {"success": True},
        ]
    )
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
        patch.object(adapter, "monotonic", side_effect=lambda: clock[0]),
    ):
        await provider.async_set_recording(hass, "camera.front", True)
        clock[0] = 106.0
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
        assert (
            await provider.async_set_recording(hass, "camera.front", True)
        ).recording
        assert not (
            await provider.async_set_recording(
                hass,
                "camera.front",
                False,
                "queued",
            )
        ).recording
    assert [call.args[2] for call in request.call_args_list].count("POST") == 1
    assert request.call_args.args[2:4] == ("PUT", "api/events/queued/end")


async def test_exact_accepted_stop_needs_no_discovery_and_validates_camera(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    clock = [100.0]
    request = AsyncMock(
        side_effect=[
            [],
            {"success": True, "event_id": "mine"},
            {"success": True},
        ]
    )

    async def resolve(_hass, entity):
        return _source(entity.removeprefix("camera."))

    with (
        patch.object(adapter, "_source", resolve),
        patch.object(adapter, "async_request_json", request),
        patch.object(adapter, "monotonic", side_effect=lambda: clock[0]),
    ):
        await provider.async_set_recording(hass, "camera.front", True)
        clock[0] = 200.0
        with pytest.raises(HomeAssistantError, match="does not belong"):
            await provider.async_set_recording(hass, "camera.other", False, "mine")
        assert not (
            await provider.async_set_recording(
                hass,
                "camera.front",
                False,
                "mine",
            )
        ).recording
    assert [call.args[2] for call in request.call_args_list] == ["GET", "POST", "PUT"]


async def test_missing_native_id_requires_positive_completed_state(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    clock = [100.0]
    completed = {**_event(), "end_time": 101.0}
    request = AsyncMock(side_effect=[[_event()], [], [], [], [completed]])
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
        patch.object(adapter, "monotonic", side_effect=lambda: clock[0]),
    ):
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
        clock[0] = 106.0
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
        clock[0] = 112.0
        assert not (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
    assert request.call_args.kwargs["params"] == {
        "event_id": "event-1",
        "include_thumbnails": "0",
        "limit": "1",
    }
    assert request.call_args.kwargs["bypass_cache"] is True


async def test_shared_poll_checks_only_one_missing_id(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    clock = [100.0]
    request = AsyncMock(
        side_effect=[[_event(event_id=f"event-{index}") for index in range(8)], [], []]
    )
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
        patch.object(adapter, "monotonic", side_effect=lambda: clock[0]),
    ):
        await provider.async_get_recording_state(hass, "camera.front")
        clock[0] = 106.0
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
    assert request.await_count == 3


async def test_stale_active_row_cannot_resurrect_stop_but_new_native_id_is_visible(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    clock = [100.0]
    old = _event(event_id="stopped")
    new = _event(event_id="new-native")
    request = AsyncMock(
        side_effect=[
            [],
            {"success": True, "event_id": "stopped"},
            {"success": True},
            [old],
            [old],
            [old, new],
            [old],
            [new],
            [{**old, "end_time": 101.0}],
        ]
    )
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
        patch.object(adapter, "monotonic", side_effect=lambda: clock[0]),
    ):
        await provider.async_set_recording(hass, "camera.front", True)
        await provider.async_set_recording(hass, "camera.front", False)
        clock[0] = 106.0
        assert not (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
        clock[0] = 112.0
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
        clock[0] = 118.0
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
    instance = next(iter(provider._instances.values()))
    assert not instance.stopped_events
    assert list(instance.known_events) == ["new-native"]
    assert request.await_count == 9
    assert [call.args[2] for call in request.call_args_list].count("PUT") == 1


async def test_stop_tombstones_share_retention_bound_and_verify_one_per_poll(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    clock = [100.0]
    created = []

    async def request(_hass, _source, method, _path, **kwargs):
        if method == "POST":
            event_id = f"created-{len(created)}"
            created.append(event_id)
            return {"success": True, "event_id": event_id}
        if method == "PUT":
            return {"success": True}
        event_id = kwargs["params"].get("event_id")
        return [{**_event(event_id=event_id), "end_time": 101.0}] if event_id else []

    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(
            adapter, "async_request_json", AsyncMock(side_effect=request)
        ) as calls,
        patch.object(adapter, "monotonic", side_effect=lambda: clock[0]),
        patch.object(adapter, "_EVENT_LIMIT", 2),
    ):
        for _ in range(2):
            await provider.async_set_recording(hass, "camera.front", True)
            await provider.async_set_recording(hass, "camera.front", False)
        instance = next(iter(provider._instances.values()))
        assert len(instance.stopped_events) == 2
        with pytest.raises(HomeAssistantError, match="Too many"):
            await provider.async_set_recording(hass, "camera.front", True)
        assert len(created) == 2
        before = calls.await_count
        clock[0] = 106.0
        await provider.async_get_recording_state(hass, "camera.front")
        assert len(instance.stopped_events) == 1
        assert calls.await_count == before + 2
        clock[0] = 112.0
        await provider.async_get_recording_state(hass, "camera.front")
        assert not instance.stopped_events
        assert calls.await_count == before + 4


async def test_external_stop_verification_is_not_delayed_by_old_stop_tombstones(
    hass: HomeAssistant,
) -> None:
    provider = adapter.FrigateCameraRecordingProvider()
    source = _source()
    clock = [100.0]
    native = _event(event_id="external-current")
    instance = provider._instance(hass, source)
    instance.stopped_events = {
        f"old-{index}": _event(event_id=f"old-{index}") for index in range(16)
    }
    instance.verification_cursor = 10
    active = [True]
    verified = []

    async def request(_hass, _source, _method, _path, **kwargs):
        event_id = kwargs["params"].get("event_id")
        if event_id is None:
            return [native] if active[0] else []
        verified.append(event_id)
        return [{**_event(event_id=event_id), "end_time": 101.0}]

    with (
        patch.object(adapter, "_source", AsyncMock(return_value=source)),
        patch.object(adapter, "async_request_json", AsyncMock(side_effect=request)),
        patch.object(adapter, "monotonic", side_effect=lambda: clock[0]),
    ):
        assert (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
        active[0] = False
        clock[0] = 106.0
        assert not (
            await provider.async_get_recording_state(hass, "camera.front")
        ).recording
    assert verified[-1] == "external-current"


async def test_restored_deadline_verifies_exact_capture_before_stopping(
    hass: HomeAssistant,
):
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(
        side_effect=[[], [_event(event_id="restored")], {"success": True}]
    )
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        state = await provider.async_set_recording(
            hass, "camera.front", False, "restored"
        )
    assert not state.recording
    assert request.await_args_list[1].kwargs["params"]["event_id"] == "restored"
    assert request.await_args_list[2].args[2:] == ("PUT", "api/events/restored/end")


@pytest.mark.parametrize(
    "rows",
    [
        [],
        [{"id": "restored", "camera": "other", "label": "on_demand", "end_time": None}],
    ],
)
async def test_restored_deadline_cannot_accept_missing_or_foreign_capture(
    hass: HomeAssistant, rows
):
    provider = adapter.FrigateCameraRecordingProvider()
    request = AsyncMock(return_value=rows)
    with (
        patch.object(adapter, "_source", AsyncMock(return_value=_source())),
        patch.object(adapter, "async_request_json", request),
    ):
        with pytest.raises(
            HomeAssistantError, match="verify scheduled recording|does not belong"
        ):
            await provider.async_set_recording(hass, "camera.front", False, "restored")
    assert request.await_count <= 2
    assert all(call.args[2] == "GET" for call in request.await_args_list)
