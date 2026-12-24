"""Administrator-only API for the isolated integration settings panel."""

from dataclasses import asdict
from typing import Any

import voluptuous as vol
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import websocket_command
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from ..const import DOMAIN, MAX_HLS_PREWARM_CAMERAS
from ..features.administration import (
    configured_entry,
    save_diagnostic_logging,
    save_preloaded_cameras,
    save_webrtc_lan_host,
    settings,
)
from . import record_api_success, runtime_from_hass


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/administration",
        vol.Required("entry_id"): cv.string,
        vol.Optional("preloaded_cameras"): vol.All(
            [cv.entity_id], vol.Length(max=MAX_HLS_PREWARM_CAMERAS)
        ),
        vol.Optional("diagnostic_logging"): cv.boolean,
        vol.Optional("webrtc_lan_host"): vol.All(str, vol.Length(max=32)),
        vol.Optional("include_diagnostics", default=False): cv.boolean,
    }
)
def ws_administration(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Read or update administration settings, never media or card configuration."""
    if connection.user is None or not connection.user.is_admin:
        connection.send_error(
            msg["id"], "unauthorized", "Administrator access required"
        )
        return
    try:
        entry = configured_entry(hass, msg["entry_id"])
        runtime = runtime_from_hass(hass)
        if runtime.entry_id != entry.entry_id:
            raise HomeAssistantError("Integration entry is unavailable")
        # One setting per write prevents partially committed mixed updates.
        updates = {
            "preloaded_cameras",
            "diagnostic_logging",
            "webrtc_lan_host",
        } & msg.keys()
        if len(updates) > 1:
            raise HomeAssistantError("Save one settings section at a time")
        if "preloaded_cameras" in msg:
            save_preloaded_cameras(hass, entry, msg["preloaded_cameras"])
        if "diagnostic_logging" in msg:
            save_diagnostic_logging(hass, entry, msg["diagnostic_logging"])
        if "webrtc_lan_host" in msg:
            save_webrtc_lan_host(hass, entry, msg["webrtc_lan_host"])
        result = settings(entry)
        result["preload_status"] = [
            asdict(status) for status in runtime.hls_prewarm.diagnostics()
        ]
        if msg["include_diagnostics"]:
            result["backend_log"] = runtime.backend_log.snapshot()
    except ValueError:
        connection.send_error(
            msg["id"], "invalid_webrtc_lan_host", "Invalid WebRTC LAN host"
        )
        return
    except HomeAssistantError:
        connection.send_error(
            msg["id"], "administration_failed", "Unable to access integration settings"
        )
        return
    if updates:
        record_api_success(hass, msg)
    connection.send_result(msg["id"], result)


def async_register(hass: HomeAssistant) -> None:
    """Register the panel API independently of the card's bootstrap."""
    async_register_command(hass, ws_administration)
