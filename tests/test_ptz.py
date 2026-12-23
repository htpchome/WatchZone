"""Tests for provider-neutral PTZ capability and motion ownership."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.core import Context
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.camera_optics.api import ptz as ptz_api
from custom_components.camera_optics.backend_log import BackendDiagnosticLog
from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.ptz import PtzService
from custom_components.camera_optics.providers.frigate.ptz import FrigatePtzProvider
from custom_components.camera_optics.providers.home_assistant.ptz import (
    HomeAssistantPtzProvider,
)
from custom_components.camera_optics.providers.ptz import PtzCapabilities


class FakePtzProvider:
    """Record normalized PTZ calls without depending on a concrete provider."""

    def __init__(self) -> None:
        self.presets: list[tuple[str, str]] = []
        self.starts: list[tuple[str, str]] = []
        self.stops: list[str] = []

    async def async_capabilities(self, hass: Any, entity_id: str) -> PtzCapabilities:
        del hass, entity_id
        return PtzCapabilities(pan=True, tilt=True, presets=("Home",))

    async def async_start(
        self,
        hass: Any,
        entity_id: str,
        direction: str,
        context: Context,
    ) -> None:
        del hass, context
        self.starts.append((entity_id, direction))

    async def async_stop(self, hass: Any, entity_id: str, context: Context) -> None:
        del hass, context
        self.stops.append(entity_id)

    async def async_recall_preset(
        self,
        hass: Any,
        entity_id: str,
        preset: str,
        context: Context,
    ) -> None:
        del hass, context
        self.presets.append((entity_id, preset))


async def test_ptz_service_resolves_capabilities_and_owns_motion() -> None:
    """A released subscription stops exactly the motion that it started."""
    provider = FakePtzProvider()
    service = PtzService(SimpleNamespace(), registry(provider))  # type: ignore[arg-type]

    capabilities = await service.async_capabilities("home_assistant", "camera.front")
    motion = await service.async_start(
        "home_assistant", "camera.front", "left", Context()
    )
    await service.async_stop(motion)
    await service.async_stop(motion)

    assert capabilities.pan is True
    assert capabilities.presets == ("Home",)
    assert provider.starts == [("camera.front", "left")]
    assert provider.stops == ["camera.front"]


async def test_new_ptz_motion_replaces_old_and_stale_cleanup_is_harmless() -> None:
    """Late cleanup from a prior request cannot stop the current request."""
    provider = FakePtzProvider()
    service = PtzService(SimpleNamespace(), registry(provider))  # type: ignore[arg-type]

    old = await service.async_start("home_assistant", "camera.front", "left", Context())
    current = await service.async_start(
        "home_assistant", "camera.front", "right", Context()
    )
    await service.async_stop(old)

    assert provider.starts == [
        ("camera.front", "left"),
        ("camera.front", "right"),
    ]
    assert provider.stops == ["camera.front"]

    await service.async_stop(current)
    assert provider.stops == ["camera.front", "camera.front"]


async def test_release_while_start_is_pending_stops_without_running_queued_move() -> (
    None
):
    """A rapid press and release cannot leave a delayed direction queued."""
    entered = asyncio.Event()
    acknowledge = asyncio.Event()

    class SlowPtzProvider(FakePtzProvider):
        async def async_start(self, *args: Any) -> None:
            await super().async_start(*args)
            entered.set()
            await acknowledge.wait()

    provider = SlowPtzProvider()
    service = PtzService(SimpleNamespace(), registry(provider))  # type: ignore[arg-type]
    held = True
    first = asyncio.create_task(
        service.async_start(
            "home_assistant", "camera.front", "left", Context(), lambda: held
        )
    )
    await entered.wait()
    second = asyncio.create_task(
        service.async_start(
            "home_assistant", "camera.front", "right", Context(), lambda: held
        )
    )
    held = False
    acknowledge.set()

    assert await asyncio.gather(first, second) == [None, None]
    assert provider.starts == [("camera.front", "left")]
    assert provider.stops == ["camera.front"]


@pytest.mark.parametrize("start_fails", [False, True])
@pytest.mark.parametrize("pending_stop", [False, True])
async def test_direction_subscription_accepts_stop_before_slow_camera_acknowledges(
    hass: Any, hass_ws_client: WebSocketGenerator, start_fails: bool, pending_stop: bool
) -> None:
    """A physical Stop can be queued without waiting for the start service result."""
    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "websocket_api", {})
    ptz_api.async_register(hass)
    entered, acknowledge, stopped = asyncio.Event(), asyncio.Event(), asyncio.Event()
    early_stopped = asyncio.Event()

    class SlowPtzProvider(FakePtzProvider):
        def can_acknowledge_direction_early(self, _hass: Any, _entity_id: str) -> bool:
            return True

        def can_stop_during_direction_start(
            self, _hass: Any, _entity_id: str, _direction: str
        ) -> bool:
            return pending_stop

        async def async_start(self, *arguments: Any) -> None:
            await super().async_start(*arguments)
            entered.set()
            await acknowledge.wait()
            if start_fails:
                raise HomeAssistantError("Camera start response did not arrive")

        async def async_stop(self, *arguments: Any) -> None:
            await super().async_stop(*arguments)
            if acknowledge.is_set():
                stopped.set()
            else:
                early_stopped.set()

    provider = SlowPtzProvider()
    diagnostics = BackendDiagnosticLog(enabled=True)
    service = PtzService(hass, registry(provider), diagnostics=diagnostics)
    runtime = SimpleNamespace(ptz=service, backend_log=diagnostics)
    with patch.object(ptz_api, "runtime_from_hass", return_value=runtime):
        client = await hass_ws_client()
        await client.send_json_auto_id(
            {
                "type": "camera_optics/ptz/move",
                "entity_id": "camera.front",
                "provider": "home_assistant",
                "direction": "left",
            }
        )
        try:
            async with asyncio.timeout(3):
                await entered.wait()
                response = await client.receive_json()
                assert response["success"] is True
                await client.send_json_auto_id(
                    {"type": "unsubscribe_events", "subscription": response["id"]}
                )
                assert (await client.receive_json())["success"] is True
                if pending_stop:
                    await early_stopped.wait()
                    assert provider.stops == ["camera.front"]
                else:
                    assert provider.stops == []
                acknowledge.set()
                await stopped.wait()
        finally:
            acknowledge.set()
            await client.close()

    assert provider.stops == ["camera.front"] * (2 if pending_stop else 1)
    records = diagnostics.snapshot()["records"]
    diagnostics.close()
    assert [
        record["code"] for record in records if record["category"] == "backend.ptz"
    ] == [
        "ptz_start_dispatched",
        "ptz_released",
        *(["ptz_stop_dispatched", "ptz_stop_returned"] if pending_stop else []),
        "ptz_start_returned",
        "ptz_stop_dispatched",
        "ptz_stop_returned",
    ]


async def test_preset_recall_stops_directional_motion_without_owning_stop() -> None:
    """Preset recall is finite and does not create another active motion."""
    provider = FakePtzProvider()
    service = PtzService(SimpleNamespace(), registry(provider))  # type: ignore[arg-type]
    motion = await service.async_start(
        "home_assistant", "camera.front", "left", Context()
    )

    await service.async_recall_preset(
        "home_assistant", "camera.front", "Home", Context()
    )
    await service.async_stop(motion)

    assert provider.starts == [("camera.front", "left")]
    assert provider.stops == ["camera.front"]
    assert provider.presets == [("camera.front", "Home")]


async def test_ptz_service_stops_all_motion_during_unload() -> None:
    """Integration unload leaves no provider movement active."""
    provider = FakePtzProvider()
    service = PtzService(SimpleNamespace(), registry(provider))  # type: ignore[arg-type]
    await service.async_start("home_assistant", "camera.front", "up", Context())
    await service.async_start("home_assistant", "camera.back", "down", Context())

    await service.async_close()

    assert sorted(provider.stops) == ["camera.back", "camera.front"]


@pytest.mark.parametrize("platform", ["example", "reolink"])
async def test_home_assistant_ptz_detects_and_uses_same_device_buttons(
    hass: Any,
    platform: str,
) -> None:
    """Generic HA button entities are sufficient; Frigate is not required."""
    entity_registry = er.async_get(hass)
    config_entry = MockConfigEntry(domain=platform, data={})
    config_entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=config_entry.entry_id,
        identifiers={(platform, "front")},
    )
    camera = entity_registry.async_get_or_create(
        "camera",
        platform,
        "front",
        device_id=device.id,
        suggested_object_id="front",
    )
    buttons: dict[str, str] = {}
    for key in (
        "ptz_up",
        "ptz_down",
        "ptz_left",
        "ptz_right",
        "ptz_zoom_in",
        "ptz_zoom_out",
        "ptz_focus_near",
        "focus_far",
        "ptz_stop",
    ):
        entry = entity_registry.async_get_or_create(
            "button",
            platform,
            key,
            device_id=device.id,
            suggested_object_id=key,
            translation_key=key,
        )
        buttons[key] = entry.entity_id
    calls: list[str] = []

    async def async_press(call: Any) -> None:
        calls.append(call.data["entity_id"])

    hass.services.async_register("button", "press", async_press)
    provider = HomeAssistantPtzProvider()

    capabilities = await provider.async_capabilities(hass, camera.entity_id)
    assert provider.can_acknowledge_direction_early(hass, camera.entity_id)
    assert provider.can_stop_during_direction_start(hass, camera.entity_id, "left") is (
        platform == "reolink"
    )
    assert not provider.can_stop_during_direction_start(
        hass, camera.entity_id, "zoom_in"
    )
    await provider.async_start(hass, camera.entity_id, "left", Context())
    await provider.async_stop(hass, camera.entity_id, Context())
    await provider.async_start(hass, camera.entity_id, "zoom_in", Context())
    await provider.async_start(hass, camera.entity_id, "focus_in", Context())
    await provider.async_start(hass, camera.entity_id, "focus_out", Context())

    assert capabilities.pan is True
    assert capabilities.tilt is True
    assert capabilities.zoom is True
    assert capabilities.focus is True
    assert calls == [
        buttons["ptz_left"],
        buttons["ptz_stop"],
        buttons["ptz_zoom_in"],
        buttons["ptz_focus_near"],
        buttons["focus_far"],
    ]


@pytest.mark.parametrize("mode", ["ContinuousMove", "RelativeMove"])
async def test_home_assistant_onvif_does_not_infer_zoom_from_pan_tilt(
    hass: Any, mode: str
) -> None:
    """Pan and tilt modes do not describe the camera's zoom hardware."""
    config_entry = MockConfigEntry(domain="onvif", data={})
    config_entry.add_to_hass(hass)
    config_entry.runtime_data = SimpleNamespace(
        profiles=[
            SimpleNamespace(
                token="main",
                ptz=SimpleNamespace(
                    continuous=mode == "ContinuousMove",
                    relative=mode == "RelativeMove",
                    presets=["park"],
                ),
            )
        ]
    )
    camera = er.async_get(hass).async_get_or_create(
        "camera", "onvif", "device#main", config_entry=config_entry
    )
    calls: list[dict[str, Any]] = []

    async def async_move(call: Any) -> None:
        calls.append(dict(call.data))

    hass.services.async_register("onvif", "ptz", async_move)
    provider = HomeAssistantPtzProvider()

    capabilities = await provider.async_capabilities(hass, camera.entity_id)
    assert capabilities.pan is True
    assert capabilities.tilt is True
    assert capabilities.zoom is False
    assert capabilities.presets == ("park",)
    with pytest.raises(HomeAssistantError, match="does not support"):
        await provider.async_start(hass, camera.entity_id, "zoom_in", Context())
    assert not calls
    await provider.async_start(hass, camera.entity_id, "right", Context())
    await provider.async_stop(hass, camera.entity_id, Context())

    assert calls[0] == {
        "entity_id": camera.entity_id,
        "pan": "RIGHT",
        "move_mode": mode,
        "continuous_duration": 0,
    }
    assert calls[1:] == (
        [{"entity_id": camera.entity_id, "move_mode": "Stop"}]
        if mode == "ContinuousMove"
        else []
    )
    await provider.async_recall_preset(hass, camera.entity_id, "park", Context())
    with pytest.raises(HomeAssistantError):
        await provider.async_recall_preset(hass, camera.entity_id, "unknown", Context())
    assert calls[-1] == {
        "entity_id": camera.entity_id,
        "move_mode": "GotoPreset",
        "preset": "park",
    }


async def test_reolink_clear_and_fluent_recall_the_same_device_preset(
    hass: Any,
) -> None:
    """Use the loaded select options and validate them again at recall time."""
    config_entry = MockConfigEntry(domain="reolink", data={})
    config_entry.add_to_hass(hass)
    registry = er.async_get(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=config_entry.entry_id, identifiers={("reolink", "baby")}
    )
    other = dr.async_get(hass).async_get_or_create(
        config_entry_id=config_entry.entry_id, identifiers={("reolink", "porch")}
    )

    def entity(
        domain: str, key: str, device_id: str, translation_key: str | None = None
    ):
        return registry.async_get_or_create(
            domain,
            "reolink",
            key,
            config_entry=config_entry,
            device_id=device_id,
            translation_key=translation_key,
        )

    clear = entity("camera", "baby_clear", device.id)
    fluent = entity("camera", "baby_fluent", device.id)
    for key in ("ptz_left", "ptz_right", "ptz_stop"):
        entity("button", key, device.id, key)
    select = entity("select", "baby_preset", device.id, "ptz_preset")
    other_select = entity("select", "porch_preset", other.id, "ptz_preset")
    hass.states.async_set(select.entity_id, "unknown", {"options": ["Cot", "Door"]})
    hass.states.async_set(other_select.entity_id, "unknown", {"options": ["Porch"]})
    calls: list[Any] = []

    async def async_select(call: Any) -> None:
        calls.append(call)

    hass.services.async_register("select", "select_option", async_select)
    provider = HomeAssistantPtzProvider()
    for camera in (clear, fluent):
        assert (await provider.async_capabilities(hass, camera.entity_id)).presets == (
            "Cot",
            "Door",
        )

    context = Context(user_id="preset-test-user")
    await provider.async_recall_preset(hass, fluent.entity_id, "Cot", context)
    assert len(calls) == 1
    assert calls[0].data == {"entity_id": select.entity_id, "option": "Cot"}
    assert calls[0].context is context

    hass.states.async_set(select.entity_id, "unknown", {"options": ["Door"]})
    for stale_preset in ("Cot", "Porch"):
        with pytest.raises(HomeAssistantError, match="does not expose"):
            await provider.async_recall_preset(
                hass, clear.entity_id, stale_preset, context
            )
    hass.states.async_set(select.entity_id, "unavailable", {"options": ["Door"]})
    assert (await provider.async_capabilities(hass, clear.entity_id)).presets == ()
    assert len(calls) == 1


async def test_frigate_ptz_movement_requires_runtime_capability(
    hass: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A registered Frigate service cannot make every Frigate camera PTZ-capable."""
    config_entry = MockConfigEntry(domain="frigate", data={})
    config_entry.add_to_hass(hass)
    camera = er.async_get(hass).async_get_or_create(
        "camera",
        "frigate",
        "front",
        config_entry=config_entry,
        suggested_object_id="front",
    )
    hass.states.async_set(camera.entity_id, "streaming", {"camera_name": "front"})
    calls: list[Any] = []

    async def async_move(call: Any) -> None:
        calls.append(call)

    async def async_no_capabilities(hass_arg: Any, entity_id: str) -> PtzCapabilities:
        del hass_arg, entity_id
        return PtzCapabilities()

    hass.services.async_register("frigate", "ptz", async_move)
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.home_assistant.ptz."
        "async_ptz_capabilities",
        async_no_capabilities,
    )
    provider = HomeAssistantPtzProvider()

    with pytest.raises(HomeAssistantError, match="does not support"):
        await provider.async_start(hass, camera.entity_id, "left", Context())

    assert calls == []


async def test_frigate_preset_recall_is_one_finite_service_call(hass: Any) -> None:
    """Preset recall does not depend on a second capability request."""
    calls: list[Any] = []

    async def async_ptz(call: Any) -> None:
        calls.append(call)

    hass.services.async_register("frigate", "ptz", async_ptz)
    provider = FrigatePtzProvider()

    await provider.async_recall_preset(hass, "camera.front", "Driveway", Context())

    assert len(calls) == 1
    assert calls[0].data == {
        "action": "preset",
        "argument": "Driveway",
        "entity_id": "camera.front",
    }


@pytest.mark.parametrize(
    ("direction", "action", "argument"),
    [
        ("zoom_out", "zoom", "out"),
        ("focus_in", "focus", "in"),
        ("focus_out", "focus", "out"),
    ],
)
async def test_frigate_lens_motion_uses_service_without_second_discovery(
    hass: Any,
    monkeypatch: pytest.MonkeyPatch,
    direction: str,
    action: str,
    argument: str,
) -> None:
    """Optical lens movement relies on already-discovered capabilities."""
    calls: list[Any] = []

    async def async_ptz(call: Any) -> None:
        calls.append(call)

    hass.services.async_register("frigate", "ptz", async_ptz)
    provider = FrigatePtzProvider()
    provider._capabilities["camera.front"] = PtzCapabilities(  # noqa: SLF001
        pan=True,
        tilt=True,
        zoom=True,
        focus=True,
    )

    async def unexpected_capabilities(hass_arg: Any, entity_id: str) -> PtzCapabilities:
        del hass_arg, entity_id
        raise AssertionError("motion activation must not rediscover capability")

    monkeypatch.setattr(provider, "async_capabilities", unexpected_capabilities)

    await provider.async_start(hass, "camera.front", direction, Context())
    await provider.async_stop(hass, "camera.front", Context())

    assert [call.data["action"] for call in calls] == [action, "stop"]
    assert calls[0].data["argument"] == argument


def registry(provider: FakePtzProvider) -> ProviderRegistry:
    """Build a registry containing only the provider-neutral PTZ contract."""
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="home_assistant",
            entity_platforms=frozenset(),
            ptz=provider,  # type: ignore[arg-type]
        )
    )
    return providers
