"""A WebSocket connection closes only the native events it created."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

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


async def test_close_ends_exact_owned_event_once(hass: HomeAssistant) -> None:
    connection = _connection()
    service = Mock(async_set_recording=AsyncMock(return_value=_snapshot("owned")))
    await _command(hass, connection, service)
    callback = connection.subscriptions[1]
    _close(connection)
    callback()
    await hass.async_block_till_done()
    assert service.async_set_recording.await_count == 2
    service.async_set_recording.assert_awaited_with("camera.front", False, "owned")


async def test_close_during_start_ends_late_event(hass: HomeAssistant) -> None:
    connection = _connection()
    result = asyncio.get_running_loop().create_future()

    async def start_or_stop(_entity: str, recording: bool, _id: str | None):
        return await result if recording else _snapshot()

    service = Mock(async_set_recording=AsyncMock(side_effect=start_or_stop))
    task = asyncio.create_task(_command(hass, connection, service))
    await asyncio.sleep(0)
    assert len(connection.subscriptions) == 1
    _close(connection)
    result.set_result(_snapshot("late"))
    await task
    await hass.async_block_till_done()
    service.async_set_recording.assert_awaited_with("camera.front", False, "late")
    assert not connection.subscriptions


async def test_observed_existing_recording_is_not_owned(hass: HomeAssistant) -> None:
    connection = _connection()
    service = Mock(async_set_recording=AsyncMock(return_value=_snapshot()))
    await _command(hass, connection, service)
    assert not connection.subscriptions
    _close(connection)
    await hass.async_block_till_done()
    service.async_set_recording.assert_awaited_once()


async def test_successful_stop_removes_cleanup_but_failed_stop_keeps_it(
    hass: HomeAssistant,
) -> None:
    connection = _connection()
    service = Mock(
        async_set_recording=AsyncMock(
            side_effect=[
                _snapshot("owned"),
                HomeAssistantError("offline"),
                _snapshot(),
            ]
        )
    )
    await _command(hass, connection, service)
    await _command(hass, connection, service, False, 2, "owned")
    assert len(connection.subscriptions) == 1
    await _command(hass, connection, service, False, 3, "owned")
    assert not connection.subscriptions
    _close(connection)
    await hass.async_block_till_done()
    assert service.async_set_recording.await_count == 3


async def test_duplicate_start_preserves_owner_and_new_event_replaces_it(
    hass: HomeAssistant,
) -> None:
    connection = _connection()
    service = Mock(
        async_set_recording=AsyncMock(
            side_effect=[
                _snapshot("first"),
                _snapshot(),
                _snapshot("second"),
                _snapshot(),
            ]
        )
    )
    await _command(hass, connection, service)
    await _command(hass, connection, service, command_id=2)
    assert list(connection.subscriptions) == [1]
    await _command(hass, connection, service, command_id=3)
    assert list(connection.subscriptions) == [3]
    _close(connection)
    await hass.async_block_till_done()
    service.async_set_recording.assert_awaited_with("camera.front", False, "second")


async def test_cleanup_error_is_logged_without_unhandled_task(
    hass: HomeAssistant,
    caplog: pytest.LogCaptureFixture,
) -> None:
    connection = _connection()
    service = Mock(
        async_set_recording=AsyncMock(
            side_effect=[
                _snapshot("owned"),
                HomeAssistantError("offline"),
            ]
        )
    )
    await _command(hass, connection, service)
    _close(connection)
    await hass.async_block_till_done()
    assert "Unable to end on-demand recording owned for camera.front" in caplog.text
    assert service.async_set_recording.await_count == 2
