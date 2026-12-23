"""Authenticated provider-neutral activity subscriptions."""

from __future__ import annotations

from asyncio import Task
from dataclasses import asdict
from typing import Any

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.components.websocket_api.messages import event_message
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from ..const import DOMAIN
from ..features.activity_updates import ActivityUpdatesUnsupported
from ..providers.activity_updates import (
    ACTIVITY_SENSOR_DEFAULT_HOLD_SECONDS,
    ActivitySensorBindings,
    ActivitySensorHoldSeconds,
    ActivityUpdateNotification,
)
from ..providers.live import ProviderPreparationError
from . import runtime_from_hass, send_api_error
from .recorded_media import sign_activity_media_images

_SENSOR_IDS = vol.All(
    [vol.All(cv.entity_id, vol.Match(r"^binary_sensor\."))], vol.Length(max=64)
)
_SENSOR_HOLD_SECONDS = vol.In((5, 10, 20, 30))


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/activity/subscribe",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("kind"): vol.In(("events", "reviews")),
        vol.Optional("sensors"): vol.Any(
            True,
            vol.Schema(
                {
                    vol.Optional("alerts", default=list): _SENSOR_IDS,
                    vol.Optional("detections", default=list): _SENSOR_IDS,
                    vol.Optional(
                        "alert_hold_seconds",
                        default=ACTIVITY_SENSOR_DEFAULT_HOLD_SECONDS,
                    ): _SENSOR_HOLD_SECONDS,
                    vol.Optional(
                        "detection_hold_seconds",
                        default=ACTIVITY_SENSOR_DEFAULT_HOLD_SECONDS,
                    ): _SENSOR_HOLD_SECONDS,
                }
            ),
        ),
    }
)
@async_response
async def ws_activity_subscribe(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Subscribe to normalized activity for one authorized camera."""
    entity_id = msg["entity_id"]

    def can_read(target: str) -> bool:
        return connection.user is not None and connection.user.permissions.check_entity(
            target, POLICY_READ
        )

    if not can_read(entity_id):
        connection.send_error(
            msg["id"], "activity_forbidden", "Camera access is not permitted"
        )
        return

    @callback
    def send_now(notification: ActivityUpdateNotification) -> None:
        if not can_read(entity_id):
            return
        payload: dict[str, object] = {
            "cameraName": notification.camera_name,
            "topic": notification.topic,
        }
        if notification.classification is not None:
            payload["classification"] = notification.classification
        if notification.id is not None:
            payload["id"] = notification.id
        if notification.phase is not None:
            payload["phase"] = notification.phase
        if notification.sensor:
            payload["sensor"] = True
        if notification.sensor_active_ids is not None:
            payload["sensorActiveIds"] = notification.sensor_active_ids
        if notification.review is not None:
            payload["review"] = sign_activity_media_images(
                hass, asdict(notification.review), connection.refresh_token_id
            )
        connection.send_message(event_message(msg["id"], payload))

    pending: dict[str, ActivityUpdateNotification] = {}
    forward_task: Task[None] | None = None

    async def forward_reviews() -> None:
        nonlocal forward_task
        try:
            while pending:
                # The existing runtime subscription queues its state first on
                # this connection; the matching highlight/list update follows.
                await runtime.camera_runtime.async_refresh(entity_id)
                batch = tuple(pending.values())
                pending.clear()
                for notification in batch:
                    send_now(notification)
        finally:
            forward_task = None

    @callback
    def send(notification: ActivityUpdateNotification) -> None:
        nonlocal forward_task
        if not notification.runtime_changed:
            send_now(notification)
            return
        if not can_read(entity_id):
            return
        pending[notification.id or notification.camera_name] = notification
        if forward_task is None:
            forward_task = hass.async_create_task(forward_reviews(), eager_start=False)

    try:
        runtime = runtime_from_hass(hass)
        unsubscribe = None
        if (
            (sensors := msg.get("sensors")) is not None
            and msg["kind"] == "reviews"
            and entity_id.startswith("camera.")
        ):
            bindings: ActivitySensorBindings | None = None
            hold_seconds: ActivitySensorHoldSeconds | None = None
            if isinstance(sensors, dict):
                bindings = dict.fromkeys(sensors["detections"], "detection")
                bindings.update(dict.fromkeys(sensors["alerts"], "alert"))
                hold_seconds = {
                    "alert": sensors["alert_hold_seconds"],
                    "detection": sensors["detection_hold_seconds"],
                }
            unsubscribe = runtime.activity_updates.async_subscribe_sensors(
                entity_id, bindings, can_read, send, hold_seconds=hold_seconds
            )
        if unsubscribe is None:
            unsubscribe = await runtime.activity_updates.async_subscribe(
                entity_id, msg["kind"], send
            )
    except ActivityUpdatesUnsupported as err:
        connection.send_error(msg["id"], "activity_unsupported", str(err))
        return
    except (HomeAssistantError, ProviderPreparationError) as err:
        send_api_error(
            connection,
            msg["id"],
            "activity_subscribe_failed",
            "Unable to subscribe to activity updates",
            err,
            operation=f"Subscribe to activity updates [{msg['kind']}]",
            entity_id=entity_id,
        )
        return

    @callback
    def release() -> None:
        unsubscribe()
        pending.clear()
        if forward_task is not None:
            forward_task.cancel()

    connection.subscriptions[msg["id"]] = release
    connection.send_result(msg["id"])


def async_register(hass: HomeAssistant) -> None:
    """Register activity update WebSocket commands."""
    async_register_command(hass, ws_activity_subscribe)
