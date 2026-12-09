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

    async def change(*_args):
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
