"""WebSocket endpoints for dashboard navigation bars."""

from typing import Any, cast

import voluptuous as vol
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from ..const import DOMAIN
from ..features.administration import configured_entry
from ..features.dashboard_navbar import (
    MAX_NAVBAR_TITLE,
    Device,
    InvalidNavbar,
    Navbar,
    NavbarConflict,
    StaleNavbars,
    async_catalog,
    async_layouts,
    async_save,
)
from . import runtime_from_hass

_PATH = vol.All(str, vol.Length(min=1, max=200))
_TITLE = vol.All(str, vol.Strip, vol.Length(min=1, max=MAX_NAVBAR_TITLE))
_DEVICE = vol.In(("phone", "tablet"))
_NAVIGATION_PATH = vol.All(str, vol.Strip, vol.Length(min=1, max=512))
_LINK_ACTION = vol.Schema(
    {
        vol.Required("action"): vol.In(
            ("navigate", "url", "perform-action", "assist", "none")
        ),
        vol.Optional("navigation_path"): _NAVIGATION_PATH,
        vol.Optional("url_path"): vol.All(str, vol.Strip, vol.Length(min=1, max=2048)),
        vol.Optional("perform_action"): vol.All(str, vol.Length(min=1, max=255)),
        vol.Optional("data"): dict,
        vol.Optional("target"): dict,
        vol.Optional("pipeline_id"): vol.All(str, vol.Length(max=255)),
        vol.Optional("start_listening"): bool,
    }
)
_BAR = vol.Schema(
    {
        vol.Required("name"): _TITLE,
        vol.Required("devices"): vol.All([_DEVICE], vol.Unique(), vol.Length(min=1)),
        vol.Required("all_dashboards"): bool,
        vol.Required("assignments"): vol.All(
            [
                {
                    vol.Required("dashboard"): _PATH,
                    vol.Required("view"): vol.Any(
                        None, vol.All(str, vol.Length(min=1, max=205))
                    ),
                }
            ],
            vol.Length(max=200),
        ),
        vol.Required("position"): vol.In(("top", "bottom")),
        vol.Optional("keep_top"): bool,
        vol.Required("automatic"): bool,
        vol.Required("links"): vol.All(
            [
                {
                    vol.Required("title"): _TITLE,
                    vol.Optional("path"): _NAVIGATION_PATH,
                    vol.Optional("tap_action"): _LINK_ACTION,
                    vol.Optional("hold_action"): _LINK_ACTION,
                    vol.Optional("double_tap_action"): _LINK_ACTION,
                    vol.Required("icon"): vol.All(
                        str, vol.Length(max=128), vol.Match(r"(?:[\w-]+:[\w-]+)?\Z")
                    ),
                    vol.Optional("show_title", default=False): bool,
                }
            ],
            vol.Length(max=40),
        ),
    }
)


def _entry(hass: HomeAssistant) -> ConfigEntry:
    return configured_entry(hass, runtime_from_hass(hass).entry_id)


@websocket_command({vol.Required("type"): f"{DOMAIN}/dashboard_navbar/catalog"})
@async_response
async def ws_catalog(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    if not connection.user.is_admin:
        connection.send_error(
            msg["id"], "unauthorized", "Administrator access required"
        )
        return
    connection.send_result(msg["id"], await async_catalog(hass, _entry(hass)))


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/dashboard_navbar/save",
        vol.Required("revision"): vol.All(int, vol.Range(min=0)),
        vol.Required("bar_id"): vol.All(str, vol.Length(max=32)),
        vol.Required("bar"): vol.Any(None, _BAR),
    }
)
@async_response
async def ws_save(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    if not connection.user.is_admin:
        connection.send_error(
            msg["id"], "unauthorized", "Administrator access required"
        )
        return
    try:
        result = await async_save(
            hass,
            _entry(hass),
            msg["revision"],
            msg["bar_id"],
            cast(Navbar, {**msg["bar"], "id": msg["bar_id"]})
            if msg["bar"] is not None
            else None,
        )
    except StaleNavbars as err:
        connection.send_error(msg["id"], "stale_revision", str(err))
    except NavbarConflict as err:
        connection.send_error(msg["id"], "overlap", str(err))
    except InvalidNavbar as err:
        connection.send_error(msg["id"], "invalid_navbar", str(err))
    else:
        connection.send_result(msg["id"], result)


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/dashboard_navbar/layouts",
        vol.Required("dashboard"): _PATH,
        vol.Required("device"): _DEVICE,
    }
)
@async_response
async def ws_layouts(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    result = await async_layouts(
        hass,
        _entry(hass),
        connection.user,
        msg["dashboard"],
        cast(Device, msg["device"]),
    )
    connection.send_result(msg["id"], result)


def async_register(hass: HomeAssistant) -> None:
    for command in (ws_catalog, ws_save, ws_layouts):
        async_register_command(hass, command)
