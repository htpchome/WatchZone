"""Persist administrator-selected archive folders for each camera."""

from pathlib import Path
from typing import Literal, TypedDict, cast

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..const import DOMAIN
from ..extensions import ProviderExtension, ProviderRegistry
from ..providers.local_media import confined_path, local_media_path
from ..providers.media import RecordingQuality

_OPTION = "archive_folders"


ArchiveMode = Literal["automatic", "manual"]


class ArchiveSettings(TypedDict):
    mode: ArchiveMode
    folders: dict[RecordingQuality, str]


def archive_assignments(entry: ConfigEntry) -> dict[str, ArchiveSettings]:
    """Read settings, including assignments saved before mode was explicit."""
    return {
        entity_id: cast(ArchiveSettings, settings)
        if "mode" in settings
        else ArchiveSettings(mode="manual", folders=settings)
        for entity_id, settings in entry.options.get(_OPTION, {}).items()
    }


def _is_folder(root: Path, candidate: Path) -> bool:
    path = confined_path(root, candidate)
    return path is not None and path.is_dir()


def archive_folders(hass: HomeAssistant, entity_id: str) -> dict[RecordingQuality, str]:
    """Read the optional assignment from the loaded CameraOptics entry."""
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    settings = archive_assignments(entries[0]).get(entity_id) if entries else None
    return settings["folders"] if settings and settings["mode"] == "manual" else {}


def assigned_archive_extension(
    hass: HomeAssistant, registry: ProviderRegistry, entity_id: str
) -> ProviderExtension | None:
    """Resolve the folder adapter only for a usable camera with an assignment."""
    entry = er.async_get(hass).async_get(entity_id)
    if entry:
        if entry.disabled or entry.domain != "camera":
            return None
    elif not entity_id.startswith("camera.") or hass.states.get(entity_id) is None:
        return None
    if not archive_folders(hass, entity_id):
        return None
    return registry.archive_folder_extension(entry.platform if entry else "")


async def async_save_archive_folders(
    hass: HomeAssistant,
    entry: ConfigEntry,
    entity_id: str,
    folders: dict[RecordingQuality, str],
    native: dict[RecordingQuality, str],
    *,
    mode: ArchiveMode,
) -> None:
    """Validate both folders before replacing one camera's assignment."""
    if mode == "automatic":
        saved = archive_assignments(entry).get(entity_id)
        folders = saved["folders"] if saved else {}
    elif not folders:
        raise HomeAssistantError("Choose at least one media folder")
    if mode == "manual" and len(set(folders.values())) != len(folders):
        raise HomeAssistantError("Choose a different folder for each quality")
    for quality, selected in folders.items() if mode == "manual" else ():
        if selected == native.get(quality):
            continue
        paths = local_media_path(hass, selected)
        if paths is None:
            raise HomeAssistantError("Choose a folder from this camera or My media")

        if not await hass.async_add_executor_job(_is_folder, *paths):
            raise HomeAssistantError("The selected media folder is unavailable")
    # Read current options after validation so saves for different cameras merge.
    assignments = dict(archive_assignments(entry))
    if folders:
        assignments[entity_id] = ArchiveSettings(mode=mode, folders=folders)
    else:
        assignments.pop(entity_id, None)
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, _OPTION: assignments}
    )
