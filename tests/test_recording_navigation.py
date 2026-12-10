"""Native recording survives UI and WebSocket ownership changes."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from homeassistant.core import HomeAssistant

from custom_components.camera_optics.api.camera import ws_camera_recording_set
from custom_components.camera_optics.features.camera_runtime import (
    CameraRuntimeSnapshot,
)


def _snapshot(recording_id: str | None = None) -> CameraRuntimeSnapshot:
    return CameraRuntimeSnapshot(
        True,
        "camera.front",
        None,
        None,
        True,
        False,
        recording_supported=True,
        recording=recording_id is not None,
        recording_available=True,
        recording_id=recording_id,
    )


def _connection() -> Mock:
    connection = Mock()
    connection.subscriptions = {}
    connection.user.permissions.check_entity.return_value = True
    return connection


async def _command(
    hass: HomeAssistant,
    connection: Mock,
    service: Mock,
    recording: bool = True,
    command_id: int = 1,
    recording_id: str | None = None,
) -> None:
    msg = {"id": command_id, "entity_id": "camera.front", "recording": recording}
    if recording_id is not None:
        msg["recording_id"] = recording_id
    with patch(
        "custom_components.camera_optics.api.camera.runtime_from_hass",
        return_value=SimpleNamespace(camera_runtime=service),
    ):
        await ws_camera_recording_set.__wrapped__(hass, connection, msg)


def _close(connection: Mock) -> None:
    for callback in list(connection.subscriptions.values()):
        callback()
    connection.subscriptions.clear()


async def test_close_does_not_stop_ongoing_native_recording(
    hass: HomeAssistant,
) -> None:
    connection = _connection()
    service = Mock(async_set_recording=AsyncMock(return_value=_snapshot("active")))
    await _command(hass, connection, service)
    assert not connection.subscriptions
    _close(connection)
    await hass.async_block_till_done()
    service.async_set_recording.assert_awaited_once_with(
        "camera.front", True, None, duration_seconds=None
    )


async def test_close_during_start_does_not_cancel_late_recording(
    hass: HomeAssistant,
) -> None:
    connection = _connection()
    result = asyncio.get_running_loop().create_future()
    service = Mock(async_set_recording=AsyncMock(side_effect=lambda *_args: result))

    # AsyncMock returns an awaitable side effect result as-is; explicitly await it.
    async def start(*_args, **_kwargs):
        return await result

    service = Mock(async_set_recording=AsyncMock(side_effect=start))
    task = asyncio.create_task(_command(hass, connection, service))
    await asyncio.sleep(0)
    _close(connection)
    result.set_result(_snapshot("late"))
    await task
    service.async_set_recording.assert_awaited_once_with(
        "camera.front", True, None, duration_seconds=None
    )
    assert not connection.subscriptions


async def test_explicit_stop_from_another_connection_ends_native_recording(
    hass: HomeAssistant,
) -> None:
    first, second = _connection(), _connection()
    service = Mock(
        async_set_recording=AsyncMock(side_effect=[_snapshot("active"), _snapshot()])
    )
    await _command(hass, first, service)
    await _command(hass, second, service, False)
    service.async_set_recording.assert_awaited_with(
        "camera.front", False, None, duration_seconds=None
    )
    assert not first.subscriptions and not second.subscriptions
