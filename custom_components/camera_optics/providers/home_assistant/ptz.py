"""PTZ through Home Assistant-owned entity and service surfaces."""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Literal

from homeassistant.components.select.const import ATTR_OPTIONS
from homeassistant.const import ATTR_OPTION, SERVICE_SELECT_OPTION, STATE_UNAVAILABLE
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..frigate_integration import async_ptz_capabilities, async_start_ptz_motion
from ..ptz import PtzCapabilities, PtzDirection

_DIRECTION_KEYS: dict[PtzDirection, str] = {
    "down": "ptz_down",
    "left": "ptz_left",
    "right": "ptz_right",
    "up": "ptz_up",
    "zoom_in": "ptz_zoom_in",
    "zoom_out": "ptz_zoom_out",
    "focus_in": "ptz_focus_near",
    "focus_out": "ptz_focus_far",
}
_ZOOM_KEYS = frozenset({"ptz_zoom_in", "ptz_zoom_out"})
_FOCUS_KEYS = frozenset({"ptz_focus_far", "ptz_focus_near"})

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

    def can_acknowledge_direction_early(
        self, hass: HomeAssistant, entity_id: str
    ) -> bool:
        """Native directional buttons with a Stop button can release while starting."""
        registry = er.async_get(hass)
        camera = registry.async_get(entity_id)
        if camera is None or camera.domain != "camera" or camera.platform == "frigate":
            return False
        surface = self._surface(hass, entity_id)
        return bool(
            surface.kind == "buttons"
            and surface.controls
            and "ptz_stop" in surface.controls
        )

    def can_stop_during_direction_start(
        self, hass: HomeAssistant, entity_id: str, direction: PtzDirection
    ) -> bool:
        """Allow overlapping HA service requests only for Reolink pan/tilt."""
        if direction not in ("down", "left", "right", "up"):
            return False
        registry = er.async_get(hass)
        camera = registry.async_get(entity_id)
        if camera is None or camera.platform != "reolink":
            return False
        surface = self._button_surface(registry, camera)
        controls = surface.controls if surface and surface.controls else {}
        for key in (_DIRECTION_KEYS[direction], "ptz_stop"):
            control_id = controls.get(key)
            entry = registry.async_get(control_id) if control_id else None
            if entry is None or entry.platform != "reolink":
                return False
        return True

    async def async_capabilities(
        self, hass: HomeAssistant, entity_id: str
    ) -> PtzCapabilities:
        """Return capability data exposed by the current HA installation."""
        surface = self._surface(hass, entity_id)
        if surface.kind != "frigate_service":
            self._frigate_capabilities.pop(entity_id, None)
            if surface.kind == "buttons" and (
                preset_select := self._reolink_preset_select(hass, entity_id)
            ):
                return replace(surface.capabilities, presets=preset_select[1])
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
        if not capabilities.supports(direction):
            raise HomeAssistantError("Camera does not support that PTZ direction")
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
        await async_start_ptz_motion(hass, entity_id, direction, context)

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
        """Recall one saved position through the camera's native HA surface."""
        surface = self._surface(hass, entity_id)
        if surface.kind == "buttons" and (
            preset_select := self._reolink_preset_select(hass, entity_id)
        ):
            select_entity_id, options = preset_select
            if preset not in options:
                raise HomeAssistantError("This camera does not expose that PTZ preset")
            await hass.services.async_call(
                "select",
                SERVICE_SELECT_OPTION,
                {ATTR_OPTION: preset},
                blocking=True,
                context=context,
                target={"entity_id": select_entity_id},
            )
            return
        if surface.kind == "onvif":
            if preset not in surface.capabilities.presets:
                raise HomeAssistantError("This camera does not expose that PTZ preset")
            await hass.services.async_call(
                "onvif",
                "ptz",
                {"move_mode": "GotoPreset", "preset": preset},
                blocking=True,
                context=context,
                target={"entity_id": entity_id},
            )
            return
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

    @staticmethod
    def _reolink_preset_select(
        hass: HomeAssistant, entity_id: str
    ) -> tuple[str, tuple[str, ...]] | None:
        """Read saved positions from the enabled, same-device Reolink select."""
        registry = er.async_get(hass)
        camera = registry.async_get(entity_id)
        if (
            camera is None
            or camera.platform != "reolink"
            or camera.device_id is None
            or camera.config_entry_id is None
            or not hass.services.has_service("select", SERVICE_SELECT_OPTION)
        ):
            return None
        selects = [
            entry.entity_id
            for entry in er.async_entries_for_device(registry, camera.device_id)
            if entry.domain == "select"
            and entry.platform == "reolink"
            and entry.config_entry_id == camera.config_entry_id
            and entry.translation_key == "ptz_preset"
            and entry.disabled_by is None
        ]
        if len(selects) != 1:
            return None
        select = hass.states.get(selects[0])
        if select is None or select.state == STATE_UNAVAILABLE:
            return None
        options = select.attributes.get(ATTR_OPTIONS)
        if not isinstance(options, (list, tuple)):
            return None
        return selects[0], tuple(
            option for option in options if isinstance(option, str) and option.strip()
        )

    def _surface(self, hass: HomeAssistant, entity_id: str) -> _Surface:
        registry = er.async_get(hass)
        camera = registry.async_get(entity_id)
        if camera is None or camera.domain != "camera":
            raise HomeAssistantError("Camera is not registered in Home Assistant")

        if camera.platform == "onvif":
            onvif = self._onvif_surface(hass, camera)
            if onvif.capabilities.directional or onvif.capabilities.presets:
                return onvif
        if button_surface := self._button_surface(registry, camera):
            return button_surface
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
            if not isinstance(key, str):
                continue
            if key in _DIRECTION_KEYS.values() or key == "ptz_stop":
                controls[key] = entry.entity_id
            elif key in {"focus_far", "focus_near"}:
                controls.setdefault(f"ptz_{key}", entry.entity_id)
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
                focus=_FOCUS_KEYS.issubset(controls),
            ),
            controls,
        )

    @staticmethod
    def _onvif_surface(hass: HomeAssistant, camera: er.RegistryEntry) -> _Surface:
        if (
            camera.disabled_by is not None
            or not camera.config_entry_id
            or not hass.services.has_service("onvif", "ptz")
        ):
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
        supported = continuous or relative
        presets = getattr(ptz, "presets", ())
        # HA exposes a zoom command for these modes without reporting lens hardware.
        return _Surface(
            "onvif",
            PtzCapabilities(
                pan=supported,
                tilt=supported,
                zoom=supported,
                presets=tuple(
                    preset for preset in presets if isinstance(preset, str) and preset
                )
                if isinstance(presets, (list, tuple))
                else (),
            ),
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


ptz = HomeAssistantPtzProvider()
