"""PTZ through Home Assistant-owned entity and service surfaces."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..frigate_integration import async_ptz_capabilities
from ..ptz import PtzCapabilities, PtzDirection

_DIRECTION_KEYS: dict[PtzDirection, str] = {
    "down": "ptz_down",
    "left": "ptz_left",
    "right": "ptz_right",
    "up": "ptz_up",
    "zoom_in": "ptz_zoom_in",
    "zoom_out": "ptz_zoom_out",
}
_ZOOM_KEYS = frozenset({"ptz_zoom_in", "ptz_zoom_out"})
_FOCUS_KEYS = frozenset({"focus_far", "focus_near", "ptz_focus_far", "ptz_focus_near"})

type _SurfaceKind = Literal["buttons", "frigate_service", "onvif"]


@dataclass(frozen=True, slots=True)
class _Surface:
    kind: _SurfaceKind
    capabilities: PtzCapabilities
    controls: dict[str, str] | None = None
    onvif_mode: str | None = None


class HomeAssistantPtzProvider:
    """Discover and operate PTZ without contacting a camera provider API."""

    def __init__(self) -> None:
        self._frigate_capabilities: dict[str, PtzCapabilities] = {}

    async def async_capabilities(
        self, hass: HomeAssistant, entity_id: str
    ) -> PtzCapabilities:
        """Return capability data exposed by the current HA installation."""
        surface = self._surface(hass, entity_id)
        if surface.kind != "frigate_service":
            self._frigate_capabilities.pop(entity_id, None)
            return surface.capabilities
        capabilities = (
            await async_ptz_capabilities(hass, entity_id) or PtzCapabilities()
        )
        self._frigate_capabilities[entity_id] = capabilities
        return capabilities

    async def async_start(
        self,
        hass: HomeAssistant,
        entity_id: str,
        direction: PtzDirection,
        context: Context,
    ) -> None:
        """Start continuous movement or perform one HA-native step."""
        surface = self._surface(hass, entity_id)
        capabilities = (
            self._frigate_capabilities.get(entity_id, PtzCapabilities())
            if surface.kind == "frigate_service"
            else surface.capabilities
        )
        self._require_direction(capabilities, direction)
        if surface.kind == "buttons":
            control = (surface.controls or {}).get(_DIRECTION_KEYS[direction])
            if not control:
                raise HomeAssistantError("Camera does not support that PTZ direction")
            await hass.services.async_call(
                "button",
                "press",
                blocking=True,
                context=context,
                target={"entity_id": control},
            )
            return
        if surface.kind == "onvif":
            axis = (
                "zoom"
                if direction in {"zoom_in", "zoom_out"}
                else "pan"
                if direction in {"left", "right"}
                else "tilt"
            )
            await hass.services.async_call(
                "onvif",
                "ptz",
                {
                    axis: direction.upper(),
                    "continuous_duration": 0,
                    "move_mode": surface.onvif_mode,
                },
                blocking=True,
                context=context,
                target={"entity_id": entity_id},
            )
            return
        await hass.services.async_call(
            "frigate",
            "ptz",
            {
                "action": "zoom" if direction.startswith("zoom_") else "move",
                "argument": direction.removeprefix("zoom_"),
            },
            blocking=True,
            context=context,
            target={"entity_id": entity_id},
        )

    async def async_stop(
        self, hass: HomeAssistant, entity_id: str, context: Context
    ) -> None:
        """Stop the selected HA PTZ surface; step controls need no stop."""
        surface = self._surface(hass, entity_id)
        if surface.kind == "buttons":
            control = (surface.controls or {}).get("ptz_stop")
            if control:
                await hass.services.async_call(
                    "button",
                    "press",
                    blocking=True,
                    context=context,
                    target={"entity_id": control},
                )
            return
        if surface.kind == "onvif":
            if surface.onvif_mode != "ContinuousMove":
                return
            await hass.services.async_call(
                "onvif",
                "ptz",
                {"move_mode": "Stop"},
                blocking=True,
                context=context,
                target={"entity_id": entity_id},
            )
            return
        await hass.services.async_call(
            "frigate",
            "ptz",
            {"action": "stop"},
            blocking=True,
            context=context,
            target={"entity_id": entity_id},
        )

    async def async_recall_preset(
        self,
        hass: HomeAssistant,
        entity_id: str,
        preset: str,
        context: Context,
    ) -> None:
        """Recall presets only on the HA Frigate compatibility surface."""
        surface = self._surface(hass, entity_id)
        if surface.kind != "frigate_service":
            raise HomeAssistantError("PTZ presets are unavailable for this provider")
        if not hass.services.has_service("frigate", "ptz"):
            raise HomeAssistantError("Frigate PTZ service is unavailable")
        await hass.services.async_call(
            "frigate",
            "ptz",
            {"action": "preset", "argument": preset},
            blocking=True,
            context=context,
            target={"entity_id": entity_id},
        )

    def _surface(self, hass: HomeAssistant, entity_id: str) -> _Surface:
        registry = er.async_get(hass)
        camera = registry.async_get(entity_id)
        if camera is None or camera.domain != "camera":
            raise HomeAssistantError("Camera is not registered in Home Assistant")

        if button_surface := self._button_surface(registry, camera):
            return button_surface
        if camera.platform == "onvif":
            return self._onvif_surface(hass, camera)
        if camera.platform == "frigate":
            return self._frigate_surface(hass, camera, entity_id)
        return _Surface("buttons", PtzCapabilities(), {})

    @staticmethod
    def _button_surface(
        registry: er.EntityRegistry, camera: er.RegistryEntry
    ) -> _Surface | None:
        if not camera.device_id:
            return None
        controls: dict[str, str] = {}
        for entry in er.async_entries_for_device(registry, camera.device_id):
            if entry.domain != "button" or entry.disabled_by is not None:
                continue
            key = entry.translation_key
            if isinstance(key, str) and (
                key in _DIRECTION_KEYS.values()
                or key in _ZOOM_KEYS
                or key in _FOCUS_KEYS
                or key == "ptz_stop"
            ):
                controls[key] = entry.entity_id
        pan = "ptz_left" in controls and "ptz_right" in controls
        tilt = "ptz_up" in controls and "ptz_down" in controls
        if not pan and not tilt:
            return None
        return _Surface(
            "buttons",
            PtzCapabilities(
                pan=pan,
                tilt=tilt,
                zoom=_ZOOM_KEYS.issubset(controls),
                focus=bool(_FOCUS_KEYS & controls.keys()),
            ),
            controls,
        )

    @staticmethod
    def _onvif_surface(hass: HomeAssistant, camera: er.RegistryEntry) -> _Surface:
        if not camera.config_entry_id or not hass.services.has_service("onvif", "ptz"):
            return _Surface("onvif", PtzCapabilities())
        entry = hass.config_entries.async_get_entry(camera.config_entry_id)
        profiles = getattr(getattr(entry, "runtime_data", None), "profiles", ())
        profile_token = camera.unique_id.rsplit("#", 1)[-1]
        profile = next(
            (
                item
                for item in profiles
                if str(getattr(item, "token", "")) == profile_token
            ),
            None,
        )
        ptz = getattr(profile, "ptz", None)
        if ptz is None:
            return _Surface("onvif", PtzCapabilities())
        continuous = getattr(ptz, "continuous", False) is True
        relative = getattr(ptz, "relative", False) is True
        if not continuous and not relative:
            return _Surface("onvif", PtzCapabilities())
        # HA exposes a zoom command for these modes without reporting lens hardware.
        return _Surface(
            "onvif",
            PtzCapabilities(pan=True, tilt=True, zoom=True),
            onvif_mode="ContinuousMove" if continuous else "RelativeMove",
        )

    @staticmethod
    def _frigate_surface(
        hass: HomeAssistant, camera: er.RegistryEntry, entity_id: str
    ) -> _Surface:
        if (
            not hass.services.has_service("frigate", "ptz")
            or not camera.config_entry_id
        ):
            return _Surface("frigate_service", PtzCapabilities())
        state = hass.states.get(entity_id)
        camera_name = state.attributes.get("camera_name") if state else None
        if not isinstance(camera_name, str) or not camera_name.strip():
            return _Surface("frigate_service", PtzCapabilities())
        return _Surface("frigate_service", PtzCapabilities())

    @staticmethod
    def _require_direction(
        capabilities: PtzCapabilities, direction: PtzDirection
    ) -> None:
        supported = (
            capabilities.zoom
            if direction in {"zoom_in", "zoom_out"}
            else capabilities.pan
            if direction in {"left", "right"}
            else capabilities.tilt
        )
        if not supported:
            raise HomeAssistantError("Camera does not support that PTZ direction")


ptz = HomeAssistantPtzProvider()
