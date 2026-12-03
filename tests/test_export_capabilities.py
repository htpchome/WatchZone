"""Tests for per-instance Frigate export capability discovery."""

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
