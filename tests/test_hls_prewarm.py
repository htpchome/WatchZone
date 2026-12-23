"""Tests for explicitly selected Home Assistant HLS pre-warming."""

import sys
from datetime import timedelta
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util

from custom_components.camera_optics.const import MAX_HLS_PREWARM_CAMERAS
from custom_components.camera_optics.features.hls_prewarm import HlsPrewarmService


def _camera(
    *,
    original_preload: bool = False,
    order: list[str] | None = None,
    entity_id: str = "camera.test",
) -> SimpleNamespace:
    settings = SimpleNamespace(preload_stream=original_preload)
    output = SimpleNamespace(idle=True, last_segment=None)
    outputs: dict[str, SimpleNamespace] = {}

    def add_provider(name: str) -> SimpleNamespace:
        return outputs.setdefault(name, output)

    async def start() -> None:
        if order is not None:
            order.append(entity_id)
        output.last_segment = SimpleNamespace(start_time=dt_util.utcnow())

    stream = SimpleNamespace(
        dynamic_stream_settings=settings,
        add_provider=Mock(side_effect=add_provider),
        outputs=Mock(return_value=outputs),
        remove_provider=AsyncMock(side_effect=lambda provider: outputs.clear()),
        start=AsyncMock(side_effect=start),
    )
    return SimpleNamespace(
        stream=stream,
        async_create_stream=AsyncMock(return_value=stream),
    )


async def test_selected_cameras_warm_sequentially_and_restore(
    hass: HomeAssistant,
) -> None:
    """Selected entities share HA streams and release only owned keepalive."""
    hass.state = CoreState.running
    order: list[str] = []
    first = _camera(order=order, entity_id="camera.first")
    second = _camera(order=order, entity_id="camera.second")
    cameras = {"camera.first": first, "camera.second": second}
    service = HlsPrewarmService(hass)

    with patch.object(service, "_camera", side_effect=cameras.__getitem__):
        await service.async_setup(["camera.first", "camera.second"])
        await hass.async_block_till_done()

    assert order == ["camera.first", "camera.second"]
    assert first.stream.dynamic_stream_settings.preload_stream is True
    assert second.stream.dynamic_stream_settings.preload_stream is True
    assert [status.state for status in service.diagnostics()] == ["warm", "warm"]

    await service.async_close()

    assert first.stream.dynamic_stream_settings.preload_stream is False
    assert second.stream.dynamic_stream_settings.preload_stream is False
    first.stream.remove_provider.assert_awaited_once()
    second.stream.remove_provider.assert_awaited_once()


async def test_ready_requires_fresh_media_and_missing_output_recovers(
    hass: HomeAssistant,
) -> None:
    """A stalled output stays under HA's retry policy; a lost output is rearmed."""
    hass.state = CoreState.running
    camera = _camera()
    publish_segment = camera.stream.start.side_effect
    camera.stream.start.side_effect = None
    service = HlsPrewarmService(hass)

    with patch.object(service, "_camera", return_value=camera):
        await service.async_setup(["camera.test"])
        await hass.async_block_till_done()
        assert service.diagnostics()[0].state == "warming"

        await publish_segment()
        assert service.diagnostics()[0].state == "warm"

        outputs = camera.stream.outputs()
        outputs["hls"].last_segment.start_time -= timedelta(minutes=2)
        service._handle_interval(dt_util.utcnow())  # noqa: SLF001
        await hass.async_block_till_done()
        assert service.diagnostics()[0].state == "warming"
        camera.stream.start.assert_awaited_once()

        outputs.clear()
        camera.stream.start.side_effect = publish_segment
        service._handle_interval(dt_util.utcnow())  # noqa: SLF001
        await hass.async_block_till_done()
        assert service.diagnostics()[0].state == "warm"
        assert camera.stream.start.await_count == 2
    await service.async_close()


async def test_preload_moves_to_replacement_camera(hass: HomeAssistant) -> None:
    """Reloading a camera platform restores preload on its replacement entity."""
    hass.state = CoreState.running
    entity_id = "camera.test"
    original = _camera()
    replacement = _camera()
    service = HlsPrewarmService(hass)

    with patch.object(service, "_camera", return_value=original) as resolve:
        hass.states.async_set(entity_id, "idle")
        await service.async_setup([entity_id])
        await hass.async_block_till_done()
        hass.states.async_set(entity_id, "unavailable")
        await hass.async_block_till_done()
        assert service.diagnostics()[0].state == "pending"
        original.stream.start.assert_awaited_once()

        resolve.return_value = replacement
        hass.states.async_set(entity_id, "idle")
        await hass.async_block_till_done()
        assert service.diagnostics()[0].state == "warm"
        assert not original.stream.dynamic_stream_settings.preload_stream
        assert replacement.stream.dynamic_stream_settings.preload_stream
        replacement.stream.start.assert_awaited_once()
    await service.async_close()


async def test_existing_home_assistant_preload_is_preserved(
    hass: HomeAssistant,
) -> None:
    """CameraOptics never disables a preload setting it did not enable."""
    hass.state = CoreState.running
    camera = _camera(original_preload=True)
    service = HlsPrewarmService(hass)

    with patch.object(service, "_camera", return_value=camera):
        await service.async_setup(["camera.existing"])
        await hass.async_block_till_done()
    await service.async_close()

    assert camera.stream.dynamic_stream_settings.preload_stream is True
    camera.stream.remove_provider.assert_not_awaited()


async def test_allowlist_is_deduplicated_and_bounded(hass: HomeAssistant) -> None:
    """Malformed, duplicate, and excessive selections cannot grow server work."""
    hass.state = CoreState.not_running
    service = HlsPrewarmService(hass)
    selected = ["sensor.not_a_camera", "camera.0", "camera.0"] + [
        f"camera.{index}" for index in range(1, MAX_HLS_PREWARM_CAMERAS + 5)
    ]

    await service.async_setup(selected)

    diagnostics = service.diagnostics()
    assert len(diagnostics) == MAX_HLS_PREWARM_CAMERAS
    assert diagnostics[0].entity_id == "camera.0"
    assert diagnostics[-1].entity_id == f"camera.{MAX_HLS_PREWARM_CAMERAS - 1}"
    await service.async_close()


async def test_failed_start_restores_runtime_keepalive(hass: HomeAssistant) -> None:
    """A failed warm attempt leaves no falsely managed stream behind."""
    hass.state = CoreState.running
    camera = _camera()
    camera.stream.start.side_effect = RuntimeError("stream unavailable")
    service = HlsPrewarmService(hass)

    with patch.object(service, "_camera", return_value=camera):
        await service.async_setup(["camera.failed"])
        await hass.async_block_till_done()

    assert service.diagnostics()[0].state == "failed"
    assert camera.stream.dynamic_stream_settings.preload_stream is False
    await service.async_close()


async def test_camera_registration_race_stays_pending_and_recovers(
    hass: HomeAssistant, caplog: pytest.LogCaptureFixture
) -> None:
    """A selected entity may exist before its camera platform is registered."""
    hass.state = CoreState.running
    camera = _camera()
    service = HlsPrewarmService(hass)
    camera_helper = ModuleType("homeassistant.components.camera.helper")
    camera_helper.get_camera_from_entity_id = Mock(  # type: ignore[attr-defined]
        side_effect=[HomeAssistantError("Camera not found"), camera]
    )

    with patch.dict(
        sys.modules,
        {"homeassistant.components.camera.helper": camera_helper},
    ):
        await service.async_setup(["camera.starting"])
        await hass.async_block_till_done()
        assert service.diagnostics()[0].state == "pending"

        service._schedule_reconcile()  # noqa: SLF001
        await hass.async_block_till_done()

    assert service.diagnostics()[0].state == "warm"
    assert "Unable to pre-warm HLS" not in caplog.text
    await service.async_close()


async def test_relay_prewarm_and_playback_use_one_hls_worker(
    hass: HomeAssistant,
) -> None:
    """A relayed entity keeps the same warm playlist for every browser."""
    import asyncio

    from homeassistant.helpers import entity_registry as er

    from custom_components.camera_optics.extensions import (
        EXTENSION_API_VERSION,
        ProviderExtension,
        ProviderRegistry,
    )

    hass.state = CoreState.running
    camera = _camera()
    worker = _camera().stream
    worker.available = True
    worker.endpoint_url = Mock(return_value="/api/hls/warm/master_playlist.m3u8")
    worker.stop = AsyncMock()
    relay = SimpleNamespace(
        relay_source=Mock(return_value="rtsp://127.0.0.1:18554/reolink_fluent"),
        async_prepare_relay=AsyncMock(),
    )
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="test_camera",
            entity_platforms=frozenset({"test_camera"}),
            entity_hls_relay=relay,
        )
    )
    entity_id = (
        er.async_get(hass)
        .async_get_or_create("camera", "test_camera", "test")
        .entity_id
    )
    service = HlsPrewarmService(hass, providers=registry)

    with (
        patch.object(service, "_camera", return_value=camera),
        patch(
            "homeassistant.components.stream.create_stream", return_value=worker
        ) as factory,
    ):
        await service.async_setup([entity_id])
        await hass.async_block_till_done()
        warm_urls = await asyncio.gather(
            service.async_endpoint(entity_id), service.async_endpoint(entity_id)
        )
        assert warm_urls == ["/api/hls/warm/master_playlist.m3u8"] * 2
        assert service.diagnostics()[0].state == "warm"
        assert factory.call_args.args[1] == "rtsp://127.0.0.1:18554/reolink_fluent"
        factory.assert_called_once()
        relay.async_prepare_relay.assert_awaited_once_with(camera)
        camera.async_create_stream.assert_not_awaited()

        # Recover the relay registration without opening a direct camera stream.
        worker.available = False
        await service.async_endpoint(entity_id)
        assert relay.async_prepare_relay.await_count == 2
        factory.assert_called_once()
        camera.async_create_stream.assert_not_awaited()

        # Turning prewarming off preserves a browser that is still watching.
        worker.outputs()["hls"].idle = False
        await service.async_set_entities([])
        assert not worker.dynamic_stream_settings.preload_stream
        worker.remove_provider.assert_not_awaited()
        await service.async_close()
        worker.remove_provider.assert_awaited_once()
