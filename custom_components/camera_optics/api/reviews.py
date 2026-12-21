"""Authenticated WebSocket boundary for provider-resolved reviews."""

from __future__ import annotations

from dataclasses import asdict
from time import time
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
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
from ..providers.reviews import ReviewItem, ReviewQuery
from . import record_api_success, runtime_from_hass, send_api_error
from .activity_dates import activity_day_bounds
from .recorded_media import add_remote_playback_source, sign_activity_media_images


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/reviews/dates",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("timezone"): cv.string,
    }
)
@async_response
async def ws_reviews_dates(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return compact review availability for one camera."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "reviews_forbidden", "Camera access is not permitted"
        )
        return
    try:
        ZoneInfo(msg["timezone"])
    except ZoneInfoNotFoundError:
        connection.send_error(
            msg["id"], "reviews_invalid_query", "Invalid review timezone"
        )
        return
    try:
        dates = await runtime_from_hass(hass).reviews.async_list_dates(
            entity_id, msg["timezone"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "review_dates_failed",
            "Unable to load review dates",
            err,
            operation="List review dates",
            entity_id=entity_id,
        )
        return
    if dates is not None:
        record_api_success(hass, msg)
    connection.send_result(msg["id"], {"dates": dates or ()})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/reviews/get",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("review_id"): cv.string,
    }
)
@async_response
async def ws_reviews_get(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return one provider-owned review without scanning activity history."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "reviews_forbidden", "Camera access is not permitted"
        )
        return
    try:
        item = await runtime_from_hass(hass).reviews.async_get(
            entity_id, msg["review_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "review_get_failed",
            "Unable to load review",
            err,
            operation="Load review",
            entity_id=entity_id,
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"],
        {
            "item": (
                add_remote_playback_source(
                    sign_activity_media_images(
                        hass, asdict(item), connection.refresh_token_id
                    ),
                    entity_id,
                    item.media_start_time,
                    item.media_end_time,
                )
                if item
                else None
            )
        },
    )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/reviews/list",
        vol.Required("entity_id"): cv.entity_id,
        vol.Optional("after"): vol.Coerce(float),
        vol.Optional("before"): vol.Coerce(float),
        vol.Optional("limit", default=50): vol.All(
            vol.Coerce(int), vol.Range(min=1, max=500)
        ),
        vol.Optional("bypass_cache", default=False): cv.boolean,
        vol.Optional("summary_only", default=False): cv.boolean,
        vol.Optional("classification"): vol.In(("alert", "detection")),
        vol.Optional("selected_date"): cv.string,
        vol.Optional("timezone"): cv.string,
    }
)
@async_response
async def ws_reviews_list(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return an authoritative, newest-first review activity window."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "reviews_forbidden", "Camera access is not permitted"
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
                msg["id"],
                "reviews_invalid_query",
                "Invalid review date or timezone",
            )
            return
        before = min(msg.get("before", day_end), day_end)
    else:
        before = msg.get("before", time())
        after = msg.get("after", before - 5 * 24 * 60 * 60)
    try:
        items = await runtime_from_hass(hass).reviews.async_list(
            entity_id,
            ReviewQuery(
                after,
                before,
                msg["limit"],
                msg["bypass_cache"],
                not msg["summary_only"],
                msg.get("classification"),
            ),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "reviews_list_failed",
            "Unable to load reviews",
            err,
            operation="List reviews",
            entity_id=entity_id,
        )
        return
    if items is None:
        connection.send_result(msg["id"], {"items": []})
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"],
        {
            "items": [
                (
                    _review_summary(item)
                    if msg["summary_only"]
                    else add_remote_playback_source(
                        sign_activity_media_images(
                            hass, asdict(item), connection.refresh_token_id
                        ),
                        entity_id,
                        item.media_start_time,
                        item.media_end_time,
                    )
                )
                for item in items
            ]
        },
    )


def _review_summary(item: ReviewItem) -> dict[str, object]:
    """Serialize only calendar, filter, and live-state review metadata."""
    return {
        "classification": item.classification,
        "end_time": item.end_time,
        "id": item.id,
        "labels": item.labels,
        "related_event_ids": item.related_event_ids,
        "reviewed": item.reviewed,
        "start_time": item.start_time,
        "sub_labels": item.sub_labels,
        "zones": item.zones,
    }


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/reviews/set_reviewed",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("review_id"): cv.string,
        vol.Required("reviewed"): cv.boolean,
    }
)
@async_response
async def ws_reviews_set_reviewed(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Set the reviewed state of one provider-owned review."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_CONTROL
    ):
        connection.send_error(
            msg["id"], "reviews_forbidden", "Camera control is not permitted"
        )
        return
    try:
        await runtime_from_hass(hass).reviews.async_set_reviewed(
            entity_id, msg["review_id"], msg["reviewed"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "reviews_update_failed",
            "Unable to update review",
            err,
            operation="Update review",
            entity_id=entity_id,
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"reviewed": msg["reviewed"]})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/reviews/tracking_details",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("review_id"): cv.string,
    }
)
@async_response
async def ws_reviews_tracking_details(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return normalized tracking details for one camera review."""
    entity_id = msg["entity_id"]
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        connection.send_error(
            msg["id"], "reviews_forbidden", "Camera access is not permitted"
        )
        return
    try:
        details = await runtime_from_hass(hass).reviews.async_get_tracking_details(
            entity_id, msg["review_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "review_tracking_failed",
            "Unable to load review tracking details",
            err,
            operation="Load review tracking details",
            entity_id=entity_id,
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], asdict(details))


@callback
def async_register(hass: HomeAssistant) -> None:
    async_register_command(hass, ws_reviews_dates)
    async_register_command(hass, ws_reviews_get)
    async_register_command(hass, ws_reviews_list)
    async_register_command(hass, ws_reviews_set_reviewed)
    async_register_command(hass, ws_reviews_tracking_details)
