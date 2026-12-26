"""Home Assistant WebSocket boundary for live signaling."""

from __future__ import annotations

import logging
from functools import partial
from typing import Any

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    websocket_command,
)
from homeassistant.components.websocket_api.messages import (
    event_message,
    result_message,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from mashumaro import MissingField
from webrtc_models import RTCIceCandidateInit

from ..const import DOMAIN
from ..providers.live import ProviderPreparationError
from . import ClientVisibleError, record_api_success, runtime_from_hass, send_api_error

_LOGGER = logging.getLogger(__name__)


def _parse_candidate(value: Any) -> RTCIceCandidateInit:
    """Validate and parse a browser ICE candidate."""
    try:
        return RTCIceCandidateInit.from_dict(value)
    except (MissingField, ValueError) as err:
        raise vol.Invalid("Invalid ICE candidate") from err


def _owner_id(connection: ActiveConnection) -> str:
    """Return the authenticated user's stable identifier."""
    if connection.user is None:
        raise ClientVisibleError("Authentication required")
    return f"{connection.user.id}:{id(connection)}"


def _require_camera_read(connection: ActiveConnection, entity_id: str) -> None:
    """Enforce Home Assistant entity read permissions."""
    if connection.user is None or not connection.user.permissions.check_entity(
        entity_id, POLICY_READ
    ):
        raise ClientVisibleError("Camera access is not permitted")


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/availability/subscribe",
        vol.Required("connection"): vol.In(("frigate_go2rtc",)),
        vol.Required("entity_id"): cv.entity_id,
    }
)
@async_response
async def ws_live_availability_subscribe(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Subscribe to a provider signal that can wake live recovery."""
    entity_id = msg["entity_id"]
    try:
        _require_camera_read(connection, entity_id)

        @callback
        def send(online: bool) -> None:
            connection.send_message(event_message(msg["id"], {"online": online}))

        unsubscribe = await runtime_from_hass(
            hass
        ).live_connection.async_subscribe_availability(
            msg["connection"], entity_id, send
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "live_availability_unavailable",
            "Unable to subscribe to live availability",
            err,
            operation="Subscribe to live availability",
        )
        return
    connection.subscriptions[msg["id"]] = unsubscribe
    record_api_success(hass, msg)
    connection.send_result(msg["id"])


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/source",
        vol.Required("connection"): vol.In(("home_assistant", "frigate_go2rtc")),
        vol.Required("entity_id"): cv.entity_id,
        vol.Optional("source_key"): str,
    }
)
@async_response
async def ws_live_source(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Resolve an authorized typed live-source descriptor."""
    entity_id = msg["entity_id"]
    try:
        _require_camera_read(connection, entity_id)
        source = await runtime_from_hass(hass).live_connection.async_resolve_source(
            msg["connection"], entity_id, msg.get("source_key")
        )
        descriptor = {
            "id": source.id,
            "type": source.type,
        }
        if source.frigate_instance_id is not None:
            descriptor["frigate_instance_id"] = source.frigate_instance_id
        if source.stream_name is not None:
            descriptor["stream_name"] = source.stream_name
        if source.source_key is not None:
            descriptor["source_key"] = source.source_key
    except (HomeAssistantError, ProviderPreparationError) as err:
        send_api_error(
            connection,
            msg["id"],
            "live_source_unavailable",
            "Unable to resolve live source",
            err,
            operation="Resolve live source",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], descriptor)


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/sources",
        vol.Required("connection"): vol.In(("home_assistant", "frigate_go2rtc")),
        vol.Required("entity_id"): cv.entity_id,
    }
)
@async_response
async def ws_live_sources(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """List authorized live-only sources for the card editor."""
    try:
        _require_camera_read(connection, msg["entity_id"])
        sources = await runtime_from_hass(hass).live_connection.async_list_sources(
            msg["connection"], msg["entity_id"]
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "live_sources_unavailable",
            "Unable to list live sources",
            err,
            operation="List live sources",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(
        msg["id"], [{"key": source.key, "label": source.label} for source in sources]
    )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/home_assistant/hls",
        vol.Required("entity_id"): cv.entity_id,
    }
)
@async_response
async def ws_home_assistant_hls(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Start the same authorized HLS worker used by prewarming."""
    try:
        _require_camera_read(connection, msg["entity_id"])
        url = await runtime_from_hass(hass).hls_prewarm.async_endpoint(msg["entity_id"])
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "home_assistant_hls_unavailable",
            "Unable to prepare Home Assistant live stream",
            err,
            operation="Prepare Home Assistant live stream",
        )
        return
    connection.send_result(msg["id"], {"url": url})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/frigate/hls",
        vol.Required("entity_id"): cv.entity_id,
        vol.Optional("source_key"): str,
    }
)
@async_response
async def ws_frigate_hls(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Create an authenticated HA HLS endpoint for a validated Frigate source."""
    entity_id = msg["entity_id"]
    try:
        _require_camera_read(connection, entity_id)
        url = await runtime_from_hass(hass).live_connection.async_prepare_hls(
            "frigate_go2rtc", entity_id, msg.get("source_key")
        )
    except (HomeAssistantError, ProviderPreparationError) as err:
        send_api_error(
            connection,
            msg["id"],
            "frigate_hls_unavailable",
            "Unable to prepare Frigate HLS source",
            err,
            operation="Prepare Frigate HLS source",
        )
        return
    except TimeoutError:
        connection.send_error(
            msg["id"], "frigate_hls_unavailable", "Frigate HLS source timed out"
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"url": url})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/camera/ready",
        vol.Required("entity_id"): cv.entity_id,
    }
)
@async_response
async def ws_live_camera_ready(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Wait for a restored entity to become a usable Home Assistant camera."""
    entity_id = msg["entity_id"]
    try:
        _require_camera_read(connection, entity_id)
        ready = await runtime_from_hass(hass).camera_runtime.async_wait_ready(entity_id)
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "camera_ready_failed",
            "Unable to check camera readiness",
            err,
            operation="Check camera readiness",
        )
        return
    record_api_success(hass, msg)
    connection.send_result(msg["id"], {"ready": ready})


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/webrtc/offer",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("offer"): str,
        vol.Optional("provider", default="home_assistant"): vol.In(
            ("home_assistant", "frigate_go2rtc")
        ),
        vol.Optional("source_key"): str,
    }
)
@async_response
async def ws_live_offer(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Create a provider-resolved WebRTC signaling subscription."""
    entity_id = msg["entity_id"]
    try:
        _require_camera_read(connection, entity_id)
        runtime = runtime_from_hass(hass)

        @callback
        def send_event(event: dict[str, object]) -> None:
            connection.send_message(event_message(msg["id"], event))

        created = await runtime.live_signaling.async_create(
            _owner_id(connection),
            entity_id,
            send_event,
            connection_provider_id=msg["provider"],
            source_key=msg.get("source_key"),
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "webrtc_offer_failed",
            "Unable to create WebRTC offer",
            err,
            operation="Create WebRTC offer",
        )
        return

    connection.subscriptions[msg["id"]] = partial(
        runtime.live_signaling.close, created.session_id
    )
    connection.send_message(result_message(msg["id"]))
    send_event(
        {
            "type": "session",
            "session_id": created.session_id,
            "signaling_path": created.signaling_path,
            "signaling_fallback_reason": created.fallback_reason,
        }
    )

    try:
        await runtime.live_signaling.async_start(created.session_id, msg["offer"])
    except Exception as err:
        _LOGGER.debug(
            "Live WebRTC signaling failed for %s (%s)",
            msg["entity_id"],
            type(err).__name__,
        )
        send_event(
            {
                "type": "error",
                "message": "Camera WebRTC signaling failed",
            }
        )
        runtime.live_signaling.close(created.session_id)


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/live/webrtc/candidate",
        vol.Required("entity_id"): cv.entity_id,
        vol.Required("session_id"): str,
        vol.Required("candidate"): _parse_candidate,
    }
)
@async_response
async def ws_live_candidate(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Forward a browser candidate to its provider signaling session."""
    try:
        _require_camera_read(connection, msg["entity_id"])
        await runtime_from_hass(hass).live_signaling.async_add_candidate(
            _owner_id(connection),
            msg["entity_id"],
            msg["session_id"],
            msg["candidate"],
        )
    except HomeAssistantError as err:
        send_api_error(
            connection,
            msg["id"],
            "webrtc_candidate_failed",
            "Unable to add WebRTC candidate",
            err,
            operation="Add WebRTC candidate",
        )
        return
    connection.send_message(result_message(msg["id"]))


@callback
def async_register(hass: HomeAssistant) -> None:
    """Register CameraOptics live WebSocket commands."""
    async_register_command(hass, ws_live_availability_subscribe)
    async_register_command(hass, ws_live_camera_ready)
    async_register_command(hass, ws_frigate_hls)
    async_register_command(hass, ws_home_assistant_hls)
    async_register_command(hass, ws_live_source)
    async_register_command(hass, ws_live_sources)
    async_register_command(hass, ws_live_offer)
    async_register_command(hass, ws_live_candidate)
