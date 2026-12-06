"""Integration administration policy; existing config entries remain authoritative."""

from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ...const import (
    CONF_DIAGNOSTIC_LOGGING,
    CONF_HLS_PREWARM_CAMERAS,
    DOMAIN,
    MAX_HLS_PREWARM_CAMERAS,
    VERSION,
)


def configured_entry(hass: HomeAssistant, entry_id: str) -> ConfigEntry:
    """Resolve stable identity without trusting user-renamable titles."""
    entry = hass.config_entries.async_get_entry(entry_id)
    if entry is None or entry.domain != DOMAIN:
        raise HomeAssistantError("Integration entry is unavailable")
    return entry


def preloaded_camera_ids(entry: ConfigEntry) -> list[str]:
    """Read the single integration-owned camera preload policy."""
    return list(entry.options.get(CONF_HLS_PREWARM_CAMERAS, []))


def settings(entry: ConfigEntry) -> dict[str, Any]:
    """Read the same persisted owners consumed by the running integration."""
    return {
        "entry_id": entry.entry_id,
        "version": VERSION,
        "preloaded_cameras": preloaded_camera_ids(entry),
        "camera_limit": MAX_HLS_PREWARM_CAMERAS,
        "diagnostic_logging": entry.options.get(CONF_DIAGNOSTIC_LOGGING) is True,
    }


def save_preloaded_cameras(
    hass: HomeAssistant, entry: ConfigEntry, entity_ids: list[str]
) -> None:
    """Update the integration policy while preserving unrelated options."""
    if len(entity_ids) > MAX_HLS_PREWARM_CAMERAS or len(set(entity_ids)) != len(
        entity_ids
    ):
        raise HomeAssistantError("Invalid preloaded camera selection")
    if any(not entity_id.startswith("camera.") for entity_id in entity_ids):
        raise HomeAssistantError("Only camera entities can be preloaded")
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, CONF_HLS_PREWARM_CAMERAS: entity_ids}
    )


def save_diagnostic_logging(
    hass: HomeAssistant, entry: ConfigEntry, enabled: bool
) -> None:
    """Merge only the logging preference; the entry listener applies it live."""
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, CONF_DIAGNOSTIC_LOGGING: enabled}
    )
