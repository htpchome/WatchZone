"""Shared snapshots must isolate viewer cancellation and respect camera state."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.components.camera import Camera, CameraEntityFeature, Image
from homeassistant.components.camera.const import DATA_COMPONENT
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from custom_components.camera_optics.features.camera_snapshots import CameraSnapshots

ENTITY = "camera.front"
FRAME = Image("image/jpeg", b"test-frame")


async def test_viewers_share_capture_and_fresh_frame(hass: HomeAssistant) -> None:
    camera = Camera()
    hass.data[DATA_COMPONENT] = SimpleNamespace(get_entity=lambda _: camera)
    snapshots = CameraSnapshots(hass)
    started = asyncio.Event()
    finish = asyncio.Event()

    async def capture(*_args: object) -> Image:
        started.set()
        await finish.wait()
        return FRAME

    with patch(
        "custom_components.camera_optics.features.camera_snapshots.async_get_image",
        AsyncMock(side_effect=capture),
    ) as capture_image:
        first = asyncio.create_task(snapshots.async_get(ENTITY))
        await started.wait()
        second = asyncio.create_task(snapshots.async_get(ENTITY))
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first
        finish.set()
        assert await second is FRAME
        assert await snapshots.async_get(ENTITY) is FRAME
        capture_image.assert_awaited_once_with(hass, ENTITY)

        camera._attr_available = False
        with pytest.raises(HomeAssistantError):
            await snapshots.async_get(ENTITY)
        capture_image.assert_awaited_once()
    await snapshots.async_close()


async def test_failed_capture_can_recover(hass: HomeAssistant) -> None:
    camera = Camera()
    hass.data[DATA_COMPONENT] = SimpleNamespace(get_entity=lambda _: camera)
    snapshots = CameraSnapshots(hass)
    with patch(
        "custom_components.camera_optics.features.camera_snapshots.async_get_image",
        AsyncMock(side_effect=[HomeAssistantError("Timed out"), FRAME]),
    ) as capture_image:
        with pytest.raises(HomeAssistantError):
            await snapshots.async_get(ENTITY)
        assert await snapshots.async_get(ENTITY) is FRAME
        camera._attr_supported_features = CameraEntityFeature.STREAM
        with pytest.raises(HomeAssistantError):
            await snapshots.async_get(ENTITY)
        assert capture_image.await_count == 2
    await snapshots.async_close()
