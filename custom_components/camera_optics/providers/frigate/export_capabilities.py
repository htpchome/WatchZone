"""Frigate export capability discovery cached per integration instance."""

from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass
from time import monotonic

from homeassistant.core import HomeAssistant

from .source import FrigateSource

_CACHE_SECONDS = 300.0
_TRANSIENT_CACHE_SECONDS = 15.0
_MAX_CACHE_ENTRIES = 16
_VERSION_PATTERN = re.compile(r"^(?:v)?(\d+)\.(\d+)")


@dataclass(frozen=True, slots=True)
class FrigateExportCapabilities:
    """Versioned Frigate export features used by CameraOptics."""

    native_jobs: bool
    cases: bool


@dataclass(frozen=True, slots=True)
class _CachedCapabilities:
    capabilities: FrigateExportCapabilities
    expires_at: float


@dataclass(frozen=True, slots=True)
class _DiscoveredCapabilities:
    capabilities: FrigateExportCapabilities
    cache_seconds: float


class FrigateExportCapabilityResolver:
    """Resolve one bounded capability snapshot per Frigate config entry."""

    def __init__(self) -> None:
        self._cache: dict[str, _CachedCapabilities] = {}
        self._inflight: dict[str, asyncio.Task[_DiscoveredCapabilities]] = {}

    async def async_resolve(
        self, hass: HomeAssistant, source: FrigateSource
    ) -> FrigateExportCapabilities:
        """Return a cached capability snapshot for the source instance."""
        key = source.config_entry.entry_id
        cached = self._cache.get(key)
        now = monotonic()
        if cached is not None and cached.expires_at > now:
            return cached.capabilities
        task = self._inflight.get(key)
        if task is None:
            task = hass.async_create_task(
                self._async_discover(source),
                "resolve Frigate export capabilities",
            )
            self._inflight[key] = task
        try:
            discovered = await task
        finally:
            if self._inflight.get(key) is task:
                self._inflight.pop(key, None)
        if len(self._cache) >= _MAX_CACHE_ENTRIES and key not in self._cache:
            oldest = min(self._cache, key=lambda item: self._cache[item].expires_at)
            self._cache.pop(oldest, None)
        self._cache[key] = _CachedCapabilities(
            capabilities=discovered.capabilities,
            expires_at=monotonic() + discovered.cache_seconds,
        )
        return discovered.capabilities

    @staticmethod
    async def _async_discover(source: FrigateSource) -> _DiscoveredCapabilities:
        try:
            value = await source.client.async_get_version()
        except Exception:
            return _DiscoveredCapabilities(
                capabilities=FrigateExportCapabilities(
                    native_jobs=False, cases=False
                ),
                cache_seconds=_TRANSIENT_CACHE_SECONDS,
            )
        match = _VERSION_PATTERN.match(value.strip())
        if match is None:
            return _DiscoveredCapabilities(
                capabilities=FrigateExportCapabilities(
                    native_jobs=False, cases=False
                ),
                cache_seconds=_TRANSIENT_CACHE_SECONDS,
            )
        version = (int(match.group(1)), int(match.group(2)))
        supports_018 = version >= (0, 18)
        return _DiscoveredCapabilities(
            capabilities=FrigateExportCapabilities(
                native_jobs=supports_018,
                cases=supports_018,
            ),
            cache_seconds=_CACHE_SECONDS,
        )


export_capabilities = FrigateExportCapabilityResolver()
