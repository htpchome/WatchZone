"""Share the native Reolink stream in Home Assistant's managed go2rtc."""

from __future__ import annotations

import asyncio
from collections import deque
from dataclasses import dataclass
from importlib import import_module
from types import ModuleType
from typing import TYPE_CHECKING, Any
from urllib.parse import quote
from weakref import WeakKeyDictionary

from aiohttp import UnixConnector
from homeassistant.exceptions import HomeAssistantError

from ..live import ProviderPreparationError

_SIGNALING_TIMEOUT = 8

if TYPE_CHECKING:
    from homeassistant.components.camera import Camera
    from homeassistant.core import HomeAssistant
    from webrtc_models import RTCIceCandidateInit

    from ..live import SendLiveSignalingEvent


@dataclass(frozen=True, slots=True)
class _ManagedStream:
    provider: Any
    name: str
    lock: asyncio.Lock
    signaling: ModuleType

    @property
    def rtsp_url(self) -> str:
        return f"rtsp://127.0.0.1:18554/{quote(self.name, safe='')}"

    async def async_ensure_registered(self, camera: Camera) -> None:
        """Restore a missing alias without replacing a producer with active viewers."""
        try:
            async with self.lock, asyncio.timeout(_SIGNALING_TIMEOUT):
                if self.name not in await self.provider._rest_client.streams.list():
                    await self.provider._update_stream_source(camera)
        except Exception:
            # Native go2rtc errors can include the camera's source credentials.
            raise HomeAssistantError(
                "Home Assistant's shared camera stream is unavailable"
            ) from None


class _SignalingSession:
    signaling_path = "reolink:ha_managed_go2rtc"

    def __init__(
        self, camera: Camera, relay: _ManagedStream, send_event: SendLiveSignalingEvent
    ) -> None:
        self._camera = camera
        self._relay = relay
        self._send_event = send_event
        self._socket: Any = None
        self._socket_lock = asyncio.Lock()
        self._closed = False
        self._offer_sent = False
        self._pending_candidates: deque[RTCIceCandidateInit] = deque()

    async def async_start(self, offer: str) -> None:
        await self._relay.async_ensure_registered(self._camera)
        async with self._socket_lock:
            if self._closed:
                return

            # Use HA's authenticated socket and ICE configuration. Its native
            # offer handler can replace the source when its URL is masked.
            provider = self._relay.provider
            signaling = self._relay.signaling
            socket = self._socket = signaling.Go2RtcWsClient(
                provider._session, provider._url, source=self._relay.name
            )
            socket.subscribe(self._on_message)
            config = self._camera.async_get_webrtc_client_configuration()
            try:
                async with asyncio.timeout(_SIGNALING_TIMEOUT):
                    await socket.send(
                        signaling.WebRTCOffer(offer, config.configuration.ice_servers)
                    )
                    while self._pending_candidates and not self._closed:
                        candidate = self._pending_candidates.popleft()
                        await socket.send(
                            signaling.WebRTCCandidate(candidate.candidate)
                        )
                    self._offer_sent = True
            except Exception:
                raise HomeAssistantError(
                    "Home Assistant's shared WebRTC offer failed"
                ) from None

    def _on_message(self, message: object) -> None:
        from webrtc_models import RTCIceCandidateInit

        if self._closed:
            return
        signaling = self._relay.signaling
        match message:
            case signaling.WebRTCAnswer():
                self._send_event({"type": "answer", "answer": message.sdp})
            case signaling.WebRTCCandidate():
                self._send_event(
                    {
                        "type": "candidate",
                        "candidate": RTCIceCandidateInit(message.candidate).to_dict(),
                    }
                )
            case signaling.WsError():
                self._send_event(
                    {"type": "error", "message": "Shared camera WebRTC failed"}
                )

    async def async_add_candidate(self, candidate: RTCIceCandidateInit) -> None:
        if self._closed:
            return
        if not self._offer_sent:
            if len(self._pending_candidates) < 32:
                self._pending_candidates.append(candidate)
            return
        async with self._socket_lock:
            if self._closed or self._socket is None or not self._socket.connected:
                return
            try:
                async with asyncio.timeout(_SIGNALING_TIMEOUT):
                    await self._socket.send(
                        self._relay.signaling.WebRTCCandidate(candidate.candidate)
                    )
            except Exception:
                raise HomeAssistantError(
                    "Shared camera WebRTC candidate failed"
                ) from None

    async def async_close(self) -> None:
        self._closed = True
        self._pending_candidates.clear()
        # The client can finish opening its socket after close starts.
        async with self._socket_lock:
            if self._socket is not None:
                socket, self._socket = self._socket, None
                await socket.close()


class ReolinkManagedLive:
    """Isolate the managed-go2rtc compatibility bridge to the Reolink provider."""

    def __init__(self) -> None:
        self._locks: WeakKeyDictionary[Camera, asyncio.Lock] = WeakKeyDictionary()

    def _relay(self, camera: Camera) -> _ManagedStream | None:
        provider = getattr(camera, "webrtc_provider", None)
        if provider is None or getattr(provider, "domain", None) != "go2rtc":
            return None
        try:
            from homeassistant.components.go2rtc import WebRTCProvider
            from homeassistant.components.go2rtc.const import HA_MANAGED_URL
            from homeassistant.components.go2rtc.util import get_camera_identifier

            signaling = import_module("go2rtc_client.ws")
        except ImportError:
            return None

        if (
            not isinstance(provider, WebRTCProvider)
            or getattr(provider, "_url", None) != HA_MANAGED_URL
            or not isinstance(
                getattr(getattr(provider, "_session", None), "connector", None),
                UnixConnector,
            )
            or getattr(provider, "_rest_client", None) is None
            or not callable(getattr(provider, "_update_stream_source", None))
        ):
            return None

        lock = self._locks.get(camera)
        if lock is None:
            lock = self._locks[camera] = asyncio.Lock()
        return _ManagedStream(provider, get_camera_identifier(camera), lock, signaling)

    def relay_source(self, camera: Camera) -> str | None:
        """Return the loopback source for HA's managed native stream, if supported."""
        relay = self._relay(camera)
        return relay.rtsp_url if relay is not None else None

    async def async_prepare_relay(self, camera: Camera) -> None:
        """Ensure the loopback source is registered before HLS reads it."""
        relay = self._relay(camera)
        if relay is None:
            raise HomeAssistantError(
                "Home Assistant's shared camera relay is unavailable"
            )
        await relay.async_ensure_registered(camera)

    async def async_prepare_session(
        self,
        hass: HomeAssistant,
        camera: Camera,
        entity_id: str,
        send_event: SendLiveSignalingEvent,
        source_key: str | None = None,
    ) -> _SignalingSession:
        """Use the same registered source for live WebRTC and HLS."""
        relay = self._relay(camera)
        if relay is None:
            raise ProviderPreparationError("managed_go2rtc_unavailable")
        return _SignalingSession(camera, relay, send_event)
