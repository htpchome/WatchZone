"""Tests for per-instance Frigate export capability discovery."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

from custom_components.camera_optics.providers.frigate.export_capabilities import (
    FrigateExportCapabilityResolver,
)


async def test_frigate_017_keeps_legacy_export_capabilities() -> None:
    """Frigate 0.17 does not opt into native jobs or cases."""
    source = SimpleNamespace(
        client=SimpleNamespace(async_get_version=AsyncMock(return_value="0.17.2"))
    )

    discovered = await FrigateExportCapabilityResolver._async_discover(source)

    assert discovered.capabilities.native_jobs is False
    assert discovered.capabilities.cases is False


async def test_frigate_018_enables_native_jobs_and_cases() -> None:
    """Frigate 0.18 opts into both independently owned capabilities."""
    source = SimpleNamespace(
        client=SimpleNamespace(async_get_version=AsyncMock(return_value="0.18.0"))
    )

    discovered = await FrigateExportCapabilityResolver._async_discover(source)

    assert discovered.capabilities.native_jobs is True
    assert discovered.capabilities.cases is True


async def test_mixed_frigate_instances_keep_independent_capabilities() -> None:
    """One HA runtime may own separately named 0.17 and 0.18 systems."""
    resolver = FrigateExportCapabilityResolver()
    hass = SimpleNamespace(
        async_create_task=lambda coroutine, _name: asyncio.create_task(coroutine)
    )
    legacy = SimpleNamespace(
        config_entry=SimpleNamespace(entry_id="frigate-garage"),
        client=SimpleNamespace(async_get_version=AsyncMock(return_value="0.17.2")),
    )
    current = SimpleNamespace(
        config_entry=SimpleNamespace(entry_id="frigate-house"),
        client=SimpleNamespace(async_get_version=AsyncMock(return_value="0.18.2")),
    )

    legacy_capabilities, current_capabilities = await asyncio.gather(
        resolver.async_resolve(hass, legacy),
        resolver.async_resolve(hass, current),
    )

    assert legacy_capabilities.cases is False
    assert legacy_capabilities.native_jobs is False
    assert current_capabilities.cases is True
    assert current_capabilities.native_jobs is True
    assert (await resolver.async_resolve(hass, legacy)).cases is False
    assert (await resolver.async_resolve(hass, current)).cases is True
    legacy.client.async_get_version.assert_awaited_once()
    current.client.async_get_version.assert_awaited_once()


async def test_transient_version_failure_falls_back_for_a_short_window() -> None:
    """A temporary version failure avoids breaking exports and retries soon."""
    source = SimpleNamespace(
        client=SimpleNamespace(
            async_get_version=AsyncMock(side_effect=RuntimeError("offline"))
        )
    )

    discovered = await FrigateExportCapabilityResolver._async_discover(source)

    assert discovered.capabilities.native_jobs is False
    assert discovered.capabilities.cases is False
    assert discovered.cache_seconds < 60
