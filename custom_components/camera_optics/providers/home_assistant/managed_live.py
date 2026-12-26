"""Share one guarded camera input across Home Assistant live transports."""

from __future__ import annotations

import asyncio
import logging
from collections import deque
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from secrets import token_hex
from types import ModuleType
from typing import TYPE_CHECKING, Any
from urllib.parse import SplitResult, urljoin, urlsplit
from weakref import WeakKeyDictionary

from aiohttp import UnixConnector, web
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.importlib import async_import_module

from ...const import DOMAIN
from ..live import LiveRelaySource
from .relay_input import RTSP_PRODUCER_TIMEOUT, CameraInputSlot, CameraRelayInput

_SIGNALING_TIMEOUT = 8
_LOOPBACK_RTSP = "rtsp://127.0.0.1:18554"
_MANAGED_WEBRTC_TCP_PORT = 18555
_MAX_MANAGED_INPUTS = 128
_RELAY_IDLE_GRACE = 15

if TYPE_CHECKING:
    from homeassistant.components.camera import Camera
    from homeassistant.core import HomeAssistant
    from webrtc_models import RTCIceCandidateInit

    from ...backend_log import BackendDiagnosticLog
    from ..live import SendLiveSignalingEvent


@dataclass(slots=True)
class _ManagedStream:
    provider: Any
    name: str
    lock: asyncio.Lock
    signaling: ModuleType
    producer_url: str
    input: CameraRelayInput
    backchannel: bool = False
    device_id: str | None = None
    consumers: int = 0
    idle_since: float = 0
    retiring: bool = False

    @property
    def rtsp_url(self) -> str:
        return f"{_LOOPBACK_RTSP}/{self.name}"

    async def async_ensure_registered(self) -> None:
        """Restore a missing alias without replacing a producer with active viewers."""
        try:
            async with self.lock, asyncio.timeout(_SIGNALING_TIMEOUT):
                rest = self.provider._rest_client
                if self.name in await rest.streams.list():
                    return
                # The managed API can answer before its producer modules register.
                required = {urlsplit(self.producer_url).scheme, "ffmpeg"}
                for delay in (0.05, 0.15, 0.5, 1.0):
                    if required <= await rest.schemes.list():
                        break
                    await asyncio.sleep(delay)
                else:
                    if not required <= await rest.schemes.list():
                        raise RuntimeError("go2rtc live modules are unavailable")
                await rest.streams.add(
                    self.name,
                    [
                        self.producer_url,
                        f"ffmpeg:{self.name}#audio=opus#query=log_level=debug",
                    ],
                )
        except Exception:
            # Native go2rtc errors can include the camera's source credentials.
            raise HomeAssistantError(
                "Home Assistant's shared camera stream is unavailable"
            ) from None


def _split_bundled_offer_candidates(offer: str) -> tuple[str, tuple[str, ...]]:
    """Separate early candidates from an offer with one bundled ICE transport."""
    lines = offer.splitlines(keepends=True)
    bundle = next(
        (line.split()[1:] for line in lines if line.startswith("a=group:BUNDLE ")), []
    )
    mids = [
        line.removeprefix("a=mid:").strip()
        for line in lines
        if line.startswith("a=mid:")
    ]
    if (
        len(bundle) < 2
        or set(bundle) != set(mids)
        or len(mids) != sum(line.startswith("m=") for line in lines)
        or any(line.rstrip() == "a=end-of-candidates" for line in lines)
    ):
        return offer, ()
    candidates = tuple(
        dict.fromkeys(
            line[2:].strip() for line in lines if line.startswith("a=candidate:")
        )
    )
    if not candidates:
        return offer, ()
    return "".join(
        line for line in lines if not line.startswith("a=candidate:")
    ), candidates


class _SignalingSession:
    signaling_path = "home_assistant:shared_input"

    def __init__(
        self,
        camera: Camera,
        relay: _ManagedStream,
        send_event: SendLiveSignalingEvent,
        *,
        candidates: Sequence[str] = (),
        release: Callable[[], None] | None = None,
    ) -> None:
        self._camera = camera
        self._relay = relay
        self._send_event = send_event
        self._candidates = tuple(candidates)
        self._release = release
        self._socket: Any = None
        self._socket_lock = asyncio.Lock()
        self._closed = False
        self._offer_sent = False
        self._pending_candidates: deque[RTCIceCandidateInit] = deque()

    async def async_start(self, offer: str) -> None:
        async with self._socket_lock:
            if self._closed:
                return

            # This alias is independent of HA's native camera registrations.
            provider = self._relay.provider
            signaling = self._relay.signaling
            socket = self._socket = signaling.Go2RtcWsClient(
                provider._session, provider._url, source=self._relay.name
            )
            socket.subscribe(self._on_message)
            config = self._camera.async_get_webrtc_client_configuration()
            # The browser can append early candidates to the last media section.
            # go2rtc's bundled peer expects them on the shared ICE transport.
            offer, early_candidates = _split_bundled_offer_candidates(offer)
            try:
                async with asyncio.timeout(_SIGNALING_TIMEOUT):
                    await socket.send(
                        signaling.WebRTCOffer(offer, config.configuration.ice_servers)
                    )
                    for early_candidate in early_candidates:
                        if self._closed:
                            return
                        await socket.send(signaling.WebRTCCandidate(early_candidate))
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
        if self._closed:
            return
        signaling = self._relay.signaling
        match message:
            case signaling.WebRTCAnswer():
                self._send_event({"type": "answer", "answer": message.sdp})
                for index, address in enumerate(self._candidates):
                    self._send_candidate(
                        f"candidate:{4242 + index} 1 tcp {1518280447 - index} "
                        f"{address} {_MANAGED_WEBRTC_TCP_PORT} typ host tcptype passive"
                    )
            case signaling.WebRTCCandidate():
                self._send_candidate(message.candidate)
            case signaling.WsError():
                self._send_event(
                    {"type": "error", "message": "Shared camera WebRTC failed"}
                )

    def _send_candidate(self, candidate: str) -> None:
        from webrtc_models import RTCIceCandidateInit

        self._send_event(
            {"type": "candidate", "candidate": RTCIceCandidateInit(candidate).to_dict()}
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
            try:
                if self._socket is not None:
                    socket, self._socket = self._socket, None
                    await socket.close()
            finally:
                if self._release is not None:
                    release, self._release = self._release, None
                    release()


class HomeAssistantLiveRelay:
    """Prepare camera inputs only when live playback or prewarming needs them."""

    def __init__(
        self,
        hass: HomeAssistant,
        *,
        diagnostics: BackendDiagnosticLog | None = None,
        get_candidates: Callable[[], Sequence[str]] | None = None,
    ) -> None:
        self._hass = hass
        self._diagnostics = diagnostics
        self._get_candidates = get_candidates
        self._streams: dict[SplitResult, _ManagedStream] = {}
        self._routes: dict[str, tuple[CameraRelayInput, bool]] = {}
        self._camera_slots: dict[str, CameraInputSlot] = {}
        self._resolved: WeakKeyDictionary[Camera, _ManagedStream] = WeakKeyDictionary()
        self._resolve_locks: WeakKeyDictionary[Camera, asyncio.Lock] = (
            WeakKeyDictionary()
        )
        self._runner: web.AppRunner | None = None
        self._port: int | None = None
        self._lock = asyncio.Lock()
        self._closed = False
        self._retire_timer: asyncio.TimerHandle | None = None
        self._retire_task: asyncio.Task[None] | None = None

    async def _async_get_stream(self, camera: Camera) -> _ManagedStream | None:
        if self._closed:
            raise HomeAssistantError("The shared camera relay is shutting down")
        async with self._resolve_locks.setdefault(camera, asyncio.Lock()):
            if self._closed:
                raise HomeAssistantError("The shared camera relay is shutting down")
            stream = self._resolved.get(camera)
            # No await between the retirement check and taking a reference.
            if (
                stream is not None
                and not stream.retiring
                and stream.provider is camera.webrtc_provider
            ):
                stream.consumers += 1
            else:
                stream = await self._async_resolve_stream(camera)
                if stream is None:
                    return None
                self._resolved[camera] = stream
            try:
                await stream.async_ensure_registered()
                if self._closed:
                    raise HomeAssistantError("The shared camera relay is shutting down")
            except BaseException:
                self._release_stream(stream)
                raise
            return stream

    async def _async_resolve_stream(self, camera: Camera) -> _ManagedStream | None:
        provider = getattr(camera, "webrtc_provider", None)
        if provider is None or provider.domain != "go2rtc":
            return None
        go2rtc = await async_import_module(
            self._hass, "homeassistant.components.go2rtc"
        )
        const = await async_import_module(
            self._hass, "homeassistant.components.go2rtc.const"
        )
        if (
            not isinstance(provider, go2rtc.WebRTCProvider)
            or getattr(provider, "_url", None) != const.HA_MANAGED_URL
            or not isinstance(
                getattr(getattr(provider, "_session", None), "connector", None),
                UnixConnector,
            )
            or getattr(provider, "_rest_client", None) is None
            or camera.platform.platform_name == "frigate"
        ):
            return None

        try:
            async with asyncio.timeout(_SIGNALING_TIMEOUT):
                source = await camera.stream_source()
            if not source:
                return None
            url = urlsplit(source)
            host = url.hostname
            _ = url.port
        except Exception:
            raise HomeAssistantError(
                "Unable to resolve the camera live input"
            ) from None
        if not host or url.fragment or not _supported_input(url):
            return None

        from homeassistant.components.camera.prefs import (
            get_dynamic_camera_stream_settings,
        )
        from homeassistant.components.stream import Orientation

        prefs = await get_dynamic_camera_stream_settings(self._hass, camera.entity_id)
        if prefs.orientation is not Orientation.NO_TRANSFORM or (
            url.scheme == "rtsp"
            and camera.stream_options.get("rtsp_transport") not in (None, "tcp")
        ):
            return None

        signaling = await async_import_module(self._hass, "go2rtc_client.ws")
        async with self._lock:
            if self._closed:
                raise HomeAssistantError("The shared camera relay is shutting down")
            stream = self._streams.get(url)
            if stream is None:
                # Existing aliases can back active or prewarmed HA workers.
                # Refuse new inputs at capacity rather than evict an alias in use.
                if len(self._streams) >= _MAX_MANAGED_INPUTS:
                    raise HomeAssistantError(
                        "The shared camera relay has reached its input limit"
                    )
                name = f"{DOMAIN}_{token_hex(16)}"
                entry = camera.registry_entry
                device_id = entry.device_id if entry is not None else None
                slot = (
                    self._camera_slots.setdefault(device_id, CameraInputSlot())
                    if device_id is not None
                    else None
                )
                reolink_rtsp = (
                    url.scheme == "rtsp" and camera.platform.platform_name == "reolink"
                )
                entity_id = camera.entity_id

                def report(code: str, message: str) -> None:
                    if self._diagnostics is not None and self._diagnostics.enabled:
                        self._diagnostics.record(
                            logging.INFO,
                            "backend.live",
                            code,
                            f"{message} · {entity_id}",
                        )

                camera_input = CameraRelayInput(
                    url,
                    slot,
                    tolerate_rtsp_gaps=reolink_rtsp,
                    report=report if reolink_rtsp else None,
                )
                backchannel = url.scheme == "rtsp" and (
                    getattr(camera.camera_capabilities, "two_way_audio", False) is True
                )
                producer_url = await self._async_input_url(
                    name, source, camera_input, backchannel=backchannel
                )
                stream = self._streams[url] = _ManagedStream(
                    provider,
                    name,
                    asyncio.Lock(),
                    signaling,
                    producer_url,
                    camera_input,
                    backchannel,
                    device_id,
                )
            elif stream.provider is not provider:
                stream.provider = provider
                stream.signaling = signaling
            stream.consumers += 1
        return stream

    async def _async_input_url(
        self,
        name: str,
        source: str,
        camera_input: CameraRelayInput,
        *,
        backchannel: bool,
    ) -> str:
        url = camera_input.url
        if url.scheme in ("rtmp", "rtmps"):
            port = await camera_input.async_rtmp_port()
            userinfo, separator, _ = url.netloc.rpartition("@")
            authority = f"{userinfo}{separator}127.0.0.1:{port}"
            return url._replace(scheme="rtmp", netloc=authority).geturl()
        port = await self._async_port()
        self._routes[name] = (camera_input, backchannel)
        gateway = f"127.0.0.1:{port}/{name}"
        if url.scheme == "rtsp":
            return (
                f"{source}#transport=ws://{gateway}#timeout={RTSP_PRODUCER_TIMEOUT}"
                f"#backchannel={int(backchannel)}"
            )
        return f"http://{gateway}"

    async def _async_port(self) -> int:
        if self._port is not None:
            return self._port
        app = web.Application()
        app.router.add_get("/{name}", self._async_handle)
        runner = web.AppRunner(app, access_log=None)
        await runner.setup()
        try:
            site = web.TCPSite(runner, "127.0.0.1", 0)
            await site.start()
        except BaseException:
            await runner.cleanup()
            raise
        self._runner = runner
        self._port = int(runner.addresses[0][1])
        return self._port

    async def _async_handle(self, request: web.Request) -> web.StreamResponse:
        if (
            self._closed
            or (route := self._routes.get(request.match_info["name"])) is None
        ):
            raise web.HTTPNotFound()
        camera_input, backchannel = route
        if camera_input.url.scheme == "rtsp":
            return await camera_input.async_rtsp(request, allow_handoff=backchannel)
        return await camera_input.async_flv(request)

    async def async_prepare_source(self, camera: Camera) -> LiveRelaySource | None:
        """Retain the registered loopback input for an HLS worker."""
        relay = await self._async_get_stream(camera)
        return (
            LiveRelaySource(relay.rtsp_url, self._release_callback(relay))
            if relay is not None
            else None
        )

    async def async_prepare_signaling(
        self, camera: Camera, send_event: SendLiveSignalingEvent, talk: bool = False
    ) -> _SignalingSession | None:
        """Share the source without opening a camera socket per viewer."""
        relay = await self._async_get_stream(camera)
        if relay is None:
            return None
        if talk and not relay.backchannel:
            self._release_stream(relay)
            raise HomeAssistantError(
                "The shared camera input does not support two-way audio"
            )
        try:
            return _SignalingSession(
                camera,
                relay,
                send_event,
                candidates=self._get_candidates() if self._get_candidates else (),
                release=self._release_callback(relay),
            )
        except BaseException:
            self._release_stream(relay)
            raise

    def _release_callback(self, stream: _ManagedStream) -> Callable[[], None]:
        released = False

        def release() -> None:
            nonlocal released
            if not released:
                released = True
                self._release_stream(stream)

        return release

    def _release_stream(self, stream: _ManagedStream) -> None:
        stream.consumers -= 1
        if stream.consumers == 0 and not self._closed:
            stream.idle_since = self._hass.loop.time()
            self._schedule_retirement()

    def _schedule_retirement(self) -> None:
        if self._retire_timer is None and not self._closed:
            self._retire_timer = self._hass.loop.call_later(
                _RELAY_IDLE_GRACE, self._start_retirement
            )

    def _start_retirement(self) -> None:
        self._retire_timer = None
        if not self._closed and self._retire_task is None:
            self._retire_task = self._hass.async_create_task(
                self._async_retire_idle(), f"{DOMAIN} retire idle camera relays"
            )

    async def _async_retire_idle(self) -> None:
        try:
            for url, stream in tuple(self._streams.items()):
                async with self._lock:
                    if self._closed:
                        return
                    if stream.consumers or (
                        self._hass.loop.time() - stream.idle_since < _RELAY_IDLE_GRACE
                    ):
                        continue
                    stream.retiring = True
                    try:
                        if not await self._async_remove_alias(stream):
                            continue
                        await stream.input.async_close()
                        self._routes.pop(stream.name, None)
                        del self._streams[url]
                        for camera, cached in list(self._resolved.items()):
                            if cached is stream:
                                del self._resolved[camera]
                        if stream.device_id is not None and not any(
                            remaining.device_id == stream.device_id
                            for remaining in self._streams.values()
                        ):
                            self._camera_slots.pop(stream.device_id, None)
                    finally:
                        stream.retiring = False
        finally:
            self._retire_task = None
            if any(stream.consumers == 0 for stream in self._streams.values()):
                self._schedule_retirement()

    async def _async_remove_alias(self, stream: _ManagedStream) -> bool:
        async with stream.lock:
            try:
                async with asyncio.timeout(_SIGNALING_TIMEOUT):
                    async with stream.provider._session.delete(
                        urljoin(stream.provider._url, "api/streams"),
                        params={"src": stream.name},
                    ) as response:
                        status: int = response.status
                        return 200 <= status < 300 or status == 404
            except Exception:
                # The managed service may be restarting. Retry idle cleanup later.
                return False

    async def async_close(self) -> None:
        """Close all owned inputs before unloading their private aliases."""
        self._closed = True
        if self._retire_timer is not None:
            self._retire_timer.cancel()
            self._retire_timer = None
        if self._retire_task is not None:
            await self._retire_task
        async with self._lock:
            streams = tuple(self._streams.values())
            self._streams.clear()
            self._routes.clear()
            self._camera_slots.clear()
            self._resolved.clear()
        await asyncio.gather(*(stream.input.async_close() for stream in streams))
        if self._runner is not None:
            await self._runner.cleanup()
        for stream in streams:
            await self._async_remove_alias(stream)


def _supported_input(url: SplitResult) -> bool:
    """Select a camera input by its protocol and FLV endpoint shape."""
    return url.scheme in ("rtsp", "rtmp", "rtmps") or (
        url.scheme in ("http", "https") and url.path.lower().endswith(("/flv", ".flv"))
    )
