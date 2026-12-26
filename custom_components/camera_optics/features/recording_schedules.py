"""Durable, exact-capture deadlines independent of browser/media lifetime."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from ..const import DOMAIN, NAME

_LOGGER = logging.getLogger(__name__)
_RETRY_DELAY = timedelta(minutes=1)


class RecordingSchedules:
    """Persist deadlines, then end only the exact capture created by Start."""

    def __init__(
        self,
        hass: HomeAssistant,
        stop: Callable[[str, str], Awaitable[None]],
    ) -> None:
        self._hass = hass
        self._stop = stop
        self._store = Store[dict[str, list[dict[str, str]]]](
            hass, 1, f"{DOMAIN}.recording_schedules", atomic_writes=True
        )
        self._deadlines: dict[tuple[str, str], datetime] = {}
        self._timers: dict[tuple[str, str], Callable[[], None]] = {}
        self._tasks: set[asyncio.Task[None]] = set()
        self._failed: set[tuple[str, str]] = set()
        self._lock = asyncio.Lock()
        self._closed = False

    async def async_setup(self) -> None:
        stored = await self._store.async_load() or {}
        for raw in stored.get("deadlines", []):
            if not isinstance(raw, dict):
                continue
            entity_id, timestamp = raw.get("entity_id"), raw.get("stop_at")
            recording_id = raw.get("recording_id")
            stop_at = (
                dt_util.parse_datetime(timestamp)
                if isinstance(timestamp, str)
                else None
            )
            if (
                not isinstance(recording_id, str)
                or not recording_id
                or not isinstance(entity_id, str)
                or stop_at is None
            ):
                continue
            self._deadlines[(entity_id, recording_id)] = dt_util.as_utc(stop_at)
        for key, deadline in tuple(self._deadlines.items()):
            if deadline <= dt_util.utcnow():
                await self._async_expire(key)
            else:
                self._arm(key, deadline)

    async def async_add(
        self, entity_id: str, recording_id: str, stop_at: datetime
    ) -> None:
        async with self._lock:
            key = (entity_id, recording_id)
            deadlines = {**self._deadlines, key: stop_at}
            await self._save(deadlines)
            self._deadlines = deadlines
            self._arm(key, stop_at)

    def deadline(self, entity_id: str, active_ids: tuple[str, ...]) -> str | None:
        """Expose a timer only for a capture the provider still reports active."""
        deadlines = [
            self._deadlines[(entity_id, recording_id)]
            for recording_id in active_ids
            if (entity_id, recording_id) in self._deadlines
        ]
        return min(deadlines).isoformat() if deadlines else None

    async def async_remove(
        self, entity_id: str, recording_id: str | None = None
    ) -> None:
        async with self._lock:
            removed = {
                key
                for key in self._deadlines
                if key[0] == entity_id
                and (recording_id is None or key[1] == recording_id)
            }
            if not removed:
                return
            deadlines = {
                key: deadline
                for key, deadline in self._deadlines.items()
                if key not in removed
            }
            await self._save(deadlines)
            self._deadlines = deadlines
            for key in removed:
                self._timers.pop(key, lambda: None)()
                self._failed.discard(key)

    async def _save(self, deadlines: dict[tuple[str, str], datetime]) -> None:
        await self._store.async_save(
            {
                "deadlines": [
                    {
                        "entity_id": key[0],
                        "recording_id": key[1],
                        "stop_at": deadline.isoformat(),
                    }
                    for key, deadline in deadlines.items()
                ]
            }
        )

    @callback
    def _arm(self, recording_id: tuple[str, str], when: datetime) -> None:
        self._timers.pop(recording_id, lambda: None)()
        if self._closed:
            return

        @callback
        def expire(_now: datetime) -> None:
            task = self._hass.async_create_task(
                self._async_expire(recording_id),
                f"{NAME} end timed recording",
            )
            self._tasks.add(task)
            task.add_done_callback(self._tasks.discard)

        self._timers[recording_id] = async_track_point_in_utc_time(
            self._hass, expire, when
        )

    async def _async_expire(self, recording_id: tuple[str, str]) -> None:
        deadline = self._deadlines.get(recording_id)
        if deadline is None or self._closed:
            return
        try:
            await self._stop(*recording_id)
            await self.async_remove(*recording_id)
        except Exception as err:
            if recording_id not in self._failed:
                _LOGGER.warning(
                    "Unable to end timed recording for %s (%s); retrying",
                    recording_id[0],
                    type(err).__name__,
                )
                self._failed.add(recording_id)
            if self._deadlines.get(recording_id) == deadline:
                self._arm(recording_id, dt_util.utcnow() + _RETRY_DELAY)

    async def async_close(self) -> None:
        self._closed = True
        for cancel in self._timers.values():
            cancel()
        self._timers.clear()
        tasks = tuple(self._tasks)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks.clear()
