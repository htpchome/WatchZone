"""Provider-neutral export job status contract."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol

from homeassistant.core import HomeAssistant

ExportJobState = Literal["queued", "running", "completed", "failed"]


@dataclass(frozen=True, slots=True)
class ProviderExportJob:
    """Normalized provider progress for one export request."""

    id: str
    state: ExportJobState
    progress_percent: float
    error_message: str | None


class ExportJobsProvider(Protocol):
    """Optional provider capability for native export job progress."""

    async def async_export_job(
        self, hass: HomeAssistant, entity_id: str, export_id: str
    ) -> ProviderExportJob | None:
        """Return provider job state, or None when unavailable or unsupported."""
