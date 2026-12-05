"""Provider-resolved export case application service."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from urllib.parse import quote

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..extensions import ProviderRegistry
from ..plain_text import normalize_plain_text
from ..providers.cases import (
    CaseArchiveResource,
    CaseRecord,
    CaseRequest,
    CaseScope,
    CasesProvider,
)

MAX_CASE_NAME_LENGTH = 100
MAX_CASE_DESCRIPTION_LENGTH = 1000


def normalize_case_name(value: str) -> str:
    """Normalize a required case name."""
    name = normalize_plain_text(value, max_length=MAX_CASE_NAME_LENGTH)
    if not name:
        raise HomeAssistantError("Case name must not be empty")
    return name


def normalize_case_description(value: str | None) -> str | None:
    """Normalize an optional case description."""
    if value is None:
        return None
    description = normalize_plain_text(value, max_length=MAX_CASE_DESCRIPTION_LENGTH)
    return description or None


@dataclass(frozen=True, slots=True)
class CaseScopeItem:
    """One frontend-safe provider instance capable of owning cases."""

    id: str
    name: str
    entity_id: str


@dataclass(frozen=True, slots=True)
class CaseItem:
    """One frontend-safe export case."""

    id: str
    name: str
    description: str | None
    created_time: float
    updated_time: float
    scope_id: str
    scope_name: str
    entity_id: str
    download_path: str


@dataclass(frozen=True, slots=True)
class CasesWindow:
    """Available case scopes and their current provider-owned cases."""

    scopes: tuple[CaseScopeItem, ...]
    items: tuple[CaseItem, ...]


@dataclass(frozen=True, slots=True)
class _ResolvedScope:
    provider: CasesProvider
    scope: CaseScope
    entity_id: str


class CasesService:
    """Aggregate provider cases once per owning provider instance."""

    def __init__(self, hass: HomeAssistant, providers: ProviderRegistry) -> None:
        self._hass = hass
        self._providers = providers

    async def async_list(self, entity_ids: list[str]) -> CasesWindow:
        """Return supported scopes and cases without duplicate instance calls."""
        resolved = await asyncio.gather(
            *(self._resolve_scope(entity_id) for entity_id in entity_ids)
        )
        unique: dict[tuple[int, str], _ResolvedScope] = {}
        for item in resolved:
            if item is not None:
                unique.setdefault((id(item.provider), item.scope.id), item)
        scopes = tuple(
            CaseScopeItem(
                id=item.scope.id,
                name=item.scope.name,
                entity_id=item.entity_id,
            )
            for item in unique.values()
        )
        batches = await asyncio.gather(
            *(
                item.provider.async_list_cases(self._hass, item.entity_id)
                for item in unique.values()
            )
        )
        cases = tuple(
            CaseItem(
                id=record.id,
                name=record.name,
                description=record.description,
                created_time=record.created_time,
                updated_time=record.updated_time,
                scope_id=item.scope.id,
                scope_name=item.scope.name,
                entity_id=item.entity_id,
                download_path=self._download_path(item.entity_id, record.id),
            )
            for item, batch in zip(unique.values(), batches, strict=True)
            for record in batch
        )
        return CasesWindow(
            scopes=scopes,
            items=tuple(
                sorted(cases, key=lambda item: item.updated_time, reverse=True)
            ),
        )

    async def async_create(
        self,
        entity_id: str,
        name: str,
        description: str | None,
    ) -> CaseItem:
        """Create a case through the selected provider scope."""
        resolved = await self._resolve_scope(entity_id)
        if resolved is None:
            raise HomeAssistantError("Export cases are unavailable")
        record = await resolved.provider.async_create_case(
            self._hass,
            entity_id,
            CaseRequest(
                name=normalize_case_name(name),
                description=normalize_case_description(description),
            ),
        )
        return self._item(resolved, record)

    async def async_update(
        self, entity_id: str, case_id: str, name: str, description: str | None
    ) -> CaseItem:
        """Update metadata through the case's exact provider instance."""
        resolved = await self._resolve_scope(entity_id)
        if resolved is None:
            raise HomeAssistantError("Export cases are unavailable")
        record = await resolved.provider.async_update_case(
            self._hass,
            entity_id,
            case_id,
            CaseRequest(
                name=normalize_case_name(name),
                description=normalize_case_description(description),
            ),
        )
        if record.id != case_id:
            raise HomeAssistantError("Provider returned a different export case")
        return self._item(resolved, record)

    async def async_delete(self, entity_id: str, case_id: str) -> None:
        """Remove grouping while the provider retains every member export."""
        resolved = await self._resolve_scope(entity_id)
        if resolved is None:
            raise HomeAssistantError("Export cases are unavailable")
        await resolved.provider.async_delete_case(self._hass, entity_id, case_id)

    @classmethod
    def _item(cls, resolved: _ResolvedScope, record: CaseRecord) -> CaseItem:
        return CaseItem(
            id=record.id,
            name=record.name,
            description=record.description,
            created_time=record.created_time,
            updated_time=record.updated_time,
            scope_id=resolved.scope.id,
            scope_name=resolved.scope.name,
            entity_id=resolved.entity_id,
            download_path=cls._download_path(resolved.entity_id, record.id),
        )

    async def async_resolve_archive(
        self, entity_id: str, case_id: str
    ) -> CaseArchiveResource:
        """Resolve a case archive through its exact owning provider scope."""
        resolved = await self._resolve_scope(entity_id)
        if resolved is None:
            raise HomeAssistantError("Export cases are unavailable")
        return await resolved.provider.async_resolve_case_archive(
            self._hass, entity_id, case_id
        )

    @staticmethod
    def _download_path(entity_id: str, case_id: str) -> str:
        return (
            "/api/camera_optics/cases/archive/"
            f"{quote(entity_id, safe='')}/{quote(case_id, safe='')}?download=true"
        )

    async def _resolve_scope(self, entity_id: str) -> _ResolvedScope | None:
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.cases(entry.platform) if entry else None
        if provider is None:
            return None
        scope = await provider.async_case_scope(self._hass, entity_id)
        if scope is None:
            return None
        return _ResolvedScope(provider=provider, scope=scope, entity_id=entity_id)

    async def async_close(self) -> None:
        """Release service resources."""
