"""Shared WebSocket lifecycle for live and talk signaling subscriptions."""

from __future__ import annotations

import asyncio
import logging
import re
from typing import Any

import voluptuous as vol
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.messages import (
    event_message,
    result_message,
)
from mashumaro import MissingField
from webrtc_models import RTCIceCandidateInit

from ..runtime import CameraOpticsRuntime
from . import ClientVisibleError

_LOGGER = logging.getLogger(__name__)
_OFFER_TIMEOUT = 45
validate_offer = vol.All(str, vol.Length(min=1, max=65536))
_SDP_LINE = re.compile(r"[a-z]=[^\x00-\x1f\x7f-\x9f\u2028\u2029]*")
_DIRECTIONS = {"sendrecv", "sendonly", "recvonly", "inactive"}


def require_receive_only_offer(offer: str) -> None:
    """Require an explicit receive direction on each live audio/video section."""
    direction: str | None = None
    media_kind: str | None = None
    has_av = False
    lines = offer.replace("\r\n", "\n").removesuffix("\n").split("\n")
    for line in (*lines, None):
        if line is not None and not _SDP_LINE.fullmatch(line):
            break
        if line is None or line.startswith("m="):
            if media_kind in ("audio", "video") and direction != "recvonly":
                break
            if line is None:
                if has_av:
                    return
                break
            fields = line[2:].split(" ")
            media_kind = fields[0]
            if (
                len(fields) < 4
                or not all(fields)
                or media_kind not in ("audio", "video", "application")
            ):
                break
            # Firefox marks its bidirectional SCTP data channel sendrecv.
            if media_kind == "application" and fields[2:] != [
                "UDP/DTLS/SCTP",
                "webrtc-datachannel",
            ]:
                break
            has_av |= media_kind in ("audio", "video")
            direction = None
        elif line.startswith("a="):
            attribute = line[2:]
            name = attribute.partition(":")[0].strip().lower()
            if name in _DIRECTIONS:
                if (
                    direction is not None
                    or attribute != name
                    or (
                        media_kind != "application"
                        and name not in ("recvonly", "inactive")
                    )
                ):
                    break
                direction = name
    raise ClientVisibleError("Live WebRTC offers must be receive-only")


def owner_id(connection: ActiveConnection) -> str:
    """Identify the authenticated WebSocket that owns a session."""
    if connection.user is None:
        raise ClientVisibleError("Authentication required")
    return f"{connection.user.id}:{id(connection)}"


def parse_candidate(value: Any) -> RTCIceCandidateInit:
    """Validate bounded browser ICE candidate input."""
    if not isinstance(value, dict) or not isinstance(value.get("candidate"), str):
        raise vol.Invalid("Invalid ICE candidate")
    if len(value["candidate"]) > 4096 or any(
        field is not None and (not isinstance(field, str) or len(field) > 256)
        for field in (value.get("sdpMid"), value.get("userFragment"))
    ):
        raise vol.Invalid("Invalid ICE candidate")
    try:
        return RTCIceCandidateInit.from_dict(value)
    except (MissingField, TypeError, ValueError) as err:
        raise vol.Invalid("Invalid ICE candidate") from err


async def async_open_offer(
    connection: ActiveConnection,
    msg: dict[str, Any],
    runtime: CameraOpticsRuntime,
    *,
    purpose: str,
) -> None:
    """Own the offer from preparation through unsubscribe or terminal failure."""
    message_id = msg["id"]
    task = asyncio.current_task()
    assert task is not None
    session_id: str | None = None
    opening = True
    retired = False
    deadline: asyncio.TimerHandle | None = None
    error_message = (
        "Camera WebRTC signaling failed"
        if purpose == "live"
        else "Talk signaling failed"
    )

    def retire() -> None:
        nonlocal retired
        retired = True
        if deadline is not None:
            deadline.cancel()
        if opening:
            if task is not asyncio.current_task():
                task.cancel()
        elif session_id is not None:
            runtime.live_signaling.close(session_id)

    def send_event(event: dict[str, object]) -> None:
        if retired or session_id is None:
            return
        connection.send_message(event_message(message_id, event))
        if event.get("type") == "answer" and deadline is not None:
            deadline.cancel()
        elif event.get("type") == "error":
            connection.subscriptions.pop(message_id, None)
            retire()

    def expire() -> None:
        send_event({"type": "error", "message": error_message})

    async def verify_talk_capability() -> None:
        if not await runtime.live_connection.async_talk_capability(
            msg["provider"], msg["entity_id"]
        ):
            raise ClientVisibleError("Camera does not support two-way audio")

    connection.subscriptions[message_id] = retire
    try:
        created = await runtime.live_signaling.async_create(
            owner_id(connection),
            msg["entity_id"],
            send_event,
            connection_provider_id=msg["provider"],
            force_standard=msg.get("force_standard", False) or purpose == "talk_probe",
            purpose=purpose,
            source_key=msg.get("source_key"),
            verify_capability=verify_talk_capability if purpose != "live" else None,
        )
        session_id = created.session_id
        if retired:
            return
        connection.send_message(result_message(message_id))
        send_event(
            {
                "type": "session",
                "session_id": session_id,
                "signaling_path": created.signaling_path,
                "signaling_fallback_reason": created.fallback_reason,
            }
        )
        deadline = asyncio.get_running_loop().call_later(_OFFER_TIMEOUT, expire)
        try:
            async with asyncio.timeout(_OFFER_TIMEOUT):
                await runtime.live_signaling.async_start(session_id, msg["offer"])
        except Exception as err:
            _LOGGER.debug(
                "%s for %s (%s)", error_message, msg["entity_id"], type(err).__name__
            )
            expire()
        opening = False
    finally:
        if opening or retired:
            connection.subscriptions.pop(message_id, None)
            if deadline is not None:
                deadline.cancel()
            if session_id is not None:
                runtime.live_signaling.close(session_id)
