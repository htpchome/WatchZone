"""Persist administrator-selected archive folders for each camera."""

from pathlib import Path
from typing import cast

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ..const import DOMAIN
from ..providers.local_media import confined_path, local_media_path
from ..providers.media import RecordingQuality

_OPTION = "archive_folders"


def archive_assignments(entry: ConfigEntry) -> dict[str, dict[RecordingQuality, str]]:
    """Read the single saved owner of camera folder assignments."""
    return cast(dict[str, dict[RecordingQuality, str]], entry.options.get(_OPTION, {}))


def _is_folder(root: Path, candidate: Path) -> bool:
    path = confined_path(root, candidate)
    return path is not None and path.is_dir()


def archive_folders(hass: HomeAssistant, entity_id: str) -> dict[RecordingQuality, str]:
    """Read the optional assignment from the loaded CameraOptics entry."""
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    return archive_assignments(entries[0]).get(entity_id, {}) if entries else {}


async def async_save_archive_folders(
    hass: HomeAssistant,
    entry: ConfigEntry,
    entity_id: str,
    folders: dict[RecordingQuality, str],
    native: dict[RecordingQuality, str],
) -> None:
    """Validate both folders before replacing one camera's assignment."""
    if len(set(folders.values())) != len(folders):
        raise HomeAssistantError("Choose a different folder for each quality")
    for quality, selected in folders.items():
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
        assignments[entity_id] = folders
    else:
        assignments.pop(entity_id, None)
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, _OPTION: assignments}
    )
