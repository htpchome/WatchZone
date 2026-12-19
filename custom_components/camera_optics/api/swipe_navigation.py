"""Authenticated dashboard swipe navigation commands."""

from typing import Any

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
from ..features.swipe_navigation import (
    InvalidSelection,
    async_catalog,
    async_routes,
    async_save_selection,
)
from . import runtime_from_hass

_DASHBOARD_PATH = vol.All(str, vol.Length(min=1, max=200))
_VIEW_ID = vol.All(str, vol.Length(min=1, max=205))


def _entry(hass: HomeAssistant) -> ConfigEntry:
    return configured_entry(hass, runtime_from_hass(hass).entry_id)


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/swipe_navigation/catalog",
    }
)
@async_response
async def ws_catalog(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return checkbox data to an administrator."""
    if not connection.user.is_admin:
        connection.send_error(
            msg["id"], "unauthorized", "Administrator access required"
        )
        return
    connection.send_result(msg["id"], await async_catalog(hass, _entry(hass)))


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/swipe_navigation/save",
        vol.Required("dashboard_path"): _DASHBOARD_PATH,
        vol.Required("enabled"): bool,
        vol.Required("view_ids"): [_VIEW_ID],
        vol.Optional("excluded_preview_view_ids", default=list): [_VIEW_ID],
        vol.Optional("mouse_swipe", default=False): bool,
        vol.Optional("transition", default="instant"): vol.In(
            ("instant", "fade", "slide")
        ),
    }
)
@async_response
async def ws_save(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Update one dashboard as an administrator."""
    if not connection.user.is_admin:
        connection.send_error(
            msg["id"], "unauthorized", "Administrator access required"
        )
        return
    try:
        await async_save_selection(
            hass,
            _entry(hass),
            msg["dashboard_path"],
            {
                "enabled": msg["enabled"],
                "view_ids": msg["view_ids"],
                "excluded_preview_view_ids": msg["excluded_preview_view_ids"],
                "mouse_swipe": msg["mouse_swipe"],
                "transition": msg["transition"],
            },
        )
    except InvalidSelection as err:
        connection.send_error(msg["id"], "invalid_selection", str(err))
        return
    connection.send_result(msg["id"])


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/swipe_navigation/routes",
        vol.Required("dashboard_path"): _DASHBOARD_PATH,
    }
)
@async_response
async def ws_routes(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return only the routes that participate for this user and dashboard."""
    routes = await async_routes(
        hass, _entry(hass), connection.user, msg["dashboard_path"]
    )
    connection.send_result(msg["id"], routes)


def async_register(hass: HomeAssistant) -> None:
    """Register the commands on the Home Assistant connection."""
    for command in (ws_catalog, ws_save, ws_routes):
        async_register_command(hass, command)
