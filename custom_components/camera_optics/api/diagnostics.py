"""Bounded, allowlisted browser diagnostics; only administrators can read logs."""

import logging
from typing import Any

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import websocket_command
from homeassistant.components.websocket_api.messages import event_message
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from ..const import DIAGNOSTICS_STATE_EVENT, DOMAIN
from . import runtime_from_hass

# The client sends codes and bounded primitive context, never free-form errors,
# URLs, stack traces, media identifiers, SDP, ICE, or entity state attributes.
BROWSER_EVENTS = {
    "capture_started": (logging.INFO, "Browser diagnostic capture active"),
    "live_connecting": (logging.INFO, "Live connection starting"),
    "live_connected": (logging.INFO, "Live transport connected"),
    "live_playing": (logging.INFO, "Live video ready for presentation"),
    "live_failed": (logging.ERROR, "Live connection failed"),
    "live_parked": (logging.INFO, "Live connection retained in background"),
    "live_closed": (logging.INFO, "Live connection closed"),
    "live_webrtc_attempt": (logging.INFO, "Live WebRTC attempt"),
    "talk_webrtc_attempt": (logging.INFO, "Two-way talk WebRTC attempt"),
    "live_retry": (logging.WARNING, "Live reconnection scheduled"),
    "recorded_loading": (logging.INFO, "Recorded media loading"),
    "recorded_ready": (logging.INFO, "Recorded media playback started"),
    "recorded_source_failed": (logging.WARNING, "Recorded playback source failed"),
    "recorded_failed": (logging.ERROR, "Recorded media playback failed"),
    "recorded_seeked": (logging.INFO, "Recorded media seek completed"),
    "recorded_buffering": (logging.WARNING, "Recorded media waiting for data"),
    "recorded_resumed": (logging.INFO, "Recorded media playback resumed"),
}
_REASON = vol.In(
    (
        "cancelled",
        "capacity_exceeded",
        "configuration_timeout",
        "connection_timeout",
        "peer_failed",
        "signaling_failed",
        "track_ended",
        "unsupported",
        "unknown",
        "transport_failed",
        "network_error",
        "decode_error",
        "media",
        "home_assistant",
    )
)
_WEBRTC = vol.Schema(
    {
        vol.Optional("path"): vol.In(
            (
                "home_assistant:shared_input",
                "home_assistant:standard",
                "frigate:trickle_ice",
            )
        ),
        vol.Required("phase"): vol.In(
            ("starting", "session", "answer", "audio_rejected", "description")
        ),
        vol.Required("candidate_types"): vol.All(
            [vol.In(("host", "srflx", "prflx", "relay"))], vol.Length(max=4)
        ),
        vol.Required("candidate_protocols"): vol.All(
            [vol.In(("tcp", "udp"))], vol.Length(max=2)
        ),
        vol.Required("candidate_addresses"): vol.All(
            [
                vol.In(
                    (
                        "loopback",
                        "private_172",
                        "private_lan",
                        "shared_ipv4",
                        "ipv6",
                        "other_ipv4",
                        "hostname",
                    )
                )
            ],
            vol.Length(max=7),
        ),
        vol.Required("ice_state"): vol.In(
            (
                "new",
                "checking",
                "connected",
                "completed",
                "disconnected",
                "failed",
                "closed",
            )
        ),
        vol.Required("peer_state"): vol.In(
            ("new", "connecting", "connected", "disconnected", "failed", "closed")
        ),
    }
)
_EVENT = vol.Schema(
    {
        vol.Required("event"): vol.In(BROWSER_EVENTS),
        vol.Optional("entity_id"): vol.All(cv.entity_id, vol.Match(r"^camera\.")),
        vol.Optional("media"): vol.In(("event", "export", "recording", "review")),
        vol.Optional("transport"): vol.In(
            ("file", "hls", "hls_mse", "hls_native", "mse", "webrtc")
        ),
        vol.Optional("elapsed_ms"): vol.All(
            vol.Coerce(int), vol.Range(min=0, max=3600000)
        ),
        vol.Optional("attempt"): vol.All(int, vol.Range(min=1, max=100)),
        vol.Optional("reason"): _REASON,
        vol.Optional("webrtc"): _WEBRTC,
    }
)


@websocket_command({vol.Required("type"): f"{DOMAIN}/diagnostics/subscribe"})
def ws_diagnostics_subscribe(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Publish capture policy only; non-admin users never receive log contents."""
    if connection.user is None:
        connection.send_error(msg["id"], "unauthorized", "Authentication required")
        return
    try:
        log = runtime_from_hass(hass).backend_log
    except HomeAssistantError:
        connection.send_error(
            msg["id"], "diagnostics_unavailable", "Diagnostics unavailable"
        )
        return

    @callback
    def changed(event: Event) -> None:
        connection.send_message(
            event_message(
                msg["id"],
                {
                    "enabled": event.data.get("enabled") is True,
                    "generation": event.data.get("generation", ""),
                },
            )
        )

    connection.subscriptions[msg["id"]] = hass.bus.async_listen(
        DIAGNOSTICS_STATE_EVENT, changed
    )
    connection.send_result(msg["id"])
    connection.send_message(
        event_message(
            msg["id"], {"enabled": log.enabled, "generation": log.capture_generation}
        )
    )


@websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/diagnostics/record",
        vol.Required("capture_generation"): vol.All(
            cv.string, vol.Match(r"^[a-f0-9]{32}$")
        ),
        vol.Required("client_id"): vol.All(cv.string, vol.Match(r"^[a-f0-9]{8}$")),
        vol.Required("client"): vol.In(
            ("browser", "home_assistant_companion", "home_assistant_catalyst")
        ),
        vol.Optional("browser", default="other"): vol.In(
            ("firefox", "edge", "chromium", "safari", "other")
        ),
        vol.Required("os"): vol.In(("android", "ios", "desktop_other")),
        vol.Required("events"): vol.All([_EVENT], vol.Length(min=1, max=20)),
    }
)
def ws_diagnostics_record(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Accept safe browser milestones under the existing server-wide log limits."""
    if connection.user is None:
        connection.send_error(msg["id"], "unauthorized", "Authentication required")
        return
    try:
        log = runtime_from_hass(hass).backend_log
    except HomeAssistantError:
        connection.send_error(
            msg["id"], "diagnostics_unavailable", "Diagnostics unavailable"
        )
        return
    if not log.enabled or msg["capture_generation"] != log.capture_generation:
        connection.send_result(msg["id"], {"accepted": 0})
        return
    accepted = 0
    for event in msg["events"]:
        entity_id = event.get("entity_id")
        if entity_id and (
            connection.user is None
            or not connection.user.permissions.check_entity(entity_id, POLICY_READ)
        ):
            continue
        level, message = BROWSER_EVENTS[event["event"]]
        context = [msg["client"], msg["browser"], msg["os"], msg["client_id"]]
        for key in ("entity_id", "media", "transport", "reason"):
            if key in event:
                context.append(event[key])
        if "elapsed_ms" in event:
            context.append(f"{event['elapsed_ms']} ms")
        if "attempt" in event:
            context.append(f"attempt {event['attempt']}")
        if trace := event.get("webrtc"):
            context.extend(
                (
                    trace.get("path", "path unknown"),
                    f"phase {trace['phase']}",
                    "remote candidates "
                    + (", ".join(trace["candidate_types"]) or "none"),
                    f"protocols {', '.join(trace['candidate_protocols']) or 'none'}",
                    "address classes "
                    + (", ".join(trace["candidate_addresses"]) or "none"),
                    f"ICE {trace['ice_state']}",
                    f"peer {trace['peer_state']}",
                )
            )
        category = (
            "live"
            if event["event"].startswith("live_")
            else "talk"
            if event["event"] == "talk_webrtc_attempt"
            else event.get("media", "playback")
        )
        log.record(
            level,
            f"browser.{category}",
            event["event"],
            f"{message} · {' · '.join(context)}",
        )
        accepted += 1
    connection.send_result(msg["id"], {"accepted": accepted})


def async_register(hass: HomeAssistant) -> None:
    """Register policy and write-only client diagnostic commands."""
    async_register_command(hass, ws_diagnostics_subscribe)
    async_register_command(hass, ws_diagnostics_record)
