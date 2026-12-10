"""Recording ownership responses never depend on post-write provider reads."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.camera_runtime import CameraRuntimeService
from custom_components.camera_optics.providers.camera import (
    CameraRecordingState,
    CameraRuntimeState,
)


def _service(hass: HomeAssistant):
    entity = er.async_get(hass).async_get_or_create("camera", "example", "front")
    runtime = SimpleNamespace(
        async_get_state=AsyncMock(
            return_value=CameraRuntimeState(
                True,
                "example",
                True,
                False,
            )
        ),
        async_set_suspended=AsyncMock(),
    )
    recording = SimpleNamespace(
        async_get_recording_state=AsyncMock(),
        async_set_recording=AsyncMock(),
    )
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="example",
            entity_platforms=frozenset({"example"}),
            camera_runtime=runtime,
            camera_recording=recording,
        )
    )
    return CameraRuntimeService(hass, registry), entity.entity_id, runtime, recording


@pytest.mark.parametrize("active", [True, False])
async def test_command_returns_accepted_state_without_post_write_reads(
    hass: HomeAssistant,
    active: bool,
) -> None:
    service, entity_id, runtime, recording = _service(hass)
    sequence = []

    async def runtime_state(*_args):
        sequence.append("runtime")
        if len(sequence) > 1:
            raise HomeAssistantError("runtime became unavailable")
        return CameraRuntimeState(True, "example", True, False)

    async def change(*_args, **_kwargs):
        sequence.append("recording")
        return CameraRecordingState(True, active, "created" if active else None)

    runtime.async_get_state.side_effect = runtime_state
    recording.async_set_recording.side_effect = change
    listener = Mock()
    service._subscribers[entity_id] = {listener}
    try:
        result = await service.async_set_recording(entity_id, active)
        assert sequence == ["runtime", "recording"]
        assert result.recording is active
        assert result.recording_available
        assert result.recording_id == ("created" if active else None)
        recording.async_get_recording_state.assert_not_awaited()
        listener.assert_called_once()
        assert listener.call_args.args[0].recording_id is None
    finally:
        await service.async_close()


async def test_runtime_failure_happens_before_recording_mutation(
    hass: HomeAssistant,
) -> None:
    service, entity_id, runtime, recording = _service(hass)
    runtime.async_get_state.side_effect = HomeAssistantError("offline")
    try:
        with pytest.raises(HomeAssistantError, match="offline"):
            await service.async_set_recording(entity_id, True)
        recording.async_set_recording.assert_not_awaited()
    finally:
        await service.async_close()


async def test_timed_start_persists_exact_id_and_stop_rejects_duration(
    hass: HomeAssistant,
) -> None:
    service, entity_id, _runtime, recording = _service(hass)
    recording.async_set_recording.return_value = CameraRecordingState(
        True, True, "timed"
    )
    schedules = service._recording_schedules
    schedules._store.async_save = AsyncMock()
    try:
        await service.async_set_recording(entity_id, True, duration_seconds=300)
        recording.async_set_recording.assert_awaited_once_with(
            hass, entity_id, True, None
        )
        assert (entity_id, "timed") in schedules._deadlines
        schedules._store.async_save.assert_awaited_once()
        with pytest.raises(HomeAssistantError, match="Duration"):
            await service.async_set_recording(entity_id, False, duration_seconds=300)
        assert recording.async_set_recording.await_count == 1
    finally:
        await service.async_close()


async def test_timer_storage_failure_ends_only_the_new_capture(
    hass: HomeAssistant,
) -> None:
    service, entity_id, _runtime, recording = _service(hass)
    recording.async_set_recording.side_effect = [
        CameraRecordingState(True, True, "new"),
        CameraRecordingState(True, False),
    ]
    service._recording_schedules._store.async_save = AsyncMock(
        side_effect=OSError("disk full")
    )
    try:
        with pytest.raises(HomeAssistantError, match="save recording duration"):
            await service.async_set_recording(entity_id, True, duration_seconds=120)
        assert recording.async_set_recording.await_args_list[-1].args == (
            hass,
            entity_id,
            False,
            "new",
        )
        assert not service._recording_schedules._timers
    finally:
        await service.async_close()


async def test_explicit_early_stop_retires_the_deadline(hass: HomeAssistant) -> None:
    service, entity_id, _runtime, recording = _service(hass)
    recording.async_set_recording.side_effect = [
        CameraRecordingState(True, True, "new"),
        CameraRecordingState(True, False),
    ]
    service._recording_schedules._store.async_save = AsyncMock()
    try:
        await service.async_set_recording(entity_id, True, duration_seconds=300)
        await service.async_set_recording(entity_id, False)
        assert not service._recording_schedules._deadlines
        assert not service._recording_schedules._timers
        assert service._recording_schedules._store.async_save.await_args.args == (
            {"deadlines": []},
        )
    finally:
        await service.async_close()


async def test_deadline_snapshot_tracks_only_matching_provider_active_ids(
    hass: HomeAssistant,
) -> None:
    service, entity_id, _runtime, recording = _service(hass)
    schedules = service._recording_schedules
    schedules._store.async_save = AsyncMock()
    recording.async_set_recording.return_value = CameraRecordingState(
        True, True, "timed", ("timed",)
    )
    try:
        started = await service.async_set_recording(
            entity_id, True, duration_seconds=120
        )
        assert started.recording_ends_at is not None
        recording.async_get_recording_state.return_value = CameraRecordingState(
            True, True, active_ids=("timed",)
        )
        assert (
            await service.async_snapshot(entity_id)
        ).recording_ends_at == started.recording_ends_at
        recording.async_get_recording_state.return_value = CameraRecordingState(
            True, True, active_ids=("another-client",)
        )
        assert (await service.async_snapshot(entity_id)).recording_ends_at is None
        # An old deadline stays exact-ID scoped and never describes the new capture.
        assert (entity_id, "timed") in schedules._deadlines
        recording.async_get_recording_state.return_value = CameraRecordingState(
            True, False
        )
        assert (await service.async_snapshot(entity_id)).recording_ends_at is None
    finally:
        await service.async_close()
