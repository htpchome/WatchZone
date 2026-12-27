"""Provider-resolved camera suspension and durable resume scheduling."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timedelta

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Context, CoreState, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import (
    EventStateChangedData,
    async_track_point_in_utc_time,
    async_track_state_change_event,
)
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from ..const import DOMAIN, NAME
from ..extensions import ProviderRegistry, get_provider_registry
from ..providers.camera import (
    CameraRecordingState,
    CameraRuntimeProvider,
    CameraRuntimeState,
    CameraRuntimeStateEntityProvider,
)
from .recording_schedules import RecordingSchedules

_STORAGE_KEY = f"{DOMAIN}.camera_suspensions"
_STORAGE_VERSION = 1
_CAMERA_READY_RETRY_DELAYS = (0.0, 0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 3.2)
_STATE_CONFIRMATION_TIMEOUT = 12.0
_RECORDING_REFRESH_SECONDS = 5.0
_RESUME_RETRY_DELAY = timedelta(minutes=1)
_LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class CameraRuntimeSnapshot:
    """Frontend-safe camera runtime snapshot."""

    available: bool
    entity_id: str
    provider: str | None
    resume_at: str | None
    supported: bool
    suspended: bool
    disabled: bool = False
    missing: bool = False
    recording_supported: bool = False
    recording: bool = False
    recording_available: bool = False
    recording_id: str | None = None
    recording_ends_at: str | None = None


@dataclass(frozen=True, slots=True)
class _ResumeSchedule:
    resume_at: datetime | None


class _CameraDisabledError(HomeAssistantError):
    """The provider configuration prevents a runtime state change."""


class CameraRuntimeService:
    """Own provider commands and optional backend resume schedules."""

    def __init__(
        self,
        hass: HomeAssistant,
        providers: ProviderRegistry | None = None,
    ) -> None:
        self._hass = hass
        self._providers = providers or get_provider_registry(hass)
        self._store = Store[dict[str, object]](
            hass, _STORAGE_VERSION, _STORAGE_KEY, atomic_writes=True
        )
        self._schedules: dict[str, _ResumeSchedule] = {}
        self._timers: dict[str, Callable[[], None]] = {}
        self._state_unsubs: dict[str, Callable[[], None]] = {}
        self._subscriber_state_unsubs: dict[str, Callable[[], None]] = {}
        self._registry_unsub: Callable[[], None] | None = None
        self._subscribers: dict[str, set[Callable[[CameraRuntimeSnapshot], None]]] = {}
        self._last_snapshots: dict[str, CameraRuntimeSnapshot] = {}
        self._monitor_tasks: dict[str, asyncio.Task[None]] = {}
        self._reconcile_tasks: dict[str, asyncio.Task[None]] = {}
        self._snapshot_tasks: dict[str, asyncio.Task[None]] = {}
        self._snapshot_pending: set[str] = set()
        self._snapshot_failures: set[str] = set()
        self._recording_cache: dict[str, tuple[CameraRecordingState, bool]] = {}
        self._recording_locks: dict[str, asyncio.Lock] = {}
        self._recording_schedules = RecordingSchedules(
            hass, self._async_stop_scheduled_recording
        )
        self._closed = False
        self._started_unsub = (
            None
            if hass.state is CoreState.running
            else hass.bus.async_listen_once(
                EVENT_HOMEASSISTANT_STARTED, self._handle_started
            )
        )

    @callback
    def _handle_started(self, _event: Event) -> None:
        self._started_unsub = None
        for entity_id in self._subscribers:
            self._start_snapshot_notification(entity_id)

    async def async_wait_ready(self, entity_id: str) -> bool:
        """Wait until Home Assistant has registered the restored camera entity."""
        from homeassistant.components.camera.helper import get_camera_from_entity_id

        for delay in _CAMERA_READY_RETRY_DELAYS:
            if delay:
                await asyncio.sleep(delay)
            try:
                get_camera_from_entity_id(self._hass, entity_id)
            except HomeAssistantError:
                continue
            return True
        return False

    async def async_setup(self) -> None:
        """Restore persisted resume schedules and reconcile provider truth."""
        await self._recording_schedules.async_setup()
        stored = await self._store.async_load() or {}
        raw_schedules = stored.get("schedules", stored.get("intents", {}))
        if isinstance(raw_schedules, dict):
            for entity_id, raw in raw_schedules.items():
                if not isinstance(entity_id, str) or not isinstance(raw, dict):
                    continue
                raw_resume_at = raw.get("resume_at")
                resume_at = (
                    dt_util.parse_datetime(raw_resume_at)
                    if isinstance(raw_resume_at, str)
                    else None
                )
                if isinstance(raw_resume_at, str) and resume_at is None:
                    continue
                if resume_at is not None:
                    resume_at = dt_util.as_utc(resume_at)
                if resume_at is None:
                    continue
                self._schedules[entity_id] = _ResumeSchedule(resume_at)
                self._watch_entity(entity_id)
                self._schedule(entity_id)
        results = await asyncio.gather(
            *(self._async_reconcile(entity_id) for entity_id in self._schedules),
            return_exceptions=True,
        )
        for result in results:
            if isinstance(result, BaseException):
                _LOGGER.warning(
                    "Unable to restore a camera resume schedule (%s)",
                    type(result).__name__,
                )

    async def async_snapshot(self, entity_id: str) -> CameraRuntimeSnapshot:
        """Return provider truth plus the backend-owned resume deadline."""
        return await self._with_recording(await self._async_runtime_snapshot(entity_id))

    async def _async_runtime_snapshot(self, entity_id: str) -> CameraRuntimeSnapshot:
        provider = self._provider(entity_id)
        if provider is None:
            return CameraRuntimeSnapshot(
                available=self._hass.states.get(entity_id) is not None,
                entity_id=entity_id,
                provider=None,
                resume_at=None,
                supported=False,
                suspended=False,
                missing=(
                    self._hass.state is CoreState.running
                    and self._hass.states.get(entity_id) is None
                    and er.async_get(self._hass).async_get(entity_id) is None
                ),
            )
        state = await provider.async_get_state(self._hass, entity_id)
        schedule = self._schedules.get(entity_id)
        return CameraRuntimeSnapshot(
            available=state.available,
            entity_id=entity_id,
            provider=state.provider,
            resume_at=(
                schedule.resume_at.isoformat()
                if schedule and schedule.resume_at and not state.disabled
                else None
            ),
            supported=state.supported,
            suspended=state.suspended,
            disabled=state.disabled,
        )

    async def _with_recording(
        self, snapshot: CameraRuntimeSnapshot
    ) -> CameraRuntimeSnapshot:
        if snapshot.disabled:
            return snapshot
        entity_id = snapshot.entity_id
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.camera_recording(entry.platform) if entry else None
        if provider is None:
            return snapshot
        async with self._recording_locks.setdefault(entity_id, asyncio.Lock()):
            cached = self._recording_cache.get(entity_id)
            try:
                state = await provider.async_get_recording_state(self._hass, entity_id)
            except HomeAssistantError:
                # Discovery failure must not erase an active recording or break live.
                state = cached[0] if cached else CameraRecordingState()
                available = False
            else:
                available = True
            self._recording_cache[entity_id] = (state, available)
            return replace(
                snapshot,
                recording_supported=state.supported,
                recording=state.recording,
                recording_available=available,
                recording_ends_at=self._recording_schedules.deadline(
                    entity_id, state.active_ids
                )
                if state.recording
                else None,
            )

    async def async_set_recording(
        self,
        entity_id: str,
        recording: bool,
        recording_id: str | None = None,
        *,
        duration_seconds: int | None = None,
    ) -> CameraRuntimeSnapshot:
        """Serialize shared recording commands without changing live sessions."""
        if duration_seconds is not None and not recording:
            raise HomeAssistantError("Duration is only valid when starting a recording")
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.camera_recording(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("On-demand recording is not supported")
        async with self._recording_locks.setdefault(entity_id, asyncio.Lock()):
            # Resolve unrelated runtime state before creating a native event.
            # No provider read after acceptance may prevent delivery of its ID.
            base = await self._async_runtime_snapshot(entity_id)
            try:
                state = await provider.async_set_recording(
                    self._hass,
                    entity_id,
                    recording,
                    recording_id,
                )
            except HomeAssistantError:
                cached = self._recording_cache.get(entity_id)
                if cached is not None:
                    self._recording_cache[entity_id] = (cached[0], False)
                self._start_snapshot_notification(entity_id)
                raise
            if recording and duration_seconds is not None and state.recording_id:
                try:
                    await self._recording_schedules.async_add(
                        entity_id,
                        state.recording_id,
                        dt_util.utcnow() + timedelta(seconds=duration_seconds),
                    )
                except Exception as err:
                    # A failed durable timer must not leave the new capture indefinite.
                    await provider.async_set_recording(
                        self._hass, entity_id, False, state.recording_id
                    )
                    raise HomeAssistantError(
                        "Unable to save recording duration"
                    ) from err
            elif not recording:
                await self._recording_schedules.async_remove(entity_id, recording_id)
            self._recording_cache[entity_id] = (state, True)
            snapshot = replace(
                base,
                recording_supported=state.supported,
                recording=state.recording,
                recording_available=True,
                recording_ends_at=self._recording_schedules.deadline(
                    entity_id, state.active_ids
                )
                if state.recording
                else None,
            )
            self._notify_subscribers(entity_id, snapshot)
            return replace(snapshot, recording_id=state.recording_id)

    async def _async_stop_scheduled_recording(
        self, entity_id: str, recording_id: str
    ) -> None:
        await self.async_set_recording(entity_id, False, recording_id)

    async def async_set_suspended(
        self,
        entity_id: str,
        suspended: bool,
        resume_after: timedelta | None,
        context: Context | None,
    ) -> CameraRuntimeSnapshot:
        """Apply one command and return only provider-confirmed state."""
        provider = self._provider(entity_id)
        if provider is None:
            raise HomeAssistantError("Camera suspension is not supported")
        state = await provider.async_get_state(self._hass, entity_id)
        if state.disabled:
            raise _CameraDisabledError(
                "Camera is disabled in its provider configuration"
            )
        if not state.supported:
            raise HomeAssistantError("Camera suspension is not supported")

        if state.suspended != suspended:
            await provider.async_set_suspended(
                self._hass, entity_id, suspended, context
            )
            state = await self._async_wait_for_provider_state(
                provider, entity_id, suspended
            )

        if suspended and resume_after is not None:
            self._schedules[entity_id] = _ResumeSchedule(
                dt_util.utcnow() + resume_after
            )
            self._watch_entity(entity_id)
        else:
            self._remove_schedule(entity_id)

        self._schedule(entity_id)
        await self._save()
        schedule = self._schedules.get(entity_id)
        snapshot = CameraRuntimeSnapshot(
            available=state.available,
            entity_id=entity_id,
            provider=state.provider,
            resume_at=(
                schedule.resume_at.isoformat()
                if schedule and schedule.resume_at
                else None
            ),
            supported=state.supported,
            suspended=state.suspended,
        )
        snapshot = await self._with_recording(snapshot)
        self._notify_subscribers(entity_id, snapshot)
        return snapshot

    async def _async_wait_for_provider_state(
        self,
        provider: CameraRuntimeProvider,
        entity_id: str,
        suspended: bool,
    ) -> CameraRuntimeState:
        """Wait for the provider to report the requested state."""
        changed = asyncio.Event()

        @callback
        def state_changed(_event: Event[EventStateChangedData]) -> None:
            changed.set()

        unsubscribe = async_track_state_change_event(
            self._hass, self._runtime_entities(entity_id, provider), state_changed
        )
        loop = asyncio.get_running_loop()
        deadline = loop.time() + _STATE_CONFIRMATION_TIMEOUT
        try:
            while True:
                state = await provider.async_get_state(self._hass, entity_id)
                if state.supported and state.suspended == suspended:
                    return state
                remaining = deadline - loop.time()
                if remaining <= 0:
                    break
                try:
                    await asyncio.wait_for(changed.wait(), timeout=remaining)
                except TimeoutError:
                    break
                changed.clear()
        finally:
            unsubscribe()
        raise HomeAssistantError(
            "The camera provider did not confirm the requested state change"
        )

    def async_subscribe(
        self,
        entity_id: str,
        listener: Callable[[CameraRuntimeSnapshot], None],
        initial: CameraRuntimeSnapshot | None = None,
    ) -> Callable[[], None]:
        """Notify one frontend subscriber when normalized state changes."""
        listeners = self._subscribers.setdefault(entity_id, set())
        listeners.add(listener)
        self._sync_registry_listener()
        if initial is not None:
            self._last_snapshots[entity_id] = initial
        if entity_id not in self._subscriber_state_unsubs:
            self._subscriber_state_unsubs[entity_id] = self._watch_runtime_state(
                entity_id, self._start_snapshot_notification
            )
        self._start_provider_monitor(entity_id)

        @callback
        def unsubscribe() -> None:
            current = self._subscribers.get(entity_id)
            if current is None:
                return
            current.discard(listener)
            if current:
                return
            self._subscribers.pop(entity_id, None)
            self._sync_registry_listener()
            self._subscriber_state_unsubs.pop(entity_id, lambda: None)()
            self._last_snapshots.pop(entity_id, None)
            monitor = self._monitor_tasks.pop(entity_id, None)
            if monitor is not None:
                monitor.cancel()
            snapshot_task = self._snapshot_tasks.pop(entity_id, None)
            if snapshot_task is not None:
                snapshot_task.cancel()
            self._snapshot_pending.discard(entity_id)
            self._snapshot_failures.discard(entity_id)

        return unsubscribe

    async def async_close(self) -> None:
        """Cancel timers, listeners, and reconciliation tasks."""
        self._closed = True
        if self._registry_unsub is not None:
            self._registry_unsub()
            self._registry_unsub = None
        if self._started_unsub is not None:
            self._started_unsub()
            self._started_unsub = None
        await self._recording_schedules.async_close()
        self._recording_cache.clear()
        self._recording_locks.clear()
        for cancel in self._timers.values():
            cancel()
        self._timers.clear()
        for unsub in self._state_unsubs.values():
            unsub()
        self._state_unsubs.clear()
        for unsub in self._subscriber_state_unsubs.values():
            unsub()
        self._subscriber_state_unsubs.clear()
        self._subscribers.clear()
        self._last_snapshots.clear()
        monitor_tasks = list(self._monitor_tasks.values())
        self._monitor_tasks.clear()
        for task in monitor_tasks:
            task.cancel()
        snapshot_tasks = list(self._snapshot_tasks.values())
        self._snapshot_tasks.clear()
        self._snapshot_pending.clear()
        self._snapshot_failures.clear()
        for task in snapshot_tasks:
            task.cancel()
        tasks = list(self._reconcile_tasks.values())
        self._reconcile_tasks.clear()
        for task in tasks:
            task.cancel()
        await asyncio.gather(
            *monitor_tasks, *snapshot_tasks, *tasks, return_exceptions=True
        )

    def _provider(self, entity_id: str) -> CameraRuntimeProvider | None:
        registry_entry = er.async_get(self._hass).async_get(entity_id)
        if registry_entry is None:
            return None
        try:
            return self._providers.camera_runtime(registry_entry.platform)
        except Exception:
            return None

    @callback
    def _handle_registry_change(
        self, event: Event[er.EventEntityRegistryUpdatedData]
    ) -> None:
        entity_id = event.data.get("entity_id")
        for camera_id in self._subscribers.keys() | self._schedules.keys():
            if camera_id != entity_id and not isinstance(
                self._provider(camera_id), CameraRuntimeStateEntityProvider
            ):
                continue
            if stop := self._subscriber_state_unsubs.pop(camera_id, None):
                stop()
                self._subscriber_state_unsubs[camera_id] = self._watch_runtime_state(
                    camera_id, self._start_snapshot_notification
                )
                self._start_snapshot_notification(camera_id)
            if stop := self._state_unsubs.pop(camera_id, None):
                stop()
                self._watch_entity(camera_id)
                self._start_reconcile(camera_id)

    @callback
    def _sync_registry_listener(self) -> None:
        if self._subscribers or self._schedules:
            if self._registry_unsub is None:
                self._registry_unsub = self._hass.bus.async_listen(
                    er.EVENT_ENTITY_REGISTRY_UPDATED, self._handle_registry_change
                )
        elif self._registry_unsub is not None:
            self._registry_unsub()
            self._registry_unsub = None

    def _runtime_entities(
        self, entity_id: str, provider: CameraRuntimeProvider | None
    ) -> list[str]:
        if isinstance(provider, CameraRuntimeStateEntityProvider):
            if related := provider.async_runtime_state_entity(self._hass, entity_id):
                return [entity_id, related]
        return [entity_id]

    def _watch_runtime_state(
        self, entity_id: str, notify: Callable[[str], None]
    ) -> Callable[[], None]:
        @callback
        def state_changed(_event: Event[EventStateChangedData]) -> None:
            notify(entity_id)

        return async_track_state_change_event(
            self._hass,
            self._runtime_entities(entity_id, self._provider(entity_id)),
            state_changed,
        )

    @callback
    def _start_provider_monitor(self, entity_id: str) -> None:
        if entity_id in self._monitor_tasks:
            return
        provider = self._provider(entity_id)
        registry_entry = er.async_get(self._hass).async_get(entity_id)
        interval = (
            self._providers.camera_runtime_poll_interval(registry_entry.platform)
            if registry_entry is not None
            else None
        )
        recording_provider = (
            self._providers.camera_recording(registry_entry.platform)
            if registry_entry is not None
            else None
        )
        if interval is None and recording_provider is not None:
            interval = _RECORDING_REFRESH_SECONDS
        if (
            (provider is None and recording_provider is None)
            or isinstance(interval, bool)
            or not isinstance(interval, int | float)
            or interval <= 0
        ):
            return
        task = self._hass.async_create_task(
            self._async_monitor_provider(entity_id, float(interval)),
            f"{NAME} monitor camera runtime state for {entity_id}",
        )
        self._monitor_tasks[entity_id] = task
        task.add_done_callback(
            lambda completed: self._discard_monitor_task(entity_id, completed)
        )

    async def _async_monitor_provider(self, entity_id: str, interval: float) -> None:
        while not self._closed and entity_id in self._subscribers:
            await asyncio.sleep(interval)
            self._start_snapshot_notification(entity_id)

    @callback
    def _discard_monitor_task(
        self, entity_id: str, completed: asyncio.Task[None]
    ) -> None:
        if self._monitor_tasks.get(entity_id) is completed:
            self._monitor_tasks.pop(entity_id, None)

    @callback
    def _watch_entity(self, entity_id: str) -> None:
        if entity_id in self._state_unsubs:
            return
        self._state_unsubs[entity_id] = self._watch_runtime_state(
            entity_id, self._start_reconcile
        )
        self._sync_registry_listener()

    @callback
    def _start_reconcile(self, entity_id: str) -> None:
        previous = self._reconcile_tasks.get(entity_id)
        if previous and not previous.done():
            return
        task = self._hass.async_create_task(
            self._async_reconcile(entity_id),
            f"{NAME} reconcile camera suspension for {entity_id}",
        )
        self._reconcile_tasks[entity_id] = task
        task.add_done_callback(
            lambda completed: self._discard_reconcile_task(entity_id, completed)
        )

    @callback
    def _discard_reconcile_task(
        self, entity_id: str, completed: asyncio.Task[None]
    ) -> None:
        if self._reconcile_tasks.get(entity_id) is completed:
            self._reconcile_tasks.pop(entity_id, None)

    async def _async_reconcile(self, entity_id: str) -> None:
        schedule = self._schedules.get(entity_id)
        if schedule is None or self._closed:
            return
        provider = self._provider(entity_id)
        if provider is None:
            return
        state = await provider.async_get_state(self._hass, entity_id)
        if state.disabled or (
            state.available and state.supported and not state.suspended
        ):
            self._remove_schedule(entity_id)
            await self._save()
            self._start_snapshot_notification(entity_id)
            return
        if (
            state.available
            and state.supported
            and state.suspended
            and schedule.resume_at is not None
            and schedule.resume_at <= dt_util.utcnow()
        ):
            await self._async_resume(entity_id)

    @callback
    def _schedule(self, entity_id: str) -> None:
        self._timers.pop(entity_id, lambda: None)()
        schedule = self._schedules.get(entity_id)
        if schedule is None or schedule.resume_at is None:
            return

        async def resume(_now: datetime) -> None:
            await self._async_resume(entity_id)

        self._timers[entity_id] = async_track_point_in_utc_time(
            self._hass, resume, schedule.resume_at
        )

    async def _async_resume(self, entity_id: str) -> None:
        try:
            await self.async_set_suspended(entity_id, False, None, None)
        except _CameraDisabledError:
            self._remove_schedule(entity_id)
            await self._save()
            self._start_snapshot_notification(entity_id)
        except Exception:
            self._schedule_retry(entity_id)

    @callback
    def _schedule_retry(self, entity_id: str) -> None:
        self._timers.pop(entity_id, lambda: None)()

        async def retry(_now: datetime) -> None:
            await self._async_resume(entity_id)

        self._timers[entity_id] = async_track_point_in_utc_time(
            self._hass, retry, dt_util.utcnow() + _RESUME_RETRY_DELAY
        )

    @callback
    def _remove_schedule(self, entity_id: str) -> None:
        self._schedules.pop(entity_id, None)
        self._timers.pop(entity_id, lambda: None)()
        self._state_unsubs.pop(entity_id, lambda: None)()
        self._sync_registry_listener()

    async def _save(self) -> None:
        await self._store.async_save(
            {
                "schedules": {
                    entity_id: {
                        "resume_at": (
                            schedule.resume_at.isoformat()
                            if schedule.resume_at
                            else None
                        )
                    }
                    for entity_id, schedule in self._schedules.items()
                }
            }
        )

    async def async_refresh(self, entity_id: str) -> None:
        """Publish authoritative runtime state before related activity is sent."""
        if self._closed or entity_id not in self._subscribers:
            return
        try:
            snapshot = await self.async_snapshot(entity_id)
        except asyncio.CancelledError:
            raise
        except Exception as err:
            if entity_id not in self._snapshot_failures:
                _LOGGER.warning(
                    "Unable to refresh camera runtime state for %s (%s)",
                    entity_id,
                    type(err).__name__,
                )
                self._snapshot_failures.add(entity_id)
        else:
            self._snapshot_failures.discard(entity_id)
            if (
                entity_id in self._subscribers
                and self._last_snapshots.get(entity_id) != snapshot
            ):
                self._notify_subscribers(entity_id, snapshot)

    @callback
    def _start_snapshot_notification(
        self,
        entity_id: str,
    ) -> None:
        if self._closed or entity_id not in self._subscribers:
            return
        previous = self._snapshot_tasks.get(entity_id)
        if previous is not None and not previous.done():
            self._snapshot_pending.add(entity_id)
            return
        task = self._hass.async_create_task(
            self._async_publish_snapshot(entity_id),
            f"{NAME} publish camera runtime state for {entity_id}",
        )
        self._snapshot_tasks[entity_id] = task
        task.add_done_callback(
            lambda completed: self._discard_snapshot_task(entity_id, completed)
        )

    @callback
    def _discard_snapshot_task(
        self, entity_id: str, completed: asyncio.Task[None]
    ) -> None:
        if self._snapshot_tasks.get(entity_id) is completed:
            self._snapshot_tasks.pop(entity_id, None)

    async def _async_publish_snapshot(self, entity_id: str) -> None:
        while not self._closed and entity_id in self._subscribers:
            self._snapshot_pending.discard(entity_id)
            await self.async_refresh(entity_id)
            if entity_id not in self._snapshot_pending:
                return

    @callback
    def _notify_subscribers(
        self, entity_id: str, snapshot: CameraRuntimeSnapshot
    ) -> None:
        self._last_snapshots[entity_id] = snapshot
        for listener in tuple(self._subscribers.get(entity_id, ())):
            try:
                listener(snapshot)
            except Exception as err:
                _LOGGER.error(
                    "Unable to publish camera runtime state for %s (%s)",
                    entity_id,
                    type(err).__name__,
                )


def snapshot_dict(snapshot: CameraRuntimeSnapshot) -> dict[str, object]:
    """Serialize a normalized snapshot for the WebSocket boundary."""
    return asdict(snapshot)
