"""Reolink camera suspension backed by Home Assistant's privacy switch."""

from __future__ import annotations

from homeassistant.components.switch.const import DOMAIN as SWITCH_DOMAIN
from homeassistant.const import (
    ATTR_ENTITY_ID,
    SERVICE_TURN_OFF,
    SERVICE_TURN_ON,
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
)
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from ..camera import CameraRuntimeState

PROVIDER = "reolink"
_PRIVACY_KEY = "privacy_mode"


def async_runtime_state_entity(hass: HomeAssistant, entity_id: str) -> str | None:
    """Find the privacy switch for the same Reolink device and config entry."""
    registry = er.async_get(hass)
    camera = registry.async_get(entity_id)
    if (
        camera is None
        or camera.domain != "camera"
        or camera.platform != PROVIDER
        or not camera.device_id
    ):
        return None
    device_id = camera.device_id
    device = dr.async_get(hass).async_get(device_id)
    if isinstance(parent_id := getattr(device, "parent_device_id", None), str):
        device_id = parent_id
    candidates = [
        entry
        for entry in er.async_entries_for_device(registry, device_id)
        if entry.domain == SWITCH_DOMAIN
        and entry.platform == PROVIDER
        and entry.config_entry_id == camera.config_entry_id
        and entry.translation_key == _PRIVACY_KEY
    ]
    if len(candidates) == 1:
        return candidates[0].entity_id
    matching_channel = [
        entry.entity_id
        for entry in candidates
        if entry.unique_id.endswith(f"_{_PRIVACY_KEY}")
        and camera.unique_id.startswith(
            f"{entry.unique_id.removesuffix(f'_{_PRIVACY_KEY}')}_"
        )
    ]
    return matching_channel[0] if len(matching_channel) == 1 else None


async def async_get_state(hass: HomeAssistant, entity_id: str) -> CameraRuntimeState:
    """Read the privacy switch even when the camera itself is unavailable."""
    switch_id = async_runtime_state_entity(hass, entity_id)
    privacy = hass.states.get(switch_id) if switch_id else None
    camera = hass.states.get(entity_id)
    suspended = privacy is not None and privacy.state == STATE_ON
    camera_available = camera is not None and camera.state not in {
        STATE_UNAVAILABLE,
        STATE_UNKNOWN,
    }
    return CameraRuntimeState(
        available=suspended or camera_available,
        provider=PROVIDER,
        supported=privacy is not None and privacy.state in {STATE_ON, STATE_OFF},
        suspended=suspended,
    )


async def async_set_suspended(
    hass: HomeAssistant,
    entity_id: str,
    suspended: bool,
    context: Context | None,
) -> None:
    """Apply privacy mode through Home Assistant's public switch service."""
    switch_id = async_runtime_state_entity(hass, entity_id)
    if switch_id is None:
        raise HomeAssistantError("Reolink privacy mode switch is unavailable")
    await hass.services.async_call(
        SWITCH_DOMAIN,
        SERVICE_TURN_ON if suspended else SERVICE_TURN_OFF,
        {ATTR_ENTITY_ID: switch_id},
        blocking=True,
        context=context,
    )
