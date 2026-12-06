"""Integration administration policy; existing config entries remain authoritative."""

from types import MappingProxyType
from typing import Any

from homeassistant.config_entries import ConfigEntry, ConfigSubentry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ...const import (
    CAMERA_PRELOAD_TITLE,
    CONF_DIAGNOSTIC_LOGGING,
    CONF_HLS_PREWARM_CAMERAS,
    DOMAIN,
    MAX_HLS_PREWARM_CAMERAS,
    SUBENTRY_TYPE_CAMERA_PRELOAD,
    SUBENTRY_UNIQUE_ID_CAMERA_PRELOAD,
    VERSION,
)


def configured_entry(hass: HomeAssistant, entry_id: str) -> ConfigEntry:
    """Resolve stable identity without trusting user-renamable titles."""
    entry = hass.config_entries.async_get_entry(entry_id)
    if entry is None or entry.domain != DOMAIN:
        raise HomeAssistantError("Integration entry is unavailable")
    return entry


def settings(entry: ConfigEntry) -> dict[str, Any]:
    """Read the same persisted owners consumed by the running integration."""
    children = entry.get_subentries_of_type(SUBENTRY_TYPE_CAMERA_PRELOAD)
    selected = children[0].data.get(CONF_HLS_PREWARM_CAMERAS, []) if children else []
    return {
        "entry_id": entry.entry_id,
        "version": VERSION,
        "preloaded_cameras": list(selected),
        "camera_limit": MAX_HLS_PREWARM_CAMERAS,
        "diagnostic_logging": entry.options.get(CONF_DIAGNOSTIC_LOGGING) is True,
    }


def save_preloaded_cameras(
    hass: HomeAssistant, entry: ConfigEntry, entity_ids: list[str]
) -> None:
    """Update the singleton child, preserving its identity and renamed title."""
    if len(entity_ids) > MAX_HLS_PREWARM_CAMERAS or len(set(entity_ids)) != len(
        entity_ids
    ):
        raise HomeAssistantError("Invalid preloaded camera selection")
    if any(not entity_id.startswith("camera.") for entity_id in entity_ids):
        raise HomeAssistantError("Only camera entities can be preloaded")
    children = entry.get_subentries_of_type(SUBENTRY_TYPE_CAMERA_PRELOAD)
    if children:
        child = children[0]
        hass.config_entries.async_update_subentry(
            entry, child, data={**child.data, CONF_HLS_PREWARM_CAMERAS: entity_ids}
        )
    else:
        hass.config_entries.async_add_subentry(
            entry,
            ConfigSubentry(
                data=MappingProxyType({CONF_HLS_PREWARM_CAMERAS: entity_ids}),
                subentry_type=SUBENTRY_TYPE_CAMERA_PRELOAD,
                title=CAMERA_PRELOAD_TITLE,
                unique_id=SUBENTRY_UNIQUE_ID_CAMERA_PRELOAD,
            ),
        )


def save_diagnostic_logging(
    hass: HomeAssistant, entry: ConfigEntry, enabled: bool
) -> None:
    """Merge only the logging preference; the entry listener applies it live."""
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, CONF_DIAGNOSTIC_LOGGING: enabled}
    )
