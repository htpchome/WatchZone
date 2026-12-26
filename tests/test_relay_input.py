"""The relay has one camera-facing socket even when go2rtc retries."""

import asyncio
from contextlib import suppress
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from urllib.parse import urlsplit

import pytest
from aiohttp import ClientSession, WSServerHandshakeError, web
from homeassistant.core import HomeAssistant

from custom_components.camera_optics.providers.home_assistant import (
    managed_live,
    relay_input,
)


async def test_relay_retires_old_alias_after_last_consumer(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A shared alias survives separate release of live, talk, and HLS."""
    delete = Mock()
    response = delete.return_value.__aenter__ = AsyncMock(
        side_effect=[
            SimpleNamespace(status=503),
            SimpleNamespace(status=200),
            SimpleNamespace(status=200),
        ]
    )
    delete.return_value.__aexit__ = AsyncMock()
    provider = SimpleNamespace(
        _url="http://localhost/",
        _session=SimpleNamespace(delete=delete),
        _rest_client=SimpleNamespace(
            streams=SimpleNamespace(list=AsyncMock(return_value=["old", "new"]))
        ),
    )
    relay = managed_live.HomeAssistantLiveRelay(hass)

    def add_input(name: str) -> tuple[Mock, Mock]:
        camera = Mock(webrtc_provider=provider, entity_id="camera.test")
        url = urlsplit(f"rtsp://camera.test/{name}")
        camera_input = Mock(async_close=AsyncMock())
        stream = managed_live._ManagedStream(  # noqa: SLF001
            provider, name, asyncio.Lock(), Mock(), url.geturl(), camera_input, True
        )
        relay._streams[url] = stream  # noqa: SLF001
        relay._resolved[camera] = stream  # noqa: SLF001
        return camera, camera_input

    old, old_input = add_input("old")
    hls = await relay.async_prepare_source(old)
    live = await relay.async_prepare_signaling(old, Mock())
    talk = await relay.async_prepare_signaling(old, Mock(), talk=True)
    assert hls is not None and live is not None and talk is not None
    new, new_input = add_input("new")
    replacement = await relay.async_prepare_source(new)
    assert replacement is not None and hls.url != replacement.url

    await live.async_close()
    await talk.async_close()
    await talk.async_close()
    await relay._async_retire_idle()  # noqa: SLF001
    delete.assert_not_called()
    hls.release()
    hls.release()
    monkeypatch.setattr(managed_live, "_RELAY_IDLE_GRACE", 0)
    await relay._async_retire_idle()  # noqa: SLF001
    old_input.async_close.assert_not_awaited()
    await relay._async_retire_idle()  # noqa: SLF001
    old_input.async_close.assert_awaited_once()
    new_input.async_close.assert_not_awaited()
    assert [call.kwargs["params"]["src"] for call in delete.call_args_list] == [
        "old",
        "old",
    ]
    assert response.await_count == 2
    replacement.release()
    await relay.async_close()
    new_input.async_close.assert_awaited_once()


@pytest.mark.enable_socket
async def test_stalled_input_closes_before_next_camera_connection(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Reject overlap, retire a stalled socket, and allow a new producer."""
    monkeypatch.setattr(relay_input, "_TIMEOUT", 0.25)
    accepted = 0
    sockets = 0
    peak = 0
    retired = asyncio.Event()

    async def camera(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        nonlocal accepted, sockets, peak
        accepted += 1
        sockets += 1
        peak = max(peak, sockets)
        try:
            await reader.read()
        finally:
            sockets -= 1
            retired.set()
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()

    origin = await asyncio.start_server(camera, "127.0.0.1", 0)
    port = origin.sockets[0].getsockname()[1]
    relay = relay_input.CameraRelayInput(urlsplit(f"rtsp://127.0.0.1:{port}/origin"))
    app = web.Application()
    app.router.add_get("/camera", relay.async_rtsp)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        url = f"ws://127.0.0.1:{runner.addresses[0][1]}/camera"
        async with ClientSession() as client, asyncio.timeout(5):
            async with client.ws_connect(url, protocols=("binary",)) as first:
                with pytest.raises(WSServerHandshakeError) as failure:
                    await client.ws_connect(url, protocols=("binary",))
                assert failure.value.status == 503
                assert accepted == 1
                await first.receive()
                await retired.wait()

            async with client.ws_connect(url, protocols=("binary",)) as second:
                assert accepted == 2
                assert peak == 1
                await relay.async_close()
                await second.receive()
    finally:
        await relay.async_close()
        await runner.cleanup()
        origin.close()
        await origin.wait_closed()


@pytest.mark.enable_socket
@pytest.mark.parametrize("recovers", [True, False])
async def test_tolerant_rtsp_input_distinguishes_recovery_from_timeout(
    monkeypatch: pytest.MonkeyPatch, recovers: bool
) -> None:
    """A recoverable gap keeps its socket; a silent camera is released on deadline."""
    monkeypatch.setattr(relay_input, "_TIMEOUT", 0.05)
    monkeypatch.setattr(relay_input, "RTSP_PRODUCER_TIMEOUT", 0.25)
    resume, idle = asyncio.Event(), asyncio.Event()
    accepted = 0
    codes: list[str] = []

    def report(code: str, _message: str) -> None:
        codes.append(code)
        if code == "rtsp_input_idle":
            idle.set()

    async def camera(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        nonlocal accepted
        accepted += 1
        try:
            writer.write(b"first")
            await writer.drain()
            await resume.wait()
            if recovers:
                writer.write(b"resumed")
                await writer.drain()
            await reader.read()
        finally:
            writer.close()
            await writer.wait_closed()

    origin = await asyncio.start_server(camera, "127.0.0.1", 0)
    port = origin.sockets[0].getsockname()[1]
    relay = relay_input.CameraRelayInput(
        urlsplit(f"rtsp://127.0.0.1:{port}/origin"),
        tolerate_rtsp_gaps=True,
        report=report,
    )
    app = web.Application()
    app.router.add_get("/camera", relay.async_rtsp)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        url = f"ws://127.0.0.1:{runner.addresses[0][1]}/camera"
        async with (
            ClientSession() as client,
            asyncio.timeout(5),
            client.ws_connect(url, protocols=("binary",)) as socket,
        ):
            assert await socket.receive_bytes() == b"first"
            await idle.wait()
            if recovers:
                resume.set()
                assert await socket.receive_bytes() == b"resumed"
                assert codes[:2] == ["rtsp_input_idle", "rtsp_input_resumed"]
            else:
                await socket.receive()
                assert codes == ["rtsp_input_idle", "rtsp_input_timeout"]
            assert accepted == 1
    finally:
        resume.set()
        await relay.async_close()
        await runner.cleanup()
        origin.close()
        await origin.wait_closed()


@pytest.mark.enable_socket
async def test_talk_redial_waits_for_the_previous_rtsp_socket() -> None:
    """A go2rtc backchannel redial can overlap cleanup, but never camera sockets."""
    active = 0
    peak = 0

    async def camera(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        nonlocal active, peak
        active += 1
        peak = max(active, peak)
        try:
            writer.write(b"camera ready")
            await writer.drain()
            await reader.read()
        finally:
            active -= 1
            writer.close()
            await writer.wait_closed()

    origin = await asyncio.start_server(camera, "127.0.0.1", 0)
    port = origin.sockets[0].getsockname()[1]
    relay = relay_input.CameraRelayInput(urlsplit(f"rtsp://127.0.0.1:{port}/origin"))

    async def handle(request: web.Request) -> web.StreamResponse:
        return await relay.async_rtsp(request, allow_handoff=True)

    app = web.Application()
    app.router.add_get("/camera", handle)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        url = f"ws://127.0.0.1:{runner.addresses[0][1]}/camera"
        async with ClientSession() as client, asyncio.timeout(5):
            async with client.ws_connect(url, protocols=("binary",)) as first:
                assert await first.receive_bytes() == b"camera ready"
                redial = asyncio.ensure_future(
                    client.ws_connect(url, protocols=("binary",))
                )
                await asyncio.sleep(0.02)
                assert not redial.done()
                assert active == 1
                await first.close()
                second = await redial
                async with second:
                    assert await second.receive_bytes() == b"camera ready"
                    assert peak == 1
    finally:
        await relay.async_close()
        await runner.cleanup()
        origin.close()
        await origin.wait_closed()


@pytest.mark.enable_socket
async def test_different_protocols_share_camera_connection_slot() -> None:
    """An HTTP-FLV request cannot open a second connection during RTMP playback."""
    release = asyncio.Event()
    origin_requested = asyncio.Event()

    async def stream(request: web.Request) -> web.StreamResponse:
        origin_requested.set()
        response = web.StreamResponse()
        await response.prepare(request)
        await response.write(b"FLVsource")
        await release.wait()
        return response

    async def rtmp_camera(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        try:
            data = await reader.readexactly(4)
            writer.write(data)
            await writer.drain()
            await reader.read()
        finally:
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()

    origin_app = web.Application()
    origin_app.router.add_get("/live.flv", stream)
    origin_runner = web.AppRunner(origin_app, access_log=None)
    await origin_runner.setup()
    await web.TCPSite(origin_runner, "127.0.0.1", 0).start()
    origin_port = origin_runner.addresses[0][1]
    origin_rtmp = await asyncio.start_server(rtmp_camera, "127.0.0.1", 0)
    origin_rtmp_port = origin_rtmp.sockets[0].getsockname()[1]
    slot = relay_input.CameraInputSlot()
    rtmp = relay_input.CameraRelayInput(
        urlsplit(f"rtmp://127.0.0.1:{origin_rtmp_port}/live"), slot
    )
    flv = relay_input.CameraRelayInput(
        urlsplit(f"http://127.0.0.1:{origin_port}/live.flv"), slot
    )
    rtmp_port = await rtmp.async_rtmp_port()
    app = web.Application()
    app.router.add_get("/relay", flv.async_flv)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", 0).start()
        url = f"http://127.0.0.1:{runner.addresses[0][1]}/relay"
        async with ClientSession() as client, asyncio.timeout(5):
            reader, writer = await asyncio.open_connection("127.0.0.1", rtmp_port)
            try:
                writer.write(b"test")
                await writer.drain()
                assert await reader.readexactly(4) == b"test"
                async with client.get(url) as busy:
                    assert busy.status == 503
                    assert not origin_requested.is_set()
                await rtmp.async_close()
            finally:
                writer.close()
                await writer.wait_closed()

            async with client.get(url) as response:
                assert response.status == 200
                assert await response.content.readexactly(9) == b"FLVsource"
                release.set()
                assert await response.read() == b""
    finally:
        release.set()
        await rtmp.async_close()
        await flv.async_close()
        await runner.cleanup()
        await origin_runner.cleanup()
        origin_rtmp.close()
        await origin_rtmp.wait_closed()


async def test_go2rtc_alias_waits_for_input_modules_and_registers_once() -> None:
    """Concurrent preparations reuse the same producer during go2rtc startup."""
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    from custom_components.camera_optics.providers.home_assistant.managed_live import (
        _ManagedStream,
    )

    names: set[str] = set()

    async def add(name: str, sources: list[str]) -> None:
        assert sources[0] == "rtmp://127.0.0.1/test"
        names.add(name)

    rest = SimpleNamespace(
        schemes=SimpleNamespace(
            list=AsyncMock(side_effect=[set(), {"ffmpeg", "rtmp"}])
        ),
        streams=SimpleNamespace(
            list=AsyncMock(side_effect=lambda: names.copy()),
            add=AsyncMock(side_effect=add),
        ),
    )
    stream = _ManagedStream(
        provider=SimpleNamespace(_rest_client=rest),
        name="camera_test",
        lock=asyncio.Lock(),
        signaling=SimpleNamespace(),
        producer_url="rtmp://127.0.0.1/test",
        input=relay_input.CameraRelayInput(urlsplit("rtmp://127.0.0.1/test")),
    )
    await asyncio.gather(
        stream.async_ensure_registered(), stream.async_ensure_registered()
    )
    rest.streams.add.assert_awaited_once()
    assert rest.schemes.list.await_count == 2


@pytest.mark.parametrize("media", ["bundled live", "unbundled live", "talk"])
async def test_shared_relay_signals_early_candidates_on_bundle_transport(
    media: str,
) -> None:
    """Move early live ICE candidates to trickle signaling on the same socket."""
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, Mock, call

    from webrtc_models import RTCIceCandidateInit

    from custom_components.camera_optics.providers.home_assistant.managed_live import (
        _SignalingSession,
    )

    audio = "m=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\n"
    video = "m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=mid:1\r\n"
    sdp = "v=0\r\n"
    if media == "bundled live":
        sdp += "a=group:BUNDLE 0 1\r\n"
    sdp += audio
    if media != "talk":
        sdp += video
    early = "candidate:1 1 udp 2113937151 192.0.2.1 10001 typ host"
    pending = "candidate:2 1 udp 2113937151 192.0.2.1 10002 typ host"
    later = "candidate:3 1 udp 2113937151 192.0.2.1 10003 typ host"
    offer = sdp + f"a={early}\r\n"

    socket = Mock(send=AsyncMock(), close=AsyncMock(), connected=True)
    signaling = Mock(Go2RtcWsClient=Mock(return_value=socket))
    relay = Mock(signaling=signaling, name="shared_camera")
    configuration = SimpleNamespace(configuration=SimpleNamespace(ice_servers=[]))
    camera = Mock(
        async_get_webrtc_client_configuration=Mock(return_value=configuration)
    )
    session = _SignalingSession(camera, relay, Mock())

    await session.async_add_candidate(RTCIceCandidateInit(pending))
    await session.async_start(offer)
    await session.async_add_candidate(RTCIceCandidateInit(later))
    await session.async_close()

    bundled = media == "bundled live"
    signaling.WebRTCOffer.assert_called_once_with(sdp if bundled else offer, [])
    assert signaling.WebRTCCandidate.call_args_list == [
        call(candidate) for candidate in ([early] if bundled else []) + [pending, later]
    ]
    assert socket.send.await_args_list == [
        call(signaling.WebRTCOffer.return_value),
        *[call(signaling.WebRTCCandidate.return_value)] * (3 if bundled else 2),
    ]


@pytest.mark.parametrize("candidates", [[], ["192.168.50.10", "100.64.0.10"]])
@pytest.mark.parametrize("talk", [False, True], ids=["live", "talk"])
async def test_shared_relay_trickles_configured_tcp_candidate(
    candidates: list[str], talk: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Live and talk peers both receive the configured candidate after the answer."""
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, Mock, call

    from webrtc_models import RTCIceCandidateInit

    from custom_components.camera_optics.providers.home_assistant.managed_live import (
        HomeAssistantLiveRelay,
    )

    class Answer:
        sdp = "v=0\r\n"

    socket = Mock(send=AsyncMock(), close=AsyncMock())
    stream = Mock(
        backchannel=True,
        consumers=2,
        signaling=SimpleNamespace(
            Go2RtcWsClient=Mock(return_value=socket),
            WebRTCOffer=Mock(),
            WebRTCAnswer=Answer,
        ),
    )
    relay = HomeAssistantLiveRelay(Mock(), get_candidates=lambda: candidates)
    monkeypatch.setattr(relay, "_async_get_stream", AsyncMock(return_value=stream))
    send_event = Mock()
    session = await relay.async_prepare_signaling(Mock(), send_event, talk=talk)
    assert session is not None
    await session.async_start("v=0\r\n")
    callback = socket.subscribe.call_args.args[0]
    callback(Answer())

    expected = [call({"type": "answer", "answer": Answer.sdp})]
    for index, address in enumerate(candidates):
        candidate = (
            f"candidate:{4242 + index} 1 tcp {1518280447 - index} "
            f"{address} 18555 typ host tcptype passive"
        )
        expected.append(
            call(
                {
                    "type": "candidate",
                    "candidate": RTCIceCandidateInit(candidate).to_dict(),
                }
            )
        )
    assert send_event.call_args_list == expected
    await session.async_close()
