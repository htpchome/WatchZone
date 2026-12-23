"""Provider-resolved PTZ capability and motion lifecycle."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from dataclasses import dataclass
from time import monotonic

from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ..backend_log import BackendDiagnosticLog
from ..extensions import ProviderRegistry
from ..providers.ptz import PtzCapabilities, PtzDirection, PtzProvider


@dataclass(frozen=True, slots=True)
class PtzMotion:
    """Identity for one active continuous-or-step motion request."""

    entity_id: str
    generation: int


@dataclass(slots=True)
class _ActiveMotion:
    context: Context
    generation: int
    provider: PtzProvider


class PtzService:
    """Serialize motion per camera and make stale cleanup harmless."""

    def __init__(
        self,
        hass: HomeAssistant,
        providers: ProviderRegistry,
        *,
        diagnostics: BackendDiagnosticLog | None = None,
    ) -> None:
        self._hass = hass
        self._providers = providers
        self._diagnostics = diagnostics
        self._active: dict[str, _ActiveMotion] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._generation = 0
        self._closed = False

    async def async_capabilities(
        self, provider_id: str, entity_id: str
    ) -> PtzCapabilities:
        """Resolve normalized capabilities through the selected provider."""
        provider = self._provider(provider_id)
        return await provider.async_capabilities(self._hass, entity_id)

    def can_acknowledge_direction_early(self, provider_id: str, entity_id: str) -> bool:
        """Only providers with a separate Stop operation opt into early release."""
        provider = self._provider(provider_id)
        allows_early_ack = getattr(provider, "can_acknowledge_direction_early", None)
        return callable(allows_early_ack) and bool(
            allows_early_ack(self._hass, entity_id)
        )

    async def async_start(
        self,
        provider_id: str,
        entity_id: str,
        direction: PtzDirection,
        context: Context,
        held: Callable[[], bool] = lambda: True,
        *,
        stop_on_failed_start: bool = False,
        release_signal: asyncio.Event | None = None,
    ) -> PtzMotion | None:
        """Skip released requests and stop an in-flight request on completion."""
        provider = self._provider(provider_id)
        lock = self._locks.setdefault(entity_id, asyncio.Lock())
        async with lock:
            if self._closed or not held():
                return None
            previous = self._active.pop(entity_id, None)
            if previous:
                await self._async_stop_provider(
                    previous.provider, entity_id, previous.context
                )
            if self._closed or not held():
                return None
            try:
                allows_pending_stop = getattr(
                    provider, "can_stop_during_direction_start", None
                )
                if (
                    release_signal is not None
                    and callable(allows_pending_stop)
                    and allows_pending_stop(self._hass, entity_id, direction)
                ):
                    await self._async_start_with_release(
                        provider, entity_id, direction, context, release_signal
                    )
                else:
                    await self._async_start_provider(
                        provider, entity_id, direction, context
                    )
            except Exception:
                # The camera may have started moving before the response failed.
                if stop_on_failed_start or self._closed or not held():
                    await self._async_stop_provider(provider, entity_id, context)
                raise
            if self._closed or not held():
                await self._async_stop_provider(provider, entity_id, context)
                return None
            self._generation += 1
            motion = _ActiveMotion(context, self._generation, provider)
            self._active[entity_id] = motion
            return PtzMotion(entity_id, motion.generation)

    async def _async_start_with_release(
        self,
        provider: PtzProvider,
        entity_id: str,
        direction: PtzDirection,
        context: Context,
        released: asyncio.Event,
    ) -> None:
        """Dispatch Stop on release even when the provider is still answering Start."""

        async def start_if_held() -> None:
            if not released.is_set():
                await self._async_start_provider(
                    provider, entity_id, direction, context
                )

        start = asyncio.create_task(start_if_held())
        release = asyncio.create_task(released.wait())
        try:
            await asyncio.wait((start, release), return_when=asyncio.FIRST_COMPLETED)
            if not start.done():
                try:
                    await self._async_stop_provider(provider, entity_id, context)
                except Exception:
                    # The owning request also sends Stop after the Start settles.
                    self._record_motion(
                        entity_id,
                        "ptz_early_stop_failed",
                        "PTZ Stop during Start failed",
                    )
            await start
        finally:
            release.cancel()
            if not start.done():
                start.cancel()
            await asyncio.gather(start, release, return_exceptions=True)

    async def async_stop(self, motion: PtzMotion) -> None:
        """Stop only if the supplied motion still owns the camera."""
        lock = self._locks.setdefault(motion.entity_id, asyncio.Lock())
        async with lock:
            active = self._active.get(motion.entity_id)
            if active is None or active.generation != motion.generation:
                return
            try:
                await self._async_stop_provider(
                    active.provider, motion.entity_id, active.context
                )
            finally:
                if self._active.get(motion.entity_id) is active:
                    self._active.pop(motion.entity_id, None)

    async def async_recall_preset(
        self,
        provider_id: str,
        entity_id: str,
        preset: str,
        context: Context,
    ) -> None:
        """Stop directional motion, then issue one preset recall command."""
        provider = self._provider(provider_id)
        lock = self._locks.setdefault(entity_id, asyncio.Lock())
        async with lock:
            if self._closed:
                raise HomeAssistantError("PTZ is shutting down")
            active = self._active.pop(entity_id, None)
            if active:
                await self._async_stop_provider(
                    active.provider, entity_id, active.context
                )
            await provider.async_recall_preset(self._hass, entity_id, preset, context)

    async def async_close(self) -> None:
        """Stop every integration-owned motion during unload."""
        self._closed = True

        async def stop_camera(entity_id: str, lock: asyncio.Lock) -> None:
            async with lock:
                if active := self._active.pop(entity_id, None):
                    await self._async_stop_provider(
                        active.provider, entity_id, active.context
                    )

        await asyncio.gather(
            *(stop_camera(entity_id, lock) for entity_id, lock in self._locks.items()),
            return_exceptions=True,
        )

    async def _async_stop_provider(
        self, provider: PtzProvider, entity_id: str, context: Context
    ) -> None:
        started = monotonic()
        self._record_motion(
            entity_id, "ptz_stop_dispatched", "PTZ Stop sent to provider"
        )
        try:
            await provider.async_stop(self._hass, entity_id, context)
        finally:
            self._record_motion(
                entity_id,
                "ptz_stop_returned",
                f"PTZ Stop returned in {(monotonic() - started) * 1000:.0f} ms",
            )

    async def _async_start_provider(
        self,
        provider: PtzProvider,
        entity_id: str,
        direction: PtzDirection,
        context: Context,
    ) -> None:
        started = monotonic()
        self._record_motion(
            entity_id, "ptz_start_dispatched", f"PTZ {direction} sent to provider"
        )
        try:
            await provider.async_start(self._hass, entity_id, direction, context)
        finally:
            self._record_motion(
                entity_id,
                "ptz_start_returned",
                f"PTZ Start returned in {(monotonic() - started) * 1000:.0f} ms",
            )

    def _record_motion(self, entity_id: str, code: str, message: str) -> None:
        if self._diagnostics and self._diagnostics.enabled:
            self._diagnostics.record(
                logging.INFO, "backend.ptz", code, f"{message} · {entity_id}"
            )

    def _provider(self, provider_id: str) -> PtzProvider:
        provider = self._providers.ptz(provider_id)
        if provider is None:
            raise HomeAssistantError("PTZ is unavailable for this connection provider")
        return provider
