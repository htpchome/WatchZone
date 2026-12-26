"""Tests for provider-resolved live WebRTC signaling."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.exceptions import HomeAssistantError
from webrtc_models import RTCIceCandidateInit
from yarl import URL

from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.live import (
    CreatedLiveSignalingSession,
    HomeAssistantLiveSignalingSession,
    LiveSignalingService,
    _OwnedSession,
)
from custom_components.camera_optics.providers.frigate.hls import (
    async_prepare_hls_endpoint,
)
from custom_components.camera_optics.providers.frigate.live import (
    FrigateLiveSignalingSession,
    async_prepare_session,
)
from custom_components.camera_optics.providers.frigate.source import (
    FrigateLiveSourceProvider,
    FrigateSource,
    _camera_name,
    _stream_name,
    async_resolve_source,
)
from custom_components.camera_optics.providers.live import ProviderPreparationError
from custom_components.camera_optics.providers.live_connection import LiveSourceOption


async def test_frigate_source_picker_lists_only_mapped_available_substreams() -> None:
    """Discovery intersects the camera's configured mappings with go2rtc."""
    entry = SimpleNamespace(entry_id="entry-home")
    source = FrigateSource(
        base_url="http://frigate:5000",
        camera_name="front",
        client=Mock(validate_ssl=True, get_auth_headers=AsyncMock(return_value={})),
        config_entry=entry,  # type: ignore[arg-type]
        frigate_instance_id="frigate",
        stream_name="front",
    )
    hass = SimpleNamespace(
        data={
            "frigate": {
                "entry-home": {
                    "config": {
                        "cameras": {
                            "front": {
                                "live": {
                                    "streams": {
                                        "Main Stream": "front",
                                        "Mobile": "mobile",
                                        "Sub Stream": "front_sub",
                                        "Offline": "offline",
                                    }
                                }
                            },
                            "front_garage": {
                                "live": {"streams": {"Main Stream": "front_garage"}}
                            },
                        }
                    }
                }
            }
        }
    )

    response = Mock(
        status=200,
        json=AsyncMock(
            return_value=dict.fromkeys(
                ("front", "front_sub", "front_garage", "front_audio", "mobile")
            )
        ),
    )
    request = AsyncMock()
    request.__aenter__.return_value = response
    session = Mock(get=Mock(return_value=request))

    with (
        patch(
            "custom_components.camera_optics.providers.frigate.source.async_resolve_source",
            AsyncMock(return_value=source),
        ),
        patch(
            "custom_components.camera_optics.providers.frigate.source.async_get_clientsession",
            return_value=session,
        ),
    ):
        options = await FrigateLiveSourceProvider().async_list_sources(
            hass, "camera.front"
        )  # type: ignore[arg-type]

    assert options == (
        LiveSourceOption(key="mobile", label="Mobile"),
        LiveSourceOption(key="front_sub", label="Sub Stream"),
    )


class _FakeHass:
    """Small task-owning Home Assistant stand-in."""

    def async_create_task(self, coroutine: object, name: str) -> asyncio.Task[None]:
        del name
        return asyncio.create_task(coroutine)  # type: ignore[arg-type]


class _FakeMessage:
    def __init__(self, payload: dict[str, object]) -> None:
        self._payload = payload

    def as_dict(self) -> dict[str, object]:
        return self._payload


async def test_frigate_hls_uses_validated_camera_stream_worker() -> None:
    """Frigate HLS is issued only after provider and HA permission validation."""
    stream = SimpleNamespace(
        add_provider=Mock(),
        start=AsyncMock(),
        endpoint_url=Mock(return_value="/api/hls/token/master_playlist.m3u8"),
    )
    camera = SimpleNamespace(async_create_stream=AsyncMock(return_value=stream))
    hass = SimpleNamespace()

    with (
        patch(
            "custom_components.camera_optics.providers.frigate.hls.async_resolve_source",
            new=AsyncMock(),
        ) as resolve_source,
        patch(
            "custom_components.camera_optics.providers.frigate.hls._camera",
            return_value=camera,
        ),
    ):
        endpoint = await async_prepare_hls_endpoint(hass, "camera.front")

    resolve_source.assert_awaited_once_with(hass, "camera.front")
    stream.add_provider.assert_called_once_with("hls")
    stream.start.assert_awaited_once()
    assert endpoint == "/api/hls/token/master_playlist.m3u8"


async def test_selected_frigate_hls_never_falls_back_to_main_stream() -> None:
    """An unavailable selected source must not present the main camera as selected."""
    source = SimpleNamespace(stream_source=None)
    camera = SimpleNamespace(async_create_stream=AsyncMock())
    with (
        patch(
            "custom_components.camera_optics.providers.frigate.hls.async_resolve_source",
            new=AsyncMock(return_value=source),
        ),
        patch(
            "custom_components.camera_optics.providers.frigate.hls._camera",
            return_value=camera,
        ),
        pytest.raises(HomeAssistantError, match="Selected Frigate stream"),
    ):
        await async_prepare_hls_endpoint(
            SimpleNamespace(),  # type: ignore[arg-type]
            "camera.front",
            "front_sub",
        )

    camera.async_create_stream.assert_not_awaited()


async def test_replacement_signaling_waits_for_prior_cleanup() -> None:
    """A retry cannot overlap its predecessor's backend signaling session."""
    close_started = asyncio.Event()
    allow_close = asyncio.Event()

    async def close_session() -> None:
        close_started.set()
        await allow_close.wait()

    session = SimpleNamespace(async_close=close_session)
    service = LiveSignalingService(  # type: ignore[arg-type]
        _FakeHass(), ProviderRegistry()
    )
    service._sessions["session-1"] = _OwnedSession(  # noqa: SLF001
        "owner",
        "camera.porch",
        "live",
        session,  # type: ignore[arg-type]
    )

    service.close("session-1")
    await close_started.wait()
    replacement = asyncio.create_task(
        service._async_wait_for_closing("owner", "camera.porch")  # noqa: SLF001
    )
    await asyncio.sleep(0)
    assert replacement.done() is False

    allow_close.set()
    await replacement


async def test_standard_home_assistant_session_delegates_public_contract() -> None:
    """The generic fallback uses one HA camera session without provider knowledge."""
    camera = SimpleNamespace(
        async_handle_async_webrtc_offer=AsyncMock(),
        async_on_webrtc_candidate=AsyncMock(),
        close_webrtc_session=Mock(),
    )
    events: list[dict[str, object]] = []
    session = HomeAssistantLiveSignalingSession(
        camera,  # type: ignore[arg-type]
        "session-1",
        events.append,
    )
    assert session.signaling_path == "home_assistant:standard"

    await session.async_start("offer")
    callback = camera.async_handle_async_webrtc_offer.await_args.args[2]
    callback(_FakeMessage({"type": "answer", "answer": "answer"}))
    candidate = RTCIceCandidateInit.from_dict({"candidate": "candidate:browser"})
    await session.async_add_candidate(candidate)
    await session.async_close()

    camera.async_handle_async_webrtc_offer.assert_awaited_once_with(
        "offer", "session-1", callback
    )
    camera.async_on_webrtc_candidate.assert_awaited_once_with("session-1", candidate)
    camera.close_webrtc_session.assert_called_once_with("session-1")
    assert events == [{"type": "answer", "answer": "answer"}]


async def test_provider_resolver_loads_the_entity_owner_dynamically() -> None:
    """A future provider registers capabilities without joining the core package."""
    registry = SimpleNamespace(
        async_get=Mock(return_value=SimpleNamespace(platform="motioneye"))
    )
    provider_session = Mock()
    factory = AsyncMock(return_value=provider_session)
    module = SimpleNamespace(async_prepare_session=factory)
    hass = SimpleNamespace()
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="motioneye-addon",
            entity_platforms=frozenset({"motioneye"}),
            live_signaling=module,
        )
    )
    service = LiveSignalingService(  # type: ignore[arg-type]
        hass,
        providers,
    )

    with (
        patch(
            "custom_components.camera_optics.features.live.er.async_get",
            return_value=registry,
        ),
    ):
        resolved, fallback_reason = (  # noqa: SLF001
            await service._async_prepare_provider_session(
                Mock(), "camera.garden", Mock()
            )
        )

    factory.assert_awaited_once()
    assert resolved is provider_session
    assert fallback_reason is None


async def test_home_assistant_keeps_entity_trickle_ice_acceleration() -> None:
    """HA selection may accelerate signaling without becoming Frigate mode."""
    from homeassistant.components.camera.const import StreamType

    provider_session = SimpleNamespace(signaling_path="frigate:trickle_ice")
    factory = AsyncMock(return_value=provider_session)
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="home_assistant",
            entity_platforms=frozenset(),
            entity_signaling_acceleration=True,
            live_source=Mock(),
        )
    )
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate_go2rtc",
            entity_platforms=frozenset({"frigate"}),
            live_signaling=SimpleNamespace(async_prepare_session=factory),
        )
    )
    camera = SimpleNamespace(
        camera_capabilities=SimpleNamespace(frontend_stream_types={StreamType.WEB_RTC})
    )
    service = LiveSignalingService(SimpleNamespace(), providers)  # type: ignore[arg-type]

    with (
        patch(
            "homeassistant.components.camera.helper.get_camera_from_entity_id",
            return_value=camera,
        ),
        patch(
            "custom_components.camera_optics.features.live.er.async_get",
            return_value=SimpleNamespace(
                async_get=Mock(return_value=SimpleNamespace(platform="frigate"))
            ),
        ),
    ):
        created = await service.async_create(
            "owner",
            "camera.porch",
            Mock(),
            connection_provider_id="home_assistant",
        )

    assert created.signaling_path == "frigate:trickle_ice"
    assert created.fallback_reason is None
    factory.assert_awaited_once()


@pytest.mark.parametrize("purpose", ["talk", "talk_probe"])
async def test_home_assistant_talk_uses_the_shared_input(purpose: str) -> None:
    """Talk must never use native signaling after a managed relay failure."""
    from homeassistant.components.camera.const import StreamType

    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="home_assistant",
            entity_platforms=frozenset(),
            entity_signaling_acceleration=True,
            live_source=Mock(),
        )
    )
    camera = SimpleNamespace(
        camera_capabilities=SimpleNamespace(frontend_stream_types={StreamType.WEB_RTC}),
        async_handle_async_webrtc_offer=AsyncMock(),
    )
    session = SimpleNamespace(signaling_path="home_assistant:shared_input")
    prepare = AsyncMock(side_effect=[session, HomeAssistantError("Relay unavailable")])
    service = LiveSignalingService(
        SimpleNamespace(),
        providers,
        prepare_relay_signaling=prepare,  # type: ignore[arg-type]
    )
    send_event = Mock()
    with patch(
        "homeassistant.components.camera.helper.get_camera_from_entity_id",
        return_value=camera,
    ):
        created = await service.async_create(
            "owner",
            "camera.porch",
            send_event,
            connection_provider_id="home_assistant",
            force_standard=True,
            purpose=purpose,
        )
        assert created.signaling_path == "home_assistant:shared_input"
        prepare.assert_awaited_once_with(camera, send_event, True)

        with pytest.raises(HomeAssistantError, match="Relay unavailable"):
            await service.async_create(
                "owner",
                "camera.porch",
                send_event,
                connection_provider_id="home_assistant",
                force_standard=True,
                purpose=purpose,
            )

    camera.async_handle_async_webrtc_offer.assert_not_called()


async def test_talk_resolver_uses_the_registered_talk_capability() -> None:
    """Talk resolution is separate from live and remains provider-neutral."""
    registry = SimpleNamespace(
        async_get=Mock(return_value=SimpleNamespace(platform="motioneye"))
    )
    live_factory = AsyncMock()
    talk_session = Mock()
    talk_factory = AsyncMock(return_value=talk_session)
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="motioneye-addon",
            entity_platforms=frozenset({"motioneye"}),
            live_signaling=SimpleNamespace(async_prepare_session=live_factory),
            talk_signaling=SimpleNamespace(async_prepare_session=talk_factory),
        )
    )
    service = LiveSignalingService(SimpleNamespace(), providers)  # type: ignore[arg-type]

    with patch(
        "custom_components.camera_optics.features.live.er.async_get",
        return_value=registry,
    ):
        resolved, fallback_reason = (  # noqa: SLF001
            await service._async_prepare_provider_session(
                Mock(), "camera.garden", Mock(), purpose="talk"
            )
        )

    talk_factory.assert_awaited_once()
    live_factory.assert_not_awaited()
    assert resolved is talk_session
    assert fallback_reason is None


async def test_explicit_frigate_connection_uses_only_its_selected_provider() -> None:
    """An explicit Frigate source never falls through to Home Assistant."""
    session = SimpleNamespace()
    factory = AsyncMock(return_value=session)
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate_go2rtc",
            entity_platforms=frozenset({"frigate"}),
            live_signaling=SimpleNamespace(async_prepare_session=factory),
        )
    )
    service = LiveSignalingService(SimpleNamespace(), providers)  # type: ignore[arg-type]

    resolved = await service._async_prepare_explicit_provider_session(  # noqa: SLF001
        "frigate_go2rtc", Mock(), "camera.workshop", Mock(), "live"
    )

    assert resolved is session
    factory.assert_awaited_once()


async def test_frigate_capability_uses_public_camera_identity_for_go2rtc() -> None:
    """A custom RTSP source falls back to Frigate's public camera identity."""
    registry = SimpleNamespace(
        async_get=Mock(
            return_value=SimpleNamespace(
                platform="frigate", config_entry_id="frigate-entry"
            )
        )
    )
    config_entry = SimpleNamespace(
        entry_id="frigate-entry", data={"url": "http://frigate:5000"}
    )
    websocket = AsyncMock()
    websession = SimpleNamespace(ws_connect=AsyncMock(return_value=websocket))
    client = SimpleNamespace(
        validate_ssl=False,
        get_auth_headers=AsyncMock(return_value={"Authorization": "Bearer token"}),
    )
    frigate_module = SimpleNamespace(
        get_client_for_config_entry=Mock(return_value=client),
        get_frigate_instance_id_for_config_entry=Mock(return_value="frigate"),
    )
    hass = SimpleNamespace(
        data={
            "frigate": {
                "frigate-entry": {
                    "config": {
                        "cameras": {
                            "porch": {"live": {"streams": {"Sub Stream": "porch_sub"}}}
                        }
                    }
                }
            }
        },
        config_entries=SimpleNamespace(async_get_entry=Mock(return_value=config_entry)),
        states={"camera.porch": SimpleNamespace(attributes={"camera_name": "porch"})},
    )
    camera = SimpleNamespace(
        stream_source=AsyncMock(return_value="rtsp://custom-stream-host:8554/porch")
    )

    with (
        patch(
            "custom_components.camera_optics.providers.frigate.source.er.async_get",
            return_value=registry,
        ),
        patch(
            "custom_components.camera_optics.providers.frigate_integration.async_import_module",
            new=AsyncMock(return_value=frigate_module),
        ) as import_frigate,
        patch(
            "custom_components.camera_optics.providers.frigate.live.async_get_clientsession",
            return_value=websession,
        ),
    ):
        session = await async_prepare_session(
            hass,  # type: ignore[arg-type]
            camera,  # type: ignore[arg-type]
            "camera.porch",
            Mock(),
            "porch_sub",
        )

    assert isinstance(session, FrigateLiveSignalingSession)
    assert session.signaling_path == "frigate:trickle_ice"
    import_frigate.assert_awaited_once_with(hass, "custom_components.frigate.views")
    websession.ws_connect.assert_awaited_once_with(
        URL("http://frigate:5000/live/webrtc/api/ws?src=porch_sub"),
        headers={"Authorization": "Bearer token"},
        ssl=False,
    )


async def test_frigate_sources_are_scoped_to_their_owning_instance() -> None:
    """Identical stream names on separate Frigate entries never collide."""
    entries = {
        "entry-home": SimpleNamespace(
            entry_id="entry-home", data={"url": "http://frigate-home:5000"}
        ),
        "entry-workshop": SimpleNamespace(
            entry_id="entry-workshop",
            data={"url": "http://frigate-workshop:5000"},
        ),
    }
    registry = SimpleNamespace(
        async_get=lambda entity_id: SimpleNamespace(
            platform="frigate",
            config_entry_id=(
                "entry-home" if entity_id == "camera.home" else "entry-workshop"
            ),
        )
    )
    hass = SimpleNamespace(
        data={
            "frigate": {
                "entry-home": {
                    "config": {
                        "cameras": {
                            "front": {"live": {"streams": {"Sub Stream": "front_sub"}}},
                            "front_garage": {
                                "live": {"streams": {"Main Stream": "front_garage"}}
                            },
                        }
                    }
                }
            }
        },
        config_entries=SimpleNamespace(
            async_get_entry=lambda entry_id: entries.get(entry_id)
        ),
        states={
            "camera.home": SimpleNamespace(
                attributes={"camera_name": "front", "client_id": "frigate"}
            ),
            "camera.workshop": SimpleNamespace(
                attributes={
                    "camera_name": "front",
                    "client_id": "myWorkshop",
                }
            ),
        },
    )
    client = SimpleNamespace(validate_ssl=True, get_auth_headers=AsyncMock())
    module = SimpleNamespace(
        get_client_for_config_entry=Mock(return_value=client),
        get_frigate_instance_id_for_config_entry=Mock(
            side_effect=lambda _hass, entry: (
                "frigate" if entry.entry_id == "entry-home" else "myWorkshop"
            )
        ),
    )
    cameras = {
        entity_id: SimpleNamespace(
            stream_source=AsyncMock(return_value=f"rtsp://{host}:8554/front")
        )
        for entity_id, host in (
            ("camera.home", "frigate-home"),
            ("camera.workshop", "frigate-workshop"),
        )
    }
    with (
        patch(
            "custom_components.camera_optics.providers.frigate.source.er.async_get",
            return_value=registry,
        ),
        patch(
            "custom_components.camera_optics.providers.frigate_integration.async_import_module",
            new=AsyncMock(return_value=module),
        ),
    ):
        home = await async_resolve_source(
            hass,
            "camera.home",
            cameras["camera.home"],  # type: ignore[arg-type]
        )
        workshop = await async_resolve_source(
            hass,
            "camera.workshop",
            cameras["camera.workshop"],  # type: ignore[arg-type]
        )
        home_substream = await async_resolve_source(
            hass,
            "camera.home",
            cameras["camera.home"],  # type: ignore[arg-type]
            "front_sub",
        )
        with pytest.raises(
            ProviderPreparationError, match="frigate_stream_unavailable"
        ):
            await async_resolve_source(
                hass, "camera.home", cameras["camera.home"], "front_garage"
            )
        with pytest.raises(
            ProviderPreparationError, match="frigate_stream_unavailable"
        ):
            await async_resolve_source(
                hass, "camera.workshop", cameras["camera.workshop"], "front_sub"
            )

    assert home.frigate_instance_id == "frigate"
    assert workshop.frigate_instance_id == "myWorkshop"
    assert home.stream_name == workshop.stream_name == "front"
    assert home.source_id != workshop.source_id
    assert home_substream.stream_name == "front_sub"
    assert home_substream.stream_source == "rtsp://frigate-home:8554/front_sub"
    assert home_substream.source_id != home.source_id


async def test_frigate_source_identity_survives_camera_suspension() -> None:
    """Suspension blocks playback without making go2rtc unconfigurable."""
    entry = SimpleNamespace(entry_id="entry-home", data={"url": "http://frigate:5000"})
    registry = SimpleNamespace(
        async_get=lambda _entity_id: SimpleNamespace(
            platform="frigate", config_entry_id="entry-home"
        )
    )
    hass = SimpleNamespace(
        config_entries=SimpleNamespace(async_get_entry=lambda _entry_id: entry),
        states={
            "camera.deck": SimpleNamespace(
                attributes={"camera_name": "deck", "client_id": "frigate"}
            )
        },
    )
    client = SimpleNamespace(validate_ssl=True, get_auth_headers=AsyncMock())
    module = SimpleNamespace(
        get_client_for_config_entry=Mock(return_value=client),
        get_frigate_instance_id_for_config_entry=Mock(return_value="frigate"),
    )
    camera = SimpleNamespace(
        stream_source=AsyncMock(side_effect=HomeAssistantError("Camera is off"))
    )

    with (
        patch(
            "custom_components.camera_optics.providers.frigate.source.er.async_get",
            return_value=registry,
        ),
        patch(
            "custom_components.camera_optics.providers.frigate_integration.async_import_module",
            new=AsyncMock(return_value=module),
        ),
    ):
        source = await async_resolve_source(
            hass,
            "camera.deck",
            camera,  # type: ignore[arg-type]
        )

    assert source.stream_name == "deck"
    assert source.source_id == "frigate_go2rtc:entry-home:deck"


def test_frigate_stream_name_requires_its_go2rtc_source() -> None:
    """Custom RTSP sources do not get silently treated as Frigate go2rtc."""
    frigate_url = "http://frigate:5000"
    assert _stream_name("rtsp://frigate:8554/front_door", frigate_url) == "front_door"
    assert _stream_name("rtsp://another-server:8554/front_door", frigate_url) is None
    assert _stream_name("rtsp://frigate:554/front_door", frigate_url) is None
    assert _stream_name(None, frigate_url) is None


def test_frigate_camera_name_uses_its_public_entity_attribute() -> None:
    """Valid Frigate entities provide a canonical fallback stream identity."""
    hass = SimpleNamespace(
        states={"camera.porch": SimpleNamespace(attributes={"camera_name": " porch "})}
    )

    assert _camera_name(hass, "camera.porch") == "porch"  # type: ignore[arg-type]
    assert _camera_name(hass, "camera.missing") is None  # type: ignore[arg-type]


async def test_signaling_capacity_covers_preparation_and_cleanup(monkeypatch) -> None:
    """An occupied slot is released only after the provider finishes closing."""
    from homeassistant.components.camera.const import StreamType

    from custom_components.camera_optics.features import live

    monkeypatch.setattr(live, "_MAX_SESSIONS_PER_CONNECTION", 1)
    preparing = asyncio.Event()
    allow_prepare = asyncio.Event()
    closing = asyncio.Event()
    allow_close = asyncio.Event()

    async def prepare(*_args):
        preparing.set()
        await allow_prepare.wait()
        return session

    async def close():
        closing.set()
        await allow_close.wait()

    session = SimpleNamespace(signaling_path="test", async_close=close)
    providers = Mock(entity_signaling_acceleration=Mock(return_value=True))
    camera = SimpleNamespace(
        camera_capabilities=SimpleNamespace(frontend_stream_types={StreamType.WEB_RTC})
    )
    service = LiveSignalingService(
        _FakeHass(), providers, prepare_relay_signaling=prepare
    )

    async def create(entity_id: str):
        return await service.async_create(
            "owner",
            entity_id,
            Mock(),
            connection_provider_id="home_assistant",
            force_standard=True,
        )

    with patch(
        "homeassistant.components.camera.helper.get_camera_from_entity_id",
        return_value=camera,
    ):
        initial = asyncio.create_task(create("camera.front"))
        await preparing.wait()
        with pytest.raises(HomeAssistantError, match="at capacity"):
            await create("camera.back")
        initial.cancel()
        with pytest.raises(asyncio.CancelledError):
            await initial

        allow_prepare.set()
        created = await create("camera.front")

        service.close(created.session_id)
        await closing.wait()
        with pytest.raises(HomeAssistantError, match="at capacity"):
            await create("camera.back")
        allow_close.set()
        await service._async_wait_for_closing("owner", "camera.front")
        await create("camera.back")

    await service.async_close()


@pytest.mark.parametrize("purpose", ["live", "talk"])
async def test_signaling_disconnect_cancels_pending_preparation(purpose: str) -> None:
    from custom_components.camera_optics.api.webrtc import async_open_offer

    preparing = asyncio.Event()

    async def prepare(*_args, **_kwargs):
        preparing.set()
        await asyncio.Future()

    connection = SimpleNamespace(
        user=SimpleNamespace(id="user"), subscriptions={}, send_message=Mock()
    )
    service = SimpleNamespace(async_create=prepare, close=Mock())
    runtime = SimpleNamespace(
        live_connection=SimpleNamespace(
            async_talk_capability=AsyncMock(return_value=True)
        ),
        live_signaling=service,
    )
    offer = asyncio.create_task(
        async_open_offer(
            connection,
            {
                "id": 1,
                "provider": "home_assistant",
                "entity_id": "camera.front",
                "offer": "offer",
            },
            runtime,
            purpose=purpose,
        )
    )
    await preparing.wait()
    for unsubscribe in connection.subscriptions.values():
        unsubscribe()
    connection.subscriptions.clear()

    with pytest.raises(asyncio.CancelledError):
        await offer
    connection.send_message.assert_not_called()


@pytest.mark.parametrize("outcome", ["answer", "silence", "failure"])
async def test_signaling_offer_cleanup(monkeypatch, outcome: str) -> None:
    from custom_components.camera_optics.api import webrtc

    closed = asyncio.Event()
    received_signal = None

    async def prepare(_owner, _entity, send_event, **_kwargs):
        nonlocal received_signal
        received_signal = send_event
        return CreatedLiveSignalingSession("session", "test", None)

    async def start(*_args):
        if outcome == "answer":
            assert received_signal is not None
            received_signal({"type": "answer", "answer": "answer"})
        if outcome == "failure":
            raise HomeAssistantError("Provider startup failed")

    monkeypatch.setattr(webrtc, "_OFFER_TIMEOUT", 0.01)
    connection = SimpleNamespace(
        user=SimpleNamespace(id="user"), subscriptions={}, send_message=Mock()
    )
    close = Mock(side_effect=lambda _session_id: closed.set())
    runtime = SimpleNamespace(
        live_signaling=SimpleNamespace(
            async_create=prepare, async_start=start, close=close
        )
    )
    await webrtc.async_open_offer(
        connection,
        {
            "id": 1,
            "provider": "home_assistant",
            "entity_id": "camera.front",
            "offer": "offer",
        },
        runtime,
        purpose="live",
    )

    if outcome == "answer":
        with pytest.raises(TimeoutError):
            await asyncio.wait_for(closed.wait(), 0.05)
        connection.subscriptions.pop(1)()
    else:
        await asyncio.wait_for(closed.wait(), 1)
        assert not connection.subscriptions
        assert connection.send_message.call_args.args[0]["event"]["type"] == "error"
    close.assert_called_once_with("session")


async def test_signaling_shutdown_cancels_start_before_closing_provider() -> None:
    """A provider cannot finish opening after integration shutdown closes it."""
    starting = asyncio.Event()
    start_cancelled = asyncio.Event()

    async def start(_offer: str) -> None:
        starting.set()
        try:
            await asyncio.Future()
        finally:
            start_cancelled.set()

    async def close() -> None:
        assert start_cancelled.is_set()

    session = SimpleNamespace(
        async_start=start, async_close=AsyncMock(side_effect=close)
    )
    service = LiveSignalingService(_FakeHass(), ProviderRegistry())
    service._sessions["session"] = _OwnedSession(
        "owner", "camera.front", "live", session
    )
    offer = asyncio.create_task(service.async_start("session", "offer"))
    await starting.wait()

    await service.async_close()

    assert offer.cancelled()
    session.async_close.assert_awaited_once()
