"""On-demand recording uses provider truth and does not alter live recording policy."""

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


def _source(hass: HomeAssistant) -> SimpleNamespace:
    hass.data["frigate"] = {
        "entry": {"config": {"cameras": {"front": {"record": {"enabled": True}}}}}
    }
    return SimpleNamespace(
        config_entry=SimpleNamespace(entry_id="entry"), camera_name="front"
    )


def _event() -> dict[str, object]:
    return {
        "id": "event-1",
        "camera": "front",
        "label": adapter._LABEL,
        "end_time": None,
    }


async def test_frigate_start_confirms_manual_event_without_changing_config(
    hass: HomeAssistant,
) -> None:
    source = _source(hass)
    request = AsyncMock(
        side_effect=[
            [],
            hass.data["frigate"]["entry"]["config"],
            {"success": True, "event_id": "event-1"},
            [_event()],
        ]
    )
    with (
        patch.object(adapter, "async_resolve_source", AsyncMock(return_value=source)),
        patch.object(adapter, "async_request_json", request),
    ):
        state = await adapter.async_set_recording(hass, "camera.front", True)
    assert state == CameraRecordingState(True, True)
    create = request.call_args_list[2]
    assert create.args[2:4] == ("POST", f"api/events/front/{adapter._LABEL}/create")
    assert create.kwargs["json_body"]["duration"] is None
    assert create.kwargs["json_body"]["include_recording"] is True
    assert all(
        call.args[2] == "GET" or "config" not in call.args[3]
        for call in request.call_args_list
    )
    assert request.call_args_list[0].kwargs["bypass_cache"] is True


async def test_stop_only_ends_our_camera_event_and_waits_for_truth(
    hass: HomeAssistant,
) -> None:
    source = _source(hass)
    unrelated = {**_event(), "id": "other", "label": "person"}
    request = AsyncMock(side_effect=[[_event(), unrelated], {"success": True}, []])
    with (
        patch.object(adapter, "async_resolve_source", AsyncMock(return_value=source)),
        patch.object(adapter, "async_request_json", request),
    ):
        assert await adapter.async_set_recording(
            hass, "camera.front", False
        ) == CameraRecordingState(True, False)
    assert request.call_args_list[1].args[2:4] == ("PUT", "api/events/event-1/end")


async def test_navigation_or_ha_reload_rediscovers_existing_recording(
    hass: HomeAssistant,
) -> None:
    source = _source(hass)
    with (
        patch.object(adapter, "async_resolve_source", AsyncMock(return_value=source)),
        patch.object(adapter, "async_request_json", AsyncMock(return_value=[_event()])),
    ):
        assert await adapter.async_get_recording_state(
            hass, "camera.front"
        ) == CameraRecordingState(True, True)
        assert await adapter.async_set_recording(
            hass, "camera.front", True
        ) == CameraRecordingState(True, True)


async def test_disabled_recording_cannot_start_and_provider_rejection_is_not_success(
    hass: HomeAssistant,
) -> None:
    source = _source(hass)
    hass.data["frigate"]["entry"]["config"]["cameras"]["front"]["record"]["enabled"] = (
        False
    )
    with (
        patch.object(adapter, "async_resolve_source", AsyncMock(return_value=source)),
        patch.object(
            adapter, "async_request_json", AsyncMock(return_value=[])
        ) as request,
    ):
        assert (
            await adapter.async_get_recording_state(hass, "camera.front")
            == CameraRecordingState()
        )
        with pytest.raises(HomeAssistantError):
            await adapter.async_set_recording(hass, "camera.front", True)
        assert all(call.args[2] == "GET" for call in request.call_args_list)
    _source(hass)
    with (
        patch.object(adapter, "async_resolve_source", AsyncMock(return_value=source)),
        patch.object(
            adapter,
            "async_request_json",
            AsyncMock(
                side_effect=[
                    [],
                    hass.data["frigate"]["entry"]["config"],
                    {"success": False},
                ]
            ),
        ),
    ):
        with pytest.raises(HomeAssistantError):
            await adapter.async_set_recording(hass, "camera.front", True)


async def test_backend_serializes_cards_and_optional_discovery_failure_is_isolated(
    hass: HomeAssistant,
) -> None:
    entity = er.async_get(hass).async_get_or_create("camera", "example", "front")
    active = False
    concurrent = 0
    peak = 0

    async def set_recording(
        _hass: HomeAssistant, _entity: str, recording: bool
    ) -> CameraRecordingState:
        nonlocal active, concurrent, peak
        concurrent += 1
        peak = max(peak, concurrent)
        await asyncio.sleep(0)
        active = recording
        concurrent -= 1
        return CameraRecordingState(True, active)

    provider = SimpleNamespace(
        async_get_recording_state=AsyncMock(
            return_value=CameraRecordingState(True, False)
        ),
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
        first = await service.async_snapshot(entity.entity_id)
        assert first.recording_supported and not first.recording
        await service.async_snapshot(entity.entity_id)
        assert provider.async_get_recording_state.await_count == 1
        listener = Mock()
        unsubscribe = service.async_subscribe(entity.entity_id, listener)
        assert entity.entity_id in service._monitor_tasks
        await asyncio.gather(
            service.async_set_recording(entity.entity_id, True),
            service.async_set_recording(entity.entity_id, False),
        )
        assert peak == 1
        assert listener.call_count == 2
        assert not listener.call_args.args[0].recording
        unsubscribe()
        await service.async_set_recording(entity.entity_id, True)
        provider.async_set_recording.side_effect = HomeAssistantError(
            "provider unavailable"
        )
        provider.async_get_recording_state.side_effect = HomeAssistantError(
            "provider unavailable"
        )
        with pytest.raises(HomeAssistantError):
            await service.async_set_recording(entity.entity_id, False)
        snapshot = await service.async_snapshot(entity.entity_id)
        assert snapshot.recording
        assert snapshot.recording_supported
        assert not snapshot.recording_available
        assert not snapshot.supported  # suspension remains its independent capability
        assert not (
            await service.async_snapshot("camera.unsupported")
        ).recording_supported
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


async def test_start_checks_current_recording_settings_not_stale_ha_discovery(
    hass: HomeAssistant,
) -> None:
    source = _source(hass)  # HA discovery still reports enabled.
    current_config = {"cameras": {"front": {"record": {"enabled": False}}}}
    request = AsyncMock(side_effect=[[], current_config])
    with (
        patch.object(adapter, "async_resolve_source", AsyncMock(return_value=source)),
        patch.object(adapter, "async_request_json", request),
    ):
        with pytest.raises(HomeAssistantError, match="Enable recording"):
            await adapter.async_set_recording(hass, "camera.front", True)
    assert all(call.args[2] == "GET" for call in request.call_args_list)
