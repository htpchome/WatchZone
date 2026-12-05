"""Provider-neutral export case contract."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from homeassistant.core import HomeAssistant


@dataclass(frozen=True, slots=True)
class CaseScope:
    """One provider instance that can own export cases."""

    id: str
    name: str


@dataclass(frozen=True, slots=True)
class CaseRecord:
    """One provider-owned collection of related exports."""

    id: str
    name: str
    description: str | None
    created_time: float
    updated_time: float


@dataclass(frozen=True, slots=True)
class CaseRequest:
    """Provider-neutral request to create an export case."""

    name: str
    description: str | None


@dataclass(frozen=True, slots=True)
class CaseArchiveResource:
    """One authenticated upstream case archive."""

    url: str
    headers: dict[str, str]
    filename: str
    verify_ssl: bool


class CasesProvider(Protocol):
    """Optional provider capability for cross-camera export cases."""

    async def async_case_scope(
        self, hass: HomeAssistant, entity_id: str
    ) -> CaseScope | None:
        """Return the owning case scope, or None when cases are unsupported."""

    async def async_list_cases(
        self, hass: HomeAssistant, entity_id: str
    ) -> tuple[CaseRecord, ...]:
        """Return cases from the entity's provider instance."""

    async def async_create_case(
        self, hass: HomeAssistant, entity_id: str, request: CaseRequest
    ) -> CaseRecord:
        """Create one case in the entity's provider instance."""

    async def async_update_case(
        self, hass: HomeAssistant, entity_id: str, case_id: str, request: CaseRequest
    ) -> CaseRecord:
        """Update one case within its owning provider instance."""

    async def async_delete_case(
        self, hass: HomeAssistant, entity_id: str, case_id: str
    ) -> None:
        """Remove a case, unassigning its exports without deleting their media."""

    async def async_resolve_case_archive(
        self, hass: HomeAssistant, entity_id: str, case_id: str
    ) -> CaseArchiveResource:
        """Resolve one provider-owned case archive for backend proxying."""
