"""Authenticated WebSocket boundary for provider-resolved events."""

from __future__ import annotations

from dataclasses import asdict
from time import time
from typing import Any
from zoneinfo import ZoneInfoNotFoundError

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from ..const import DOMAIN
from ..providers.events import EventQuery
from . import record_api_success, runtime_from_hass, send_api_error
from .activity_dates import activity_day_bounds
from .recorded_media import sign_activity_media_images


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/events/get",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("event_id"): cv.string,
    }
)
@async_response
async def ws_events_get(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return one provider-owned event without scanning activity history."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "events_forbidden", "Camera access is not permitted"
        )
        return
    try:
        item = await runtime_from_hass(hass).events.async_get(
            entity_id, msg["event_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "event_get_failed",
            "Unable to load event",
            err,
            operation="Load event",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"],
        {
            "item": sign_activity_media_images(
                hass, asdict(item), connection.refresh_token_id
            )
            if item
            else None
        },
    )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/events/list",
        vol.Required("entity_id"): cv.entity_id,
        vol.Optional("after"): vol.Coerce(float),
        vol.Optional("before"): vol.Coerce(float),
        vol.Optional("limit", default=50): vol.All(
            vol.Coerce(int), vol.Range(min=1, max=500)
        ),
        vol.Optional("bypass_cache", default=False): cv.boolean,
        vol.Optional("selected_date"): cv.string,
        vol.Optional("timezone"): cv.string,
    }
)
@async_response
async def ws_events_list(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return an authoritative, newest-first event window."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "events_forbidden", "Camera access is not permitted"
        )
        return
    selected_date = msg.get("selected_date")
    timezone = msg.get("timezone")
    if selected_date is not None or timezone is not None:
        try:
            if not isinstance(selected_date, str) or not isinstance(timezone, str):
                raise ValueError
            after, day_end = activity_day_bounds(selected_date, timezone)
        except ValueError, ZoneInfoNotFoundError:
            connection.send_error(
                msg["id"], "events_invalid_query", "Invalid event date or timezone"
            )
            return
        before = min(msg.get("before", day_end), day_end)
    else:
        before = msg.get("before", time())
        after = msg.get("after", before - 5 * 24 * 60 * 60)
    try:
        items = await runtime_from_hass(hass).events.async_list(
            entity_id,
            EventQuery(after, before, msg["limit"], msg["bypass_cache"]),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "events_list_failed",
            "Unable to load events",
            err,
            operation="List events",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"],
        {
            "items": [
                sign_activity_media_images(
                    hass, asdict(item), connection.refresh_token_id
                )
                for item in items
            ]
        },
    )


@callback
def async_register(hass: HomeAssistant) -> None:
    async_register_command(hass, ws_events_get)
    async_register_command(hass, ws_events_list)
