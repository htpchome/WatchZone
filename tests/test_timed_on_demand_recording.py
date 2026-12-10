"""Recording deadlines persist beyond clients and stop only their exact capture."""

from datetime import timedelta
from unittest.mock import AsyncMock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.camera_optics.features.recording_schedules import (
    RecordingSchedules,
)


def schedules(hass, stop=None):
    owner = RecordingSchedules(hass, stop or AsyncMock())
    owner._store.async_save = AsyncMock()
    owner._store.async_load = AsyncMock(return_value={})
    return owner


@pytest.mark.parametrize("minutes", [1, 2, 5, 1440])
async def test_deadline_stops_exact_capture_without_any_clients(
    hass: HomeAssistant, freezer, minutes
):
    stop = AsyncMock()
    owner = schedules(hass, stop)
    try:
        deadline = dt_util.utcnow() + timedelta(minutes=minutes)
        await owner.async_add("camera.front", "capture-1", deadline)
        owner._store.async_save.assert_awaited_once_with(
            {
                "deadlines": [
                    {
                        "entity_id": "camera.front",
                        "recording_id": "capture-1",
                        "stop_at": deadline.isoformat(),
                    }
                ]
            }
        )
        freezer.tick(timedelta(minutes=minutes, seconds=-1))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()
        stop.assert_not_awaited()
        freezer.tick(timedelta(seconds=2))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()
        stop.assert_awaited_once_with("camera.front", "capture-1")
        assert not owner._deadlines
    finally:
        await owner.async_close()


async def test_restart_restores_and_reconciles_overdue_capture(
    hass: HomeAssistant, freezer
):
    old_stop = AsyncMock()
    owner = schedules(hass, old_stop)
    await owner.async_add(
        "camera.front", "old", dt_util.utcnow() + timedelta(minutes=2)
    )
    stored = owner._store.async_save.await_args.args[0]
    await owner.async_close()
    old_stop.assert_not_awaited()
    freezer.tick(timedelta(minutes=3))
    stop = AsyncMock()
    restored = schedules(hass, stop)
    restored._store.async_load.return_value = stored
    try:
        await restored.async_setup()
        await hass.async_block_till_done()
        stop.assert_awaited_once_with("camera.front", "old")
        assert not restored._deadlines
    finally:
        await restored.async_close()


async def test_early_stop_cancels_only_the_matching_deadline(
    hass: HomeAssistant, freezer
):
    stop = AsyncMock()
    owner = schedules(hass, stop)
    try:
        deadline = dt_util.utcnow() + timedelta(minutes=1)
        await owner.async_add("camera.front", "old", deadline)
        await owner.async_add("camera.front", "new", deadline)
        await owner.async_remove("camera.front", "old")
        freezer.tick(timedelta(minutes=2))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()
        stop.assert_awaited_once_with("camera.front", "new")
    finally:
        await owner.async_close()


async def test_unavailable_provider_retries_without_repeated_warnings(
    hass: HomeAssistant, freezer, caplog
):
    stop = AsyncMock(
        side_effect=[HomeAssistantError("offline"), HomeAssistantError("offline"), None]
    )
    owner = schedules(hass, stop)
    try:
        await owner.async_add(
            "camera.front", "retry", dt_util.utcnow() + timedelta(minutes=1)
        )
        for attempt in range(3):
            freezer.tick(timedelta(seconds=61))
            async_fire_time_changed(hass, dt_util.utcnow())
            await hass.async_block_till_done()
            assert stop.await_count == attempt + 1
        assert not owner._deadlines
        assert caplog.text.count("Unable to end timed recording") == 1
    finally:
        await owner.async_close()


async def test_late_start_after_unload_is_persisted_for_restore(hass: HomeAssistant):
    owner = schedules(hass)
    await owner.async_close()
    await owner.async_add(
        "camera.front", "late", dt_util.utcnow() + timedelta(minutes=1)
    )
    owner._store.async_save.assert_awaited_once()
    assert ("camera.front", "late") in owner._deadlines
    assert not owner._timers


async def test_provider_ids_are_scoped_to_their_camera(hass: HomeAssistant, freezer):
    stop = AsyncMock()
    owner = schedules(hass, stop)
    try:
        deadline = dt_util.utcnow() + timedelta(minutes=1)
        await owner.async_add("camera.first", "same-id", deadline)
        await owner.async_add("camera.second", "same-id", deadline)
        await owner.async_remove("camera.first", "same-id")
        freezer.tick(timedelta(minutes=2))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()
        stop.assert_awaited_once_with("camera.second", "same-id")
    finally:
        await owner.async_close()
