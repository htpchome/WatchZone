"""Lifecycle-owned Home Assistant HLS pre-warming."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Protocol, cast

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED, STATE_UNAVAILABLE
from homeassistant.core import CoreState, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.event import (
    EventStateChangedData,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.util import dt as dt_util

from ..backend_log import BackendDiagnosticLog
from ..const import MAX_HLS_PREWARM_CAMERAS, NAME
from ..providers.live import LiveRelaySource

if TYPE_CHECKING:
    from homeassistant.components.camera import Camera
    from homeassistant.components.stream import Stream

_HLS_PROVIDER = "hls"
_RECONCILE_INTERVAL = timedelta(seconds=60)
_SEGMENT_MAX_AGE = timedelta(seconds=30)
_LOGGER = logging.getLogger(__name__)


class _CameraNotReady(Exception):
    """The selected entity has not finished camera-platform registration."""


class _DynamicStreamSettings(Protocol):
    """Minimum mutable HA stream setting used by this feature."""

    preload_stream: bool


class _StreamOutput(Protocol):
    """Minimum HA output contract needed for safe release."""

    @property
    def idle(self) -> bool:
        """Return whether the output has no active consumer."""

    @property
    def last_segment(self) -> _Segment | None:
        """Return the latest HLS segment, when one is available."""


class _Segment(Protocol):
    start_time: datetime


class _Stream(Protocol):
    """Minimum Home Assistant stream contract used for pre-warming."""

    dynamic_stream_settings: _DynamicStreamSettings

    def add_provider(self, fmt: str, timeout: int | None = None) -> _StreamOutput:
        """Add or reuse one output provider."""

    def outputs(self) -> Mapping[str, _StreamOutput]:
        """Return current output providers."""

    async def remove_provider(self, provider: _StreamOutput) -> None:
        """Remove an idle output provider."""

    def endpoint_url(self, fmt: str) -> str:
        """Return the HLS endpoint URL."""

    async def start(self) -> None:
        """Start the shared camera stream worker."""


type PrepareRelaySource = Callable[[Camera], Awaitable[LiveRelaySource | None]]


class _Camera(Protocol):
    """Minimum Home Assistant camera contract used for pre-warming."""

    stream: _Stream | None

    async def async_create_stream(self) -> _Stream | None:
        """Create or reuse the entity's single stream worker."""


@dataclass(slots=True)
class _ManagedStream:
    original_preload: bool
    stream: _Stream


@dataclass(slots=True)
class _RelayWorker:
    stream: Stream
    camera: _Camera
    source: LiveRelaySource


@dataclass(frozen=True, slots=True)
class HlsPrewarmStatus:
    """Sanitized diagnostic state for one selected camera."""

    entity_id: str
    state: str


def _normalize_entities(entity_ids: object) -> tuple[str, ...]:
    """Return one bounded, ordered set of camera entity IDs."""
    if not isinstance(entity_ids, list | tuple):
        return ()
    normalized: list[str] = []
    for value in entity_ids:
        if (
            isinstance(value, str)
            and value.startswith("camera.")
            and value not in normalized
        ):
            normalized.append(value)
        if len(normalized) == MAX_HLS_PREWARM_CAMERAS:
            break
    return tuple(normalized)


class HlsPrewarmService:
    """Own selected-camera HLS keepalive state for one config entry."""

    def __init__(
        self,
        hass: HomeAssistant,
        *,
        diagnostics: BackendDiagnosticLog | None = None,
        prepare_relay_source: PrepareRelaySource | None = None,
    ) -> None:
        self._diagnostics = diagnostics
        self._hass = hass
        self._prepare_relay_source = prepare_relay_source
        self._relay_workers: dict[str, _RelayWorker] = {}
        self._relay_locks: dict[str, asyncio.Lock] = {}
        self._draining_workers: dict[str, list[_RelayWorker]] = {}
        self._selected: tuple[str, ...] = ()
        self._managed: dict[str, _ManagedStream] = {}
        self._states: dict[str, str] = {}
        self._state_unsub: Callable[[], None] | None = None
        self._interval_unsub: Callable[[], None] | None = None
        self._started_unsub: Callable[[], None] | None = None
        self._reconcile_task: asyncio.Task[None] | None = None
        self._reconcile_requested = False
        self._failure_reported: set[str] = set()
        self._closed = False

    async def async_setup(self, entity_ids: object) -> None:
        """Configure the allowlist and start when Home Assistant is ready."""
        self._selected = _normalize_entities(entity_ids)
        self._replace_state_listener()
        self._sync_interval()
        if self._hass.state is CoreState.running:
            self._schedule_reconcile()
            return
        self._started_unsub = self._hass.bus.async_listen_once(
            EVENT_HOMEASSISTANT_STARTED, self._handle_home_assistant_started
        )

    async def async_set_entities(self, entity_ids: object) -> None:
        """Apply a changed explicit allowlist without reloading the integration."""
        selected = _normalize_entities(entity_ids)
        if selected == self._selected:
            return
        removed = tuple(
            entity_id for entity_id in self._selected if entity_id not in selected
        )
        self._selected = selected
        self._replace_state_listener()
        await self._cancel_reconcile()
        self._sync_interval()
        for entity_id in removed:
            async with self._relay_locks.setdefault(entity_id, asyncio.Lock()):
                await self._async_release(entity_id)
            self._states.pop(entity_id, None)
            self._failure_reported.discard(entity_id)
        if self._hass.state is CoreState.running:
            self._schedule_reconcile()

    def _set_state(self, entity_id: str, state: str) -> None:
        if self._states.get(entity_id) == state:
            return
        self._states[entity_id] = state
        if self._diagnostics is not None:
            self._diagnostics.record(
                logging.INFO, "preload", state, f"{entity_id}: {state}"
            )

    def diagnostics(self) -> tuple[HlsPrewarmStatus, ...]:
        """Return bounded, credential-free status in configured order."""
        for entity_id, managed in self._managed.items():
            self._set_media_state(entity_id, managed)
        return tuple(
            HlsPrewarmStatus(entity_id, self._states.get(entity_id, "pending"))
            for entity_id in self._selected
        )

    async def async_close(self) -> None:
        """Stop work and restore only keepalive state enabled by CameraOptics."""
        self._closed = True
        if self._started_unsub is not None:
            self._started_unsub()
            self._started_unsub = None
        if self._state_unsub is not None:
            self._state_unsub()
            self._state_unsub = None
        if self._interval_unsub is not None:
            self._interval_unsub()
            self._interval_unsub = None
        await self._cancel_reconcile()
        for entity_id, lock in tuple(self._relay_locks.items()):
            async with lock:
                await self._async_release(entity_id)
                workers = self._draining_workers.get(entity_id, [])
                if (worker := self._relay_workers.get(entity_id)) is not None:
                    workers = [*workers, worker]
                for worker in workers:
                    await self._async_stop_relay(worker)
        self._relay_workers.clear()
        self._draining_workers.clear()
        self._relay_locks.clear()
        self._states.clear()
        self._failure_reported.clear()

    @callback
    def _handle_home_assistant_started(self, _event: Event) -> None:
        self._started_unsub = None
        self._schedule_reconcile()

    @callback
    def _handle_camera_state_change(self, event: Event[EventStateChangedData]) -> None:
        old_state = event.data["old_state"]
        new_state = event.data["new_state"]
        if (
            old_state is None
            or new_state is None
            or (
                (old_state.state == STATE_UNAVAILABLE)
                != (new_state.state == STATE_UNAVAILABLE)
            )
        ):
            self._schedule_reconcile()

    @callback
    def _sync_interval(self) -> None:
        needs_interval = bool(
            self._selected or self._relay_workers or self._draining_workers
        )
        if needs_interval and self._interval_unsub is None:
            self._interval_unsub = async_track_time_interval(
                self._hass,
                self._handle_interval,
                _RECONCILE_INTERVAL,
                cancel_on_shutdown=True,
            )
        elif not needs_interval and self._interval_unsub is not None:
            self._interval_unsub()
            self._interval_unsub = None

    @callback
    def _handle_interval(self, _now: datetime) -> None:
        if self._hass.state is CoreState.running:
            self._schedule_reconcile()

    @callback
    def _replace_state_listener(self) -> None:
        if self._state_unsub is not None:
            self._state_unsub()
            self._state_unsub = None
        if self._selected:
            self._state_unsub = async_track_state_change_event(
                self._hass, self._selected, self._handle_camera_state_change
            )

    @callback
    def _schedule_reconcile(self) -> None:
        if self._closed:
            return
        if self._reconcile_task is not None and not self._reconcile_task.done():
            self._reconcile_requested = True
            return
        self._reconcile_task = self._hass.async_create_task(
            self._async_reconcile(), f"{NAME} pre-warm selected HLS streams"
        )

    async def _cancel_reconcile(self) -> None:
        task = self._reconcile_task
        self._reconcile_task = None
        self._reconcile_requested = False
        if task is None or task.done():
            return
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)

    async def _async_reconcile(self) -> None:
        """Warm selected cameras sequentially in explicit user order."""
        try:
            await self._async_collect_relay_workers()
            for entity_id in self._selected:
                if self._closed:
                    return
                async with self._relay_locks.setdefault(entity_id, asyncio.Lock()):
                    try:
                        camera = self._camera(entity_id)
                        managed = self._managed.get(entity_id)
                        worker = self._relay_workers.get(entity_id)
                        # Let HA retry while its output still exists. Re-arm a
                        # discarded output or a replacement camera's stream.
                        if managed is not None and (
                            (
                                camera.stream is not managed.stream
                                and (
                                    worker is None
                                    or cast(_Stream, worker.stream)
                                    is not managed.stream
                                    or worker.camera is not camera
                                )
                            )
                            or _HLS_PROVIDER not in managed.stream.outputs()
                        ):
                            await self._async_release(entity_id)
                            managed = None
                        if managed is None:
                            self._set_state(entity_id, "warming")
                            managed = await self._async_warm(entity_id, camera)
                        elif worker is not None and not worker.stream.available:
                            # Restore the private alias if HA restarted go2rtc.
                            await self._async_stream(entity_id, camera)
                        self._set_media_state(entity_id, managed)
                    except asyncio.CancelledError:
                        raise
                    except _CameraNotReady:
                        await self._async_release(entity_id)
                        self._set_state(entity_id, "pending")
                        self._failure_reported.discard(entity_id)
                    except Exception as err:
                        self._states[entity_id] = "failed"
                        if entity_id not in self._failure_reported:
                            _LOGGER.warning(
                                "Unable to pre-warm HLS for %s (%s)",
                                entity_id,
                                type(err).__name__,
                            )
                            self._failure_reported.add(entity_id)
                    else:
                        self._failure_reported.discard(entity_id)
        finally:
            if self._reconcile_task is asyncio.current_task():
                rerun = self._reconcile_requested
                self._reconcile_requested = False
                self._reconcile_task = None
                if rerun:
                    self._schedule_reconcile()

    def _set_media_state(self, entity_id: str, managed: _ManagedStream) -> None:
        output = managed.stream.outputs().get(_HLS_PROVIDER)
        segment = output.last_segment if output is not None else None
        entity_state = self._hass.states.get(entity_id)
        if entity_state is not None and entity_state.state == STATE_UNAVAILABLE:
            self._set_state(entity_id, "pending")
        elif (
            segment is not None
            and dt_util.utcnow() - segment.start_time <= _SEGMENT_MAX_AGE
        ):
            self._set_state(entity_id, "warm")
        else:
            self._set_state(entity_id, "warming")

    async def async_endpoint(self, entity_id: str) -> str:
        """Start the same worker used for prewarming."""
        async with self._relay_locks.setdefault(entity_id, asyncio.Lock()):
            try:
                camera = self._camera(entity_id)
            except _CameraNotReady:
                raise HomeAssistantError("Camera is not ready") from None
            stream = await self._async_stream(entity_id, camera)
            stream.add_provider(_HLS_PROVIDER)
            if (worker := self._relay_workers.get(entity_id)) is not None and (
                stream is cast(_Stream, worker.stream)
            ):
                # Arm HA's idle timeout even if the source never produces a segment.
                worker.stream.outputs()[_HLS_PROVIDER].idle_timer.start()
            await stream.start()
            return stream.endpoint_url(_HLS_PROVIDER)

    async def _async_stream(self, entity_id: str, camera: _Camera) -> _Stream:
        if self._closed:
            raise HomeAssistantError("CameraOptics is unloading")
        worker = self._relay_workers.get(entity_id)
        if (
            worker is not None
            and worker.camera is camera
            and worker.stream.available
            and worker.stream.outputs()
        ):
            return cast(_Stream, worker.stream)
        source = (
            await self._prepare_relay_source(cast("Camera", camera))
            if self._prepare_relay_source is not None
            else None
        )
        try:
            if self._closed:
                raise HomeAssistantError("CameraOptics is unloading")
            if source is None:
                if worker is not None:
                    if worker.camera is camera:
                        raise HomeAssistantError("Camera relay is unavailable")
                native = await camera.async_create_stream()
                if native is None:
                    raise HomeAssistantError("Camera does not expose an HLS stream")
                if worker is not None:
                    await self._async_drain_worker(entity_id, worker)
                    del self._relay_workers[entity_id]
                return native
            if worker is not None and worker.source.url == source.url:
                worker.camera = camera
                return cast(_Stream, worker.stream)

            from homeassistant.components.camera.prefs import DynamicStreamSettings
            from homeassistant.components.stream import create_stream

            if worker is not None:
                await self._async_drain_worker(entity_id, worker)
                del self._relay_workers[entity_id]
            # Preserve RTP timing when packets arrive in bursts at the relay.
            stream = create_stream(
                self._hass,
                source.url,
                options={"rtsp_transport": "tcp"},
                dynamic_stream_settings=DynamicStreamSettings(),
                stream_label=entity_id,
            )
            # The local RTSP socket has no camera-facing timeout to enforce.
            # Give go2rtc time to replace the upstream before HA retries.
            stream.pyav_options["stimeout"] = "15000000"
            self._relay_workers[entity_id] = _RelayWorker(stream, camera, source)
            source = None
            self._sync_interval()
            return cast(_Stream, stream)
        finally:
            if source is not None:
                source.release()

    async def _async_drain_worker(self, entity_id: str, worker: _RelayWorker) -> None:
        managed = self._managed.get(entity_id)
        if managed is not None and managed.stream is cast(_Stream, worker.stream):
            await self._async_release(entity_id)
        self._draining_workers.setdefault(entity_id, []).append(worker)

    async def _async_collect_relay_workers(self) -> None:
        for entity_id in self._relay_workers.keys() | self._draining_workers.keys():
            async with self._relay_locks[entity_id]:
                workers = self._draining_workers.get(entity_id)
                if workers is not None:
                    for worker in workers[:]:
                        if not worker.stream.outputs():
                            await self._async_stop_relay(worker)
                            workers.remove(worker)
                    if not workers:
                        del self._draining_workers[entity_id]
                current = self._relay_workers.get(entity_id)
                if (
                    current is not None
                    and entity_id not in self._managed
                    and not current.stream.outputs()
                ):
                    await self._async_stop_relay(current)
                    del self._relay_workers[entity_id]
        self._sync_interval()

    async def _async_stop_relay(self, worker: _RelayWorker) -> None:
        from homeassistant.components.stream.const import ATTR_STREAMS, DOMAIN

        stream = worker.stream
        stream.dynamic_stream_settings.preload_stream = False
        for output in tuple(stream.outputs().values()):
            await stream.remove_provider(output)
        await stream.stop()
        registered = self._hass.data.get(DOMAIN, {}).get(ATTR_STREAMS, [])
        if stream in registered:
            registered.remove(stream)
        worker.source.release()

    async def _async_warm(self, entity_id: str, camera: _Camera) -> _ManagedStream:
        stream = await self._async_stream(entity_id, camera)
        settings = stream.dynamic_stream_settings
        managed = _ManagedStream(settings.preload_stream, stream)
        self._managed[entity_id] = managed
        settings.preload_stream = True
        try:
            stream.add_provider(_HLS_PROVIDER)
            await stream.start()
        except asyncio.CancelledError, Exception:
            await self._async_release(entity_id)
            raise
        return managed

    async def _async_release(self, entity_id: str) -> None:
        managed = self._managed.pop(entity_id, None)
        if managed is None:
            return
        managed.stream.dynamic_stream_settings.preload_stream = managed.original_preload
        if managed.original_preload:
            return
        provider = managed.stream.outputs().get(_HLS_PROVIDER)
        if provider is not None and provider.idle:
            await managed.stream.remove_provider(provider)

    def _camera(self, entity_id: str) -> _Camera:
        """Resolve through HA lazily so integration import stays lightweight."""
        from homeassistant.components.camera.helper import get_camera_from_entity_id

        try:
            return cast(_Camera, get_camera_from_entity_id(self._hass, entity_id))
        except HomeAssistantError as err:
            raise _CameraNotReady from err
