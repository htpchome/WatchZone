"""Lifecycle-owned Home Assistant HLS pre-warming."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Protocol, cast

from homeassistant.const import EVENT_HOMEASSISTANT_STARTED, STATE_UNAVAILABLE
from homeassistant.core import CoreState, Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import (
    EventStateChangedData,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.util import dt as dt_util

from ..backend_log import BackendDiagnosticLog
from ..const import MAX_HLS_PREWARM_CAMERAS, NAME
from ..extensions import ProviderRegistry, get_provider_registry

if TYPE_CHECKING:
    from homeassistant.components.camera import Camera
    from homeassistant.components.stream import Stream

    from ..providers.live_connection import EntityHlsRelayProvider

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
        """Return the Home Assistant output URL."""

    async def start(self) -> None:
        """Start the shared camera stream worker."""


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
    source: str
    stream: Stream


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
        providers: ProviderRegistry | None = None,
    ) -> None:
        self._diagnostics = diagnostics
        self._hass = hass
        self._providers = providers or get_provider_registry(hass)
        self._relay_workers: dict[str, _RelayWorker] = {}
        self._relay_locks: dict[str, asyncio.Lock] = {}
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
        for entity_id in tuple(self._managed):
            await self._async_release(entity_id)
        for worker in self._relay_workers.values():
            await self._async_stop_relay(worker.stream)
        self._relay_workers.clear()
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
        if self._selected and self._interval_unsub is None:
            self._interval_unsub = async_track_time_interval(
                self._hass,
                self._handle_interval,
                _RECONCILE_INTERVAL,
                cancel_on_shutdown=True,
            )
        elif not self._selected and self._interval_unsub is not None:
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
            for entity_id in self._selected:
                if self._closed:
                    return
                try:
                    camera = self._camera(entity_id)
                    managed = self._managed.get(entity_id)
                    relay, source = self._relay(entity_id, camera)
                    worker = self._relay_workers.get(entity_id) if source else None
                    current_stream = camera.stream if source is None else None
                    if worker is not None and worker.source == source:
                        current_stream = cast(_Stream, worker.stream)
                    # Let HA retry while its output exists. Restore missing relay
                    # registration if the managed process has lost the stream.
                    if managed is not None and (
                        current_stream is not managed.stream
                        or _HLS_PROVIDER not in managed.stream.outputs()
                    ):
                        await self._async_release(entity_id)
                        managed = None
                    if managed is None:
                        self._set_state(entity_id, "warming")
                        managed = await self._async_warm(entity_id, camera)
                    elif (
                        worker is not None
                        and relay is not None
                        and not worker.stream.available
                    ):
                        await relay.async_prepare_relay(cast("Camera", camera))
                    self._set_media_state(entity_id, managed)
                except asyncio.CancelledError:
                    raise
                except _CameraNotReady:
                    await self._async_release(entity_id)
                    self._set_state(entity_id, "pending")
                    self._failure_reported.discard(entity_id)
                except Exception:
                    self._states[entity_id] = "failed"
                    if entity_id not in self._failure_reported:
                        _LOGGER.warning(
                            "Unable to pre-warm HLS for %s", entity_id, exc_info=True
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
        """Start or reuse exactly the worker selected for prewarming."""
        try:
            camera = self._camera(entity_id)
        except _CameraNotReady:
            raise HomeAssistantError("Camera is not ready") from None
        stream = await self._async_stream(entity_id, camera)
        stream.add_provider(_HLS_PROVIDER)
        await stream.start()
        return stream.endpoint_url(_HLS_PROVIDER)

    def _relay(
        self, entity_id: str, camera: _Camera
    ) -> tuple[EntityHlsRelayProvider | None, str | None]:
        entry = er.async_get(self._hass).async_get(entity_id)
        relay = self._providers.entity_hls_relay(entry.platform) if entry else None
        source = relay.relay_source(cast("Camera", camera)) if relay else None
        return relay, source

    async def _async_stream(self, entity_id: str, camera: _Camera) -> _Stream:
        relay, source = self._relay(entity_id, camera)
        if relay is None or source is None:
            native_stream = await camera.async_create_stream()
            if native_stream is None:
                raise HomeAssistantError("Camera does not expose an HLS stream source")
            return native_stream

        from homeassistant.components.camera.prefs import DynamicStreamSettings
        from homeassistant.components.stream import create_stream

        async with self._relay_locks.setdefault(entity_id, asyncio.Lock()):
            if self._closed:
                raise HomeAssistantError("CameraOptics is unloading")
            worker = self._relay_workers.get(entity_id)
            if worker is not None and worker.source == source:
                if worker.stream.available and _HLS_PROVIDER in worker.stream.outputs():
                    return cast(_Stream, worker.stream)
                await relay.async_prepare_relay(cast("Camera", camera))
                return cast(_Stream, worker.stream)

            await relay.async_prepare_relay(cast("Camera", camera))
            if self._closed:
                raise HomeAssistantError("CameraOptics is unloading")
            if worker is not None:
                await self._async_stop_relay(worker.stream)
            # go2rtc applies HA camera orientation before sending it downstream.
            stream = create_stream(
                self._hass,
                source,
                options={},
                dynamic_stream_settings=DynamicStreamSettings(),
                stream_label=entity_id,
            )
            self._relay_workers[entity_id] = _RelayWorker(source, stream)
            return cast(_Stream, stream)

    async def _async_stop_relay(self, stream: Stream) -> None:
        """Stop and unregister only the HA stream created for CameraOptics."""
        from homeassistant.components.stream.const import ATTR_STREAMS, DOMAIN

        stream.dynamic_stream_settings.preload_stream = False
        for output in tuple(stream.outputs().values()):
            await stream.remove_provider(output)
        await stream.stop()
        registered = self._hass.data.get(DOMAIN, {}).get(ATTR_STREAMS, [])
        if stream in registered:
            registered.remove(stream)

    async def _async_warm(self, entity_id: str, camera: _Camera) -> _ManagedStream:
        stream = await self._async_stream(entity_id, camera)
        settings = stream.dynamic_stream_settings
        managed = _ManagedStream(settings.preload_stream, stream)
        self._managed[entity_id] = managed
        settings.preload_stream = True
        try:
            stream.add_provider(_HLS_PROVIDER)
            await stream.start()
        except asyncio.CancelledError:
            await self._async_release(entity_id)
            raise
        except Exception:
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
