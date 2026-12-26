"""Share demand-driven captures of Home Assistant snapshot cameras."""

import asyncio
from collections import OrderedDict
from time import monotonic

from homeassistant.components.camera import (
    Camera,
    CameraEntityFeature,
    Image,
    async_get_image,
)
from homeassistant.components.camera.helper import get_camera_from_entity_id
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

_FRESH_SECONDS = 0.9
_MAX_CAPTURES = 24
_MAX_CACHED_FRAMES = 16
_MAX_CACHED_FRAME_BYTES = 4 * 1024 * 1024


class CameraSnapshots:
    """Keep one capture per entity in flight across all browser clients."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._hass = hass
        self._pending: dict[str, asyncio.Task[Image | None]] = {}
        self._frames: OrderedDict[str, tuple[Camera, float, Image]] = OrderedDict()
        self._closed = False

    def _camera(self, entity_id: str) -> Camera:
        camera = get_camera_from_entity_id(self._hass, entity_id)
        if (
            not camera.available
            or camera.supported_features & CameraEntityFeature.STREAM
        ):
            raise HomeAssistantError("Snapshot camera is unavailable")
        return camera

    async def async_get(self, entity_id: str) -> Image:
        """Return a fresh frame or join the capture already in progress."""
        if self._closed:
            raise HomeAssistantError("Snapshots are unavailable")
        camera = self._camera(entity_id)
        now = monotonic()
        for key, (_, expires, _) in tuple(self._frames.items()):
            if expires <= now:
                del self._frames[key]
        if cached := self._frames.get(entity_id):
            if cached[0] is camera:
                return cached[2]
            del self._frames[entity_id]

        if (task := self._pending.get(entity_id)) is None:
            if len(self._pending) >= _MAX_CAPTURES:
                raise HomeAssistantError("Snapshot cameras are busy")
            task = self._hass.async_create_task(
                self._capture(entity_id, camera, now + _FRESH_SECONDS),
                f"Camera snapshot for {entity_id}",
                eager_start=False,
            )
            self._pending[entity_id] = task
        # A departing browser must not cancel another viewer's capture.
        image = await asyncio.shield(task)
        if image is None or self._closed or self._camera(entity_id) is not camera:
            raise HomeAssistantError("Snapshot camera is unavailable")
        return image

    async def _capture(
        self, entity_id: str, camera: Camera, expires: float
    ) -> Image | None:
        try:
            frame = await async_get_image(self._hass, entity_id)
            if self._closed or self._camera(entity_id) is not camera:
                return None
            if len(frame.content) <= _MAX_CACHED_FRAME_BYTES:
                # Keep a just-completed slow frame briefly for a viewer whose
                # poll arrives immediately after the capture finished.
                expires = max(expires, monotonic() + 0.15)
                self._frames[entity_id] = (camera, expires, frame)
                if len(self._frames) > _MAX_CACHED_FRAMES:
                    self._frames.popitem(last=False)
            return frame
        except HomeAssistantError:
            return None
        finally:
            self._pending.pop(entity_id, None)

    async def async_close(self) -> None:
        """Cancel captures when the integration unloads."""
        self._closed = True
        tasks = tuple(self._pending.values())
        self._pending.clear()
        self._frames.clear()
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
