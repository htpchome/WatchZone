"""Serialize each camera feed's connection behind a local relay input."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager, suppress
from urllib.parse import SplitResult

from aiohttp import (
    ClientError,
    ClientSession,
    ClientTimeout,
    TCPConnector,
    WSMsgType,
    web,
)

_TIMEOUT = 5
RTSP_PRODUCER_TIMEOUT = 10
_RTSP_HANDOFF_TIMEOUT = 0.3
_BUFFER_SIZE = 64 * 1024


class _InputBusy(Exception):
    """The previous camera connection has not finished releasing."""


class CameraInputSlot:
    """One camera can be addressed by several Home Assistant stream entities."""

    def __init__(self) -> None:
        self.active = False


class CameraRelayInput:
    """Own one upstream connection, including startup and teardown."""

    def __init__(
        self,
        url: SplitResult,
        slot: CameraInputSlot | None = None,
        *,
        tolerate_rtsp_gaps: bool = False,
        report: Callable[[str, str], None] | None = None,
    ) -> None:
        assert url.hostname
        self.url = url
        self._tolerate_rtsp_gaps = tolerate_rtsp_gaps
        self._report = report
        self._slot = slot or CameraInputSlot()
        self._host = url.hostname
        self._port = (
            url.port
            or {
                "rtsp": 554,
                "rtmp": 1935,
                "rtmps": 443,
                "http": 80,
                "https": 443,
            }[url.scheme]
        )
        self._active: asyncio.Task[object] | None = None
        self._released = asyncio.Event()
        self._server: asyncio.Server | None = None
        self._closed = False

    @asynccontextmanager
    async def _lease(self) -> AsyncIterator[None]:
        if self._closed or self._slot.active:
            raise _InputBusy()
        self._slot.active = True
        self._active = asyncio.current_task()
        self._released.clear()
        try:
            yield
        finally:
            self._active = None
            self._slot.active = False
            self._released.set()

    @asynccontextmanager
    async def _socket(
        self,
    ) -> AsyncIterator[tuple[asyncio.StreamReader, asyncio.StreamWriter]]:
        async with asyncio.timeout(_TIMEOUT):
            reader, writer = await asyncio.open_connection(
                self._host,
                self._port,
                ssl=self.url.scheme == "rtmps",
                happy_eyeballs_delay=None,
            )
        try:
            yield reader, writer
        finally:
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()

    async def async_rtsp(
        self, request: web.Request, *, allow_handoff: bool = False
    ) -> web.StreamResponse:
        """Tunnel RTSP through go2rtc without rewriting the camera URL."""
        socket = web.WebSocketResponse(protocols=("binary",), compress=False)
        if not socket.can_prepare(request).ok:
            raise web.HTTPBadRequest()

        async def read_relay() -> bytes:
            message = await socket.receive()
            return message.data if message.type == WSMsgType.BINARY else b""

        try:
            if allow_handoff and self._active is not None:
                # go2rtc attaches the return track by closing and redialing its
                # RTSP session. Let the old tunnel finish closing first.
                async with asyncio.timeout(_RTSP_HANDOFF_TIMEOUT):
                    await self._released.wait()
            async with self._lease(), self._socket() as (reader, writer):
                await socket.prepare(request)
                await _pipe(
                    reader,
                    writer,
                    read_relay,
                    socket.send_bytes,
                    keep_rtsp_on_gap=self._tolerate_rtsp_gaps,
                    report=self._report,
                )
        except _InputBusy, OSError, TimeoutError:
            if not socket.prepared:
                raise web.HTTPServiceUnavailable() from None
        finally:
            # go2rtc reads binary frames only and doesn't reply to a WS close.
            if socket.prepared and request.transport is not None:
                request.transport.close()
        return socket

    async def async_flv(self, request: web.Request) -> web.StreamResponse:
        """Relay a single HTTP-FLV response without forwarding its URL."""
        response = web.StreamResponse(headers={"Content-Type": "video/x-flv"})
        try:
            async with (
                self._lease(),
                ClientSession(
                    connector=TCPConnector(
                        force_close=True, limit=1, happy_eyeballs_delay=None
                    ),
                    timeout=ClientTimeout(
                        total=None, connect=_TIMEOUT, sock_read=_TIMEOUT
                    ),
                ) as session,
                session.get(self.url.geturl(), allow_redirects=False) as upstream,
            ):
                if upstream.status != 200:
                    raise web.HTTPBadGateway()
                prefix = await upstream.content.readexactly(3)
                if prefix != b"FLV":
                    raise web.HTTPBadGateway()
                await response.prepare(request)
                await response.write(prefix)
                async for chunk in upstream.content.iter_chunked(_BUFFER_SIZE):
                    async with asyncio.timeout(_TIMEOUT):
                        await response.write(chunk)
        except (
            _InputBusy,
            ClientError,
            OSError,
            TimeoutError,
            asyncio.IncompleteReadError,
        ):
            if not response.prepared:
                raise web.HTTPServiceUnavailable() from None
            if request.transport is not None:
                request.transport.close()
        return response

    async def async_rtmp_port(self) -> int:
        """Expose a local TCP port for go2rtc's RTMP client."""
        self._server = await asyncio.start_server(self._async_rtmp, "127.0.0.1", 0)
        return int(self._server.sockets[0].getsockname()[1])

    async def _async_rtmp(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        async def send(data: bytes) -> None:
            writer.write(data)
            await writer.drain()

        try:
            async with self._lease(), self._socket() as (upstream, downstream):
                await _pipe(
                    upstream, downstream, lambda: reader.read(_BUFFER_SIZE), send
                )
        except _InputBusy, OSError, TimeoutError:
            pass
        finally:
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()

    async def async_close(self) -> None:
        """Retire the input and wait until its camera socket has closed."""
        self._closed = True
        if self._server is not None:
            self._server.close()
        if (active := self._active) is not None:
            active.cancel()
            await asyncio.gather(active, return_exceptions=True)
        if self._server is not None:
            await self._server.wait_closed()


async def _pipe(
    upstream: asyncio.StreamReader,
    downstream: asyncio.StreamWriter,
    read: Callable[[], Awaitable[bytes]],
    send: Callable[[bytes], Awaitable[None]],
    *,
    keep_rtsp_on_gap: bool = False,
    report: Callable[[str, str], None] | None = None,
) -> None:
    async def to_relay() -> None:
        while True:
            try:
                async with asyncio.timeout(_TIMEOUT):
                    chunk = await upstream.read(_BUFFER_SIZE)
            except TimeoutError:
                if not keep_rtsp_on_gap:
                    raise
                if report is not None:
                    report(
                        "rtsp_input_idle",
                        f"No data received from the camera for {_TIMEOUT:g} seconds",
                    )
                try:
                    async with asyncio.timeout(RTSP_PRODUCER_TIMEOUT - _TIMEOUT):
                        chunk = await upstream.read(_BUFFER_SIZE)
                except TimeoutError:
                    if report is not None:
                        report("rtsp_input_timeout", "Camera input timed out")
                    raise
                if chunk and report is not None:
                    report(
                        "rtsp_input_resumed", "Camera data resumed on the same socket"
                    )
            if not chunk:
                if report is not None:
                    report("rtsp_input_eof", "Camera closed the RTSP input")
                return
            async with asyncio.timeout(_TIMEOUT):
                await send(chunk)

    async def to_camera() -> None:
        while chunk := await read():
            downstream.write(chunk)
            async with asyncio.timeout(_TIMEOUT):
                await downstream.drain()
        if report is not None:
            report("rtsp_relay_closed", "go2rtc closed its side of the RTSP tunnel")

    tasks = (asyncio.create_task(to_relay()), asyncio.create_task(to_camera()))
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
