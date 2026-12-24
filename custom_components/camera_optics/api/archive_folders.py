"""Administrator settings for recorded-media folders."""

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
from ..providers.media import RecordingQuality

_FOLDER_ID = vol.All(str, vol.Length(min=1, max=1024))


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/archive_folders",
        vol.Required("entry_id"): cv.string,
        vol.Inclusive("entity_id", "selection"): cv.entity_id,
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
        native_by_camera: dict[str, dict[RecordingQuality, str]] = {}
        for camera in er.async_get(hass).entities.values():
            if camera.domain != "camera" or camera.disabled:
                continue
            provider = registry.archive_folders(camera.platform)
            if (
                provider
                and (native := provider.native_folders(hass, camera.entity_id))
                is not None
            ):
                native_by_camera[camera.entity_id] = native
        if "entity_id" in msg:
            entity_id = msg["entity_id"]
            if entity_id not in native_by_camera and (
                msg["folders"] or entity_id not in archive_assignments(entry)
            ):
                raise HomeAssistantError(
                    "Archive folders are unavailable for this camera"
                )
            await async_save_archive_folders(
                hass,
                entry,
                entity_id,
                msg["folders"],
                native_by_camera.get(entity_id, {}),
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
                "native": native_by_camera.get(entity_id),
                "folders": saved.get(entity_id, {}),
            }
            for entity_id in sorted(native_by_camera.keys() | saved.keys())
        ],
    )


def async_register(hass: HomeAssistant) -> None:
    """Register the independently loaded administration command."""
    async_register_command(hass, ws_archive_folders)
