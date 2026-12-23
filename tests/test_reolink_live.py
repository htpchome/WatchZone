"""Regression coverage for the Home Assistant managed go2rtc bridge."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from webrtc_models import RTCIceCandidateInit

from custom_components.camera_optics.providers.reolink.live import (
    _ManagedStream,
    _SignalingSession,
)


async def test_hls_and_webrtc_register_one_source_and_drain_early_ice() -> None:
    """Concurrent transports cannot replace each other's go2rtc producer."""
    alias = "reolink_camera_sub"
    aliases: dict[str, object] = {}

    async def register(_camera: object) -> None:
        await asyncio.sleep(0)
        aliases[alias] = object()

    socket = SimpleNamespace(send=AsyncMock(), subscribe=Mock(), close=AsyncMock())
    provider = SimpleNamespace(
        _rest_client=SimpleNamespace(
            streams=SimpleNamespace(list=AsyncMock(side_effect=lambda: aliases.copy()))
        ),
        _update_stream_source=AsyncMock(side_effect=register),
        _session=object(),
        _url="http://managed",
    )
    client = SimpleNamespace(
        Go2RtcWsClient=Mock(return_value=socket),
        WebRTCOffer=Mock(),
        WebRTCCandidate=Mock(),
    )
    camera = Mock()
    config = camera.async_get_webrtc_client_configuration.return_value
    ice_servers = config.configuration.ice_servers
    relay = _ManagedStream(provider, alias, asyncio.Lock(), client)
    webrtc = _SignalingSession(camera, relay, Mock())
    await webrtc.async_add_candidate(RTCIceCandidateInit("early candidate"))
    await asyncio.gather(
        relay.async_ensure_registered(camera), webrtc.async_start("offer")
    )

    provider._update_stream_source.assert_awaited_once_with(camera)
    assert relay.rtsp_url == f"rtsp://127.0.0.1:18554/{alias}"
    client.Go2RtcWsClient.assert_called_once_with(
        provider._session, provider._url, source=alias
    )
    client.WebRTCOffer.assert_called_once_with("offer", ice_servers)
    client.WebRTCCandidate.assert_called_once_with("early candidate")
    assert [call.args[0] for call in socket.send.await_args_list] == [
        client.WebRTCOffer.return_value,
        client.WebRTCCandidate.return_value,
    ]

    await webrtc.async_close()
    await webrtc.async_close()
    socket.close.assert_awaited_once()

    aliases.clear()
    await relay.async_ensure_registered(camera)
    assert provider._update_stream_source.await_count == 2


async def test_close_waits_for_go2rtc_socket_open_and_discards_late_ice() -> None:
    """An aborted browser can't leave a go2rtc socket open after cleanup."""
    opening = asyncio.Event()
    continue_open = asyncio.Event()

    async def send(_offer: object) -> None:
        opening.set()
        await continue_open.wait()

    socket = SimpleNamespace(
        send=AsyncMock(side_effect=send),
        subscribe=Mock(),
        close=AsyncMock(),
        connected=True,
    )
    provider = SimpleNamespace(
        _rest_client=SimpleNamespace(
            streams=SimpleNamespace(list=AsyncMock(return_value={"reolink_fluent": {}}))
        ),
        _session=object(),
        _url="http://managed",
    )
    client = SimpleNamespace(
        Go2RtcWsClient=Mock(return_value=socket), WebRTCOffer=Mock()
    )
    relay = _ManagedStream(provider, "reolink_fluent", asyncio.Lock(), client)
    session = _SignalingSession(Mock(), relay, Mock())

    start = asyncio.create_task(session.async_start("offer"))
    await opening.wait()
    close = asyncio.create_task(session.async_close())
    await asyncio.sleep(0)
    socket.close.assert_not_awaited()

    continue_open.set()
    await asyncio.gather(start, close)
    await session.async_add_candidate(RTCIceCandidateInit("late candidate"))
    socket.close.assert_awaited_once()
    socket.send.assert_awaited_once()
