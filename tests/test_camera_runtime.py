"""Tests for provider-owned camera suspension and resume scheduling."""

import asyncio
import sys
from collections import Counter
from datetime import timedelta
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import (
    Context,
    HomeAssistant,
    ServiceCall,
    callback,
    is_callback,
)
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.camera_runtime import (
    CameraRuntimeService,
    CameraRuntimeSnapshot,
)
from custom_components.camera_optics.providers.camera import CameraRuntimeState
from custom_components.camera_optics.providers.frigate import camera as frigate_camera
from custom_components.camera_optics.providers.frigate.camera import (
    async_get_state,
    async_set_suspended,
)
from custom_components.camera_optics.providers.reolink import camera as reolink_camera


async def test_reolink_privacy_tracks_the_device_switch(
    hass: HomeAssistant,
) -> None:
    """Privacy mode remains controllable while Reolink's live entity is unavailable."""
    config = MockConfigEntry(domain="reolink", data={})
    config.add_to_hass(hass)
    devices = dr.async_get(hass)
    device = devices.async_get_or_create(
        config_entry_id=config.entry_id, identifiers={("reolink", "device")}
    )
    registry = er.async_get(hass)
    camera = registry.async_get_or_create(
        "camera", "reolink", "device_0_main", config_entry=config, device_id=device.id
    )
    privacy = registry.async_get_or_create(
        "switch",
        "reolink",
        "device_0_privacy_mode",
        config_entry=config,
        device_id=device.id,
        translation_key="privacy_mode",
        suggested_object_id="renamed_switch",
    )
    registry.async_get_or_create(
        "switch",
        "reolink",
        "device_0_privacy_mask",
        config_entry=config,
        device_id=device.id,
        translation_key="privacy_mask",
    )
    hass.states.async_set(camera.entity_id, "unavailable")
    hass.states.async_set(privacy.entity_id, "on")
    await hass.async_block_till_done()

    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="reolink",
            entity_platforms=frozenset({"reolink"}),
            camera_runtime=reolink_camera,
        )
    )
    runtime = CameraRuntimeService(hass, providers)
    initial = await runtime.async_snapshot(camera.entity_id)
    assert initial.supported and initial.suspended
    snapshots: list[CameraRuntimeSnapshot] = []
    stop = runtime.async_subscribe(camera.entity_id, snapshots.append, initial)
    try:
        hass.states.async_set(privacy.entity_id, "off")
        await hass.async_block_till_done()
        assert snapshots[-1].supported and not snapshots[-1].suspended
        assert not snapshots[-1].available

        @callback
        def enable_privacy(call: ServiceCall) -> None:
            assert call.data["entity_id"] == privacy.entity_id
            hass.states.async_set(privacy.entity_id, "on")

        hass.services.async_register("switch", "turn_on", enable_privacy)
        snapshot = await runtime.async_set_suspended(camera.entity_id, True, None, None)
        assert snapshot.supported and snapshot.suspended
    finally:
        stop()
        await runtime.async_close()


async def test_camera_readiness_waits_for_home_assistant_registration(
    hass: HomeAssistant,
) -> None:
    """Restored state must not start media before HA registers the camera."""
    service = CameraRuntimeService(hass)
    camera = Mock()
    lookup = Mock(
        side_effect=[
            HomeAssistantError("Camera not found"),
            HomeAssistantError("Camera not found"),
            camera,
        ]
    )
    camera_helper = ModuleType("homeassistant.components.camera.helper")
    camera_helper.get_camera_from_entity_id = lookup  # type: ignore[attr-defined]

    with (
        patch.dict(
            sys.modules,
            {"homeassistant.components.camera.helper": camera_helper},
        ),
        patch(
            "custom_components.camera_optics.features.camera_runtime.asyncio.sleep",
            AsyncMock(),
        ),
    ):
        ready = await service.async_wait_ready("camera.porch")

    assert ready is True
    assert lookup.call_count == 3
    await service.async_close()


async def test_frigate_camera_runtime_uses_public_camera_contract() -> None:
    """Frigate state and commands stay behind the provider capability."""
    services = SimpleNamespace(async_call=AsyncMock())
    hass = SimpleNamespace(
        services=services,
        states={
            "camera.porch": SimpleNamespace(
                state="idle",
                attributes={
                    "camera_name": "porch",
                    "client_id": "frigate",
                    "supported_features": 0,
                },
            )
        },
    )

    with patch.object(
        frigate_camera, "_async_configured_enabled", AsyncMock(return_value=True)
    ):
        state = await async_get_state(hass, "camera.porch")  # type: ignore[arg-type]

    assert state == CameraRuntimeState(
        available=True,
        provider="frigate",
        supported=True,
        suspended=True,
    )
    hass.states["camera.porch"] = SimpleNamespace(
        state="recording",
        attributes={
            "camera_name": "porch",
            "client_id": "frigate",
            "supported_features": 2,
        },
    )
    with patch.object(
        frigate_camera, "_async_configured_enabled", AsyncMock(return_value=True)
    ):
        active_state = await async_get_state(hass, "camera.porch")  # type: ignore[arg-type]
    assert active_state.suspended is False
    assert active_state.supported is True
    context = Context(user_id="user")
    await async_set_suspended(
        hass,  # type: ignore[arg-type]
        "camera.porch",
        False,
        context,
    )
    services.async_call.assert_awaited_once_with(
        "camera",
        "turn_on",
        {"entity_id": "camera.porch"},
        blocking=True,
        context=context,
    )


async def test_frigate_configuration_disable_is_distinct_and_refreshes(
    hass: HomeAssistant,
) -> None:
    """The owning instance's base configuration disambiguates identical HA states."""
    registry = er.async_get(hass)
    urls = ("http://first-frigate", "http://second-frigate")
    cameras = []
    for index, url in enumerate(urls):
        entry = MockConfigEntry(domain="frigate", data={"url": url})
        entry.add_to_hass(hass)
        camera = registry.async_get_or_create(
            "camera", "frigate", f"porch-{index}", config_entry=entry
        )
        cameras.append(camera.entity_id)
        hass.states.async_set(
            camera.entity_id,
            "idle",
            {
                "camera_name": "porch",
                "client_id": "frigate",
                "supported_features": 0,
            },
        )
    flags = {urls[0]: False, urls[1]: True}
    fetched: Counter[str] = Counter()

    async def config(_hass, source, method, path):
        assert (method, path) == ("GET", "api/config")
        fetched[source.base_url] += 1
        return {
            "cameras": {
                "porch": {
                    "enabled": False,
                    "enabled_in_config": flags.get(source.base_url),
                }
            }
        }

    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate",
            entity_platforms=frozenset({"frigate"}),
            camera_runtime=frigate_camera,
        )
    )
    runtime = CameraRuntimeService(hass, providers)
    clock = Mock(return_value=0.0)
    command = AsyncMock()
    with (
        patch.object(
            frigate_camera, "async_get_frigate_client", AsyncMock(return_value=Mock())
        ),
        patch.object(frigate_camera, "async_request_json", config),
        patch.object(frigate_camera, "async_set_suspended", command),
        patch.object(frigate_camera, "monotonic", clock),
    ):
        disabled, repeated, suspended = await asyncio.gather(
            runtime.async_snapshot(cameras[0]),
            runtime.async_snapshot(cameras[0]),
            runtime.async_snapshot(cameras[1]),
        )
        assert not disabled.available and disabled.disabled
        assert (
            not disabled.supported and not disabled.suspended and not disabled.missing
        )
        assert repeated == disabled
        assert suspended.available and suspended.supported and suspended.suspended
        assert not suspended.disabled
        assert fetched == Counter(urls)
        with pytest.raises(HomeAssistantError, match="disabled"):
            await runtime.async_set_suspended(cameras[0], False, None, None)
        command.assert_not_awaited()

        flags[urls[0]] = True
        clock.return_value = 20.0
        recovered = await runtime.async_snapshot(cameras[0])
        assert recovered.supported and recovered.suspended and not recovered.disabled

        del flags[urls[0]]
        clock.return_value = 40.0
        unknown = await runtime.async_snapshot(cameras[0])
        assert not unknown.disabled and not unknown.supported and not unknown.suspended
    await runtime.async_close()


async def test_timed_suspension_preserves_provider_authority(
    hass: HomeAssistant,
) -> None:
    """A timer never overrides a provider-reported external resume."""
    provider_suspended = False

    async def get_state(_hass: HomeAssistant, _entity_id: str) -> CameraRuntimeState:
        return CameraRuntimeState(
            available=True,
            provider="frigate",
            supported=True,
            suspended=provider_suspended,
        )

    async def set_suspended(
        _hass: HomeAssistant,
        _entity_id: str,
        suspended: bool,
        _context: Context | None,
    ) -> None:
        nonlocal provider_suspended
        provider_suspended = suspended

    provider = SimpleNamespace(
        async_get_state=get_state,
        async_set_suspended=AsyncMock(side_effect=set_suspended),
    )
    service = CameraRuntimeService(hass)
    service._store.async_save = AsyncMock()  # type: ignore[method-assign]

    with patch.object(service, "_provider", return_value=provider):
        snapshot = await service.async_set_suspended(
            "camera.porch",
            True,
            timedelta(hours=1, minutes=15),
            Context(user_id="user"),
        )
        provider_suspended = False
        externally_resumed = await service.async_snapshot("camera.porch")
        await service._async_reconcile("camera.porch")  # noqa: SLF001

    assert snapshot.resume_at is not None
    assert snapshot.supported is True
    assert snapshot.suspended is True
    assert externally_resumed.suspended is False
    assert externally_resumed.resume_at is not None
    assert provider.async_set_suspended.await_count == 1
    assert provider.async_set_suspended.await_args_list[0].args[2] is True
    assert "camera.porch" not in service._schedules  # noqa: SLF001
    assert service._store.async_save.await_count == 2  # type: ignore[attr-defined]
    await service.async_close()


async def test_runtime_changes_publish_to_every_subscribed_client(
    hass: HomeAssistant,
) -> None:
    """Provider-confirmed commands broadcast to every subscribed client."""
    provider_suspended = False

    async def get_state(_hass: HomeAssistant, _entity_id: str) -> CameraRuntimeState:
        return CameraRuntimeState(
            available=True,
            provider="frigate",
            supported=True,
            suspended=provider_suspended,
        )

    async def set_suspended(
        _hass: HomeAssistant,
        _entity_id: str,
        suspended: bool,
        _context: Context | None,
    ) -> None:
        nonlocal provider_suspended
        provider_suspended = suspended

    provider = SimpleNamespace(
        async_get_state=get_state,
        async_set_suspended=set_suspended,
    )
    service = CameraRuntimeService(hass)
    service._store.async_save = AsyncMock()  # type: ignore[method-assign]
    first_listener = Mock()
    second_listener = Mock()

    with patch.object(service, "_provider", return_value=provider):
        unsubscribe_first = service.async_subscribe("camera.porch", first_listener)
        unsubscribe_second = service.async_subscribe("camera.porch", second_listener)
        await service.async_set_suspended(
            "camera.porch", True, None, Context(user_id="user")
        )
        await service.async_set_suspended(
            "camera.porch", False, None, Context(user_id="user")
        )

    assert [call.args[0].suspended for call in first_listener.call_args_list] == [
        True,
        False,
    ]
    assert [call.args[0].suspended for call in second_listener.call_args_list] == [
        True,
        False,
    ]
    unsubscribe_first()
    unsubscribe_second()
    await service.async_close()


async def test_state_change_listeners_are_event_loop_callbacks(
    hass: HomeAssistant,
) -> None:
    """HA must never dispatch runtime state listeners through its executor."""
    registered: list[object] = []

    def track_state_change(
        _hass: HomeAssistant, _entities: list[str], listener: object
    ) -> Mock:
        registered.append(listener)
        return Mock()

    provider = SimpleNamespace(
        async_get_state=AsyncMock(
            return_value=CameraRuntimeState(
                available=True,
                provider="test",
                supported=True,
                suspended=False,
            )
        )
    )
    service = CameraRuntimeService(hass)

    with (
        patch(
            "custom_components.camera_optics.features.camera_runtime."
            "async_track_state_change_event",
            side_effect=track_state_change,
        ),
        patch.object(service, "_provider", return_value=None),
    ):
        await service._async_wait_for_provider_state(  # noqa: SLF001
            provider, "camera.waiting", False
        )
        unsubscribe = service.async_subscribe("camera.subscriber", Mock())
        service._watch_entity("camera.scheduled")  # noqa: SLF001

    assert len(registered) == 3
    assert all(is_callback(listener) for listener in registered)
    unsubscribe()
    await service.async_close()


async def test_external_provider_state_is_published_without_local_intent(
    hass: HomeAssistant,
) -> None:
    """An external provider resume replaces the suspended presentation."""
    provider_suspended = True

    async def get_state(_hass: HomeAssistant, _entity_id: str) -> CameraRuntimeState:
        return CameraRuntimeState(
            available=True,
            provider="frigate",
            supported=True,
            suspended=provider_suspended,
        )

    provider = SimpleNamespace(async_get_state=get_state)
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="test-provider",
            entity_platforms=frozenset({"test-camera"}),
            camera_runtime=provider,
            camera_runtime_poll_interval=0.01,
        )
    )
    service = CameraRuntimeService(hass, providers)
    observed: list[bool] = []
    resumed = asyncio.Event()

    def listener(snapshot: CameraRuntimeSnapshot) -> None:
        suspended = snapshot.suspended
        observed.append(suspended)
        if not suspended:
            resumed.set()

    registry = SimpleNamespace(
        async_get=Mock(return_value=SimpleNamespace(platform="test-camera"))
    )
    with patch(
        "custom_components.camera_optics.features.camera_runtime.er.async_get",
        return_value=registry,
    ):
        initial = await service.async_snapshot("camera.porch")
        unsubscribe = service.async_subscribe("camera.porch", listener, initial)
        provider_suspended = False
        await asyncio.wait_for(resumed.wait(), timeout=1)

    assert observed == [False]
    unsubscribe()
    await service.async_close()


async def test_runtime_state_bursts_coalesce_provider_refreshes(
    hass: HomeAssistant,
) -> None:
    """Many HA events create one active refresh and one bounded follow-up."""
    service = CameraRuntimeService(hass)
    started = asyncio.Event()
    release = asyncio.Event()
    snapshot_calls = 0

    async def snapshot(_entity_id: str) -> CameraRuntimeSnapshot:
        nonlocal snapshot_calls
        snapshot_calls += 1
        started.set()
        await release.wait()
        return CameraRuntimeSnapshot(
            available=True,
            entity_id="camera.porch",
            provider="test",
            resume_at=None,
            supported=True,
            suspended=False,
        )

    service.async_snapshot = snapshot  # type: ignore[method-assign]
    unsubscribe = service.async_subscribe("camera.porch", Mock())

    service._start_snapshot_notification("camera.porch")  # noqa: SLF001
    await started.wait()
    for _index in range(20):
        service._start_snapshot_notification("camera.porch")  # noqa: SLF001
    assert len(service._snapshot_tasks) == 1  # noqa: SLF001

    release.set()
    await hass.async_block_till_done()

    assert snapshot_calls == 2
    assert service._snapshot_tasks == {}  # noqa: SLF001
    unsubscribe()
    await service.async_close()


async def test_runtime_close_cancels_owned_snapshot_refreshes(
    hass: HomeAssistant,
) -> None:
    """Integration unload awaits an in-flight provider refresh cancellation."""
    service = CameraRuntimeService(hass)
    started = asyncio.Event()
    cancelled = asyncio.Event()

    async def snapshot(_entity_id: str) -> CameraRuntimeSnapshot:
        started.set()
        try:
            await asyncio.Event().wait()
        finally:
            cancelled.set()
        raise AssertionError("unreachable")

    service.async_snapshot = snapshot  # type: ignore[method-assign]
    service.async_subscribe("camera.porch", Mock())
    service._start_snapshot_notification("camera.porch")  # noqa: SLF001
    await started.wait()

    await service.async_close()

    assert cancelled.is_set()
    assert service._snapshot_tasks == {}  # noqa: SLF001


async def test_camera_runtime_resolver_is_provider_extensible(
    hass: HomeAssistant,
) -> None:
    """Camera behavior resolves from the entity owner instead of a Frigate branch."""
    registry = SimpleNamespace(
        async_get=Mock(return_value=SimpleNamespace(platform="motioneye"))
    )
    provider = SimpleNamespace()
    providers = ProviderRegistry()
    unregister = providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="motioneye-addon",
            entity_platforms=frozenset({"motioneye"}),
            camera_runtime=provider,
        )
    )
    service = CameraRuntimeService(hass, providers)

    with patch(
        "custom_components.camera_optics.features.camera_runtime.er.async_get",
        return_value=registry,
    ):
        assert service._provider("camera.garden") is provider  # noqa: SLF001
        assert service._provider("camera.garden") is provider  # noqa: SLF001
        unregister()
        assert service._provider("camera.garden") is None  # noqa: SLF001


async def test_missing_camera_is_confirmed_only_after_startup_and_registry_check(
    hass: HomeAssistant,
) -> None:
    """Absence during startup or a registered unavailable camera is not deletion."""
    from homeassistant.core import CoreState

    hass.set_state(CoreState.starting)
    service = CameraRuntimeService(hass)
    registry = SimpleNamespace(async_get=Mock(return_value=None))
    with patch(
        "custom_components.camera_optics.features.camera_runtime.er.async_get",
        return_value=registry,
    ):
        assert (await service.async_snapshot("camera.removed")).missing is False
        hass.set_state(CoreState.running)
        assert (await service.async_snapshot("camera.removed")).missing is True
        registry.async_get.return_value = SimpleNamespace(platform="unloaded")
        assert (await service.async_snapshot("camera.removed")).missing is False
        registry.async_get.return_value = None
        hass.states.async_set("camera.removed", "unavailable")
        assert (await service.async_snapshot("camera.removed")).missing is False
    await service.async_close()


async def test_registry_removal_refreshes_missing_status_and_restoration_clears_it(
    hass: HomeAssistant,
) -> None:
    """A state-removal event can precede removal from the entity registry."""
    from homeassistant.helpers import entity_registry as er

    service = CameraRuntimeService(hass)
    registry = SimpleNamespace(
        async_get=Mock(return_value=SimpleNamespace(platform="unloaded"))
    )
    observed: list[CameraRuntimeSnapshot] = []
    with patch(
        "custom_components.camera_optics.features.camera_runtime.er.async_get",
        return_value=registry,
    ):
        initial = await service.async_snapshot("camera.removed")
        assert initial.missing is False
        unsubscribe = service.async_subscribe(
            "camera.removed", observed.append, initial
        )
        registry.async_get.return_value = None
        hass.bus.async_fire(
            er.EVENT_ENTITY_REGISTRY_UPDATED,
            {"action": "remove", "entity_id": "camera.removed"},
        )
        await hass.async_block_till_done()
        assert observed[-1].missing is True
        hass.states.async_set("camera.removed", "streaming")
        await hass.async_block_till_done()
        assert observed[-1].missing is False
        unsubscribe()
    await service.async_close()
