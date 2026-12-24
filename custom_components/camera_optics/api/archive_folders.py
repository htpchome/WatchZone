"""Administrator settings for recorded-media folders."""

from dataclasses import asdict
from typing import Any

import voluptuous as vol
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import entity_registry as er

from ..const import DOMAIN
from ..extensions import get_provider_registry
from ..features.administration import configured_entry
from ..features.archive_folders import archive_assignments, async_save_archive_folders
from ..providers.media import ArchiveFolderCatalog

_FOLDER_ID = vol.All(str, vol.Length(min=1, max=1024))


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/archive_folders",
        vol.Required("entry_id"): cv.string,
        vol.Inclusive("entity_id", "selection"): cv.entity_id,
        vol.Inclusive("mode", "selection"): vol.In(("automatic", "manual")),
        vol.Inclusive("folders", "selection"): {
            vol.Optional("low"): _FOLDER_ID,
            vol.Optional("high"): _FOLDER_ID,
        },
    }
)
@async_response
async def ws_archive_folders(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Read the eligible cameras or replace one camera's saved folders."""
    if connection.user is None or not connection.user.is_admin:
        connection.send_error(
            msg["id"], "unauthorized", "Administrator access required"
        )
        return
    try:
        entry = configured_entry(hass, msg["entry_id"])
        registry = get_provider_registry(hass)
        catalogs: dict[str, ArchiveFolderCatalog] = {}
        entities = er.async_get(hass).entities
        camera_platforms = {
            state.entity_id: ""
            for state in hass.states.async_all("camera")
            if state.entity_id not in entities
        }
        camera_platforms.update(
            (camera.entity_id, camera.platform)
            for camera in entities.values()
            if camera.domain == "camera" and not camera.disabled
        )
        for entity_id, platform in camera_platforms.items():
            extension = registry.archive_folder_extension(platform)
            if extension and extension.archive_folders:
                catalog = extension.archive_folders.folder_catalog(hass, entity_id)
                if catalog is not None:
                    catalogs[entity_id] = catalog
        if "entity_id" in msg:
            entity_id = msg["entity_id"]
            catalog = catalogs.get(entity_id)
            if catalog is None and (
                msg["mode"] == "manual"
                or entity_id in camera_platforms
                or entity_id not in archive_assignments(entry)
            ):
                raise HomeAssistantError(
                    "Archive folders are unavailable for this camera"
                )
            await async_save_archive_folders(
                hass,
                entry,
                entity_id,
                msg["folders"],
                catalog.native if catalog else {},
                mode=msg["mode"],
            )
        saved = archive_assignments(entry)
    except HomeAssistantError as err:
        connection.send_error(msg["id"], "archive_folders_failed", str(err))
        return
    connection.send_result(
        msg["id"],
        [
            {
                "entity_id": entity_id,
                "catalog": asdict(catalogs[entity_id])
                if entity_id in catalogs
                else None,
                **saved.get(entity_id, {"mode": "automatic", "folders": {}}),
            }
            for entity_id in sorted(
                catalogs.keys() | (saved.keys() - camera_platforms.keys())
            )
        ],
    )


def async_register(hass: HomeAssistant) -> None:
    """Register the independently loaded administration command."""
    async_register_command(hass, ws_archive_folders)
