"""Provider-resolved persistent export library."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from urllib.parse import quote

from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..extensions import ProviderRegistry
from ..plain_text import normalize_plain_text
from ..providers.export_jobs import ProviderExportJob
from ..providers.exports import (
    ExportMediaKind,
    ExportMediaResource,
    ExportRequest,
    ExportsProvider,
)

MAX_EXPORT_TITLE_LENGTH = 256


def _export_title(value: str) -> str:
    title = normalize_plain_text(value, max_length=MAX_EXPORT_TITLE_LENGTH)
    if not title:
        raise HomeAssistantError("Export title must not be empty")
    return title


@dataclass(frozen=True, slots=True)
class ExportItem:
    """One frontend-safe persistent export."""

    id: str
    entity_id: str
    camera: str
    provider_name: str
    name: str
    created_time: float
    in_progress: bool
    case_id: str | None
    case_scope_id: str | None
    thumbnail_path: str | None
    video_path: str
    download_path: str
    revision: str


class ExportsService:
    """Resolve exports without exposing provider details."""

    def __init__(self, hass: HomeAssistant, providers: ProviderRegistry) -> None:
        self._hass = hass
        self._providers = providers

    async def async_list(self, entity_ids: list[str]) -> tuple[ExportItem, ...]:
        """Return newest-first exports across the requested cameras."""
        batches = await asyncio.gather(
            *(self._list_entity(entity_id) for entity_id in entity_ids)
        )
        items = [item for batch in batches for item in batch]
        return tuple(sorted(items, key=lambda item: item.created_time, reverse=True))

    async def async_rename(self, entity_id: str, export_id: str, name: str) -> None:
        """Rename one export through its owning provider."""
        provider = self._provider(entity_id)
        await provider.async_rename_export(
            self._hass, entity_id, export_id, _export_title(name)
        )

    async def async_default_name(
        self, entity_id: str, start_time: float, end_time: float
    ) -> str:
        """Return the owning provider's default title for a recorded range."""
        provider = self._provider(entity_id)
        return _export_title(
            await provider.async_default_export_name(
                self._hass, entity_id, start_time, end_time
            )
        )

    async def async_create(
        self,
        entity_id: str,
        start_time: float,
        end_time: float,
        name: str,
        context: Context,
    ) -> str:
        """Create one export through its owning provider."""
        provider = self._provider(entity_id)
        return await provider.async_create_export(
            self._hass,
            entity_id,
            ExportRequest(
                start_time=start_time,
                end_time=end_time,
                name=_export_title(name),
            ),
            context,
        )

    async def async_delete(self, entity_id: str, export_id: str) -> None:
        """Delete one export through its owning provider."""
        provider = self._provider(entity_id)
        await provider.async_delete_export(self._hass, entity_id, export_id)

    async def async_assign_case(
        self, entity_id: str, export_id: str, case_id: str | None
    ) -> None:
        """Assign or unassign one export through its owning provider."""
        provider = self._provider(entity_id)
        await provider.async_assign_export_case(
            self._hass, entity_id, export_id, case_id
        )

    async def async_job_status(
        self, entity_id: str, export_id: str
    ) -> ProviderExportJob | None:
        """Return native provider job progress when supported."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.export_jobs(entry.platform) if entry else None
        if provider is None:
            return None
        return await provider.async_export_job(self._hass, entity_id, export_id)

    async def async_resolve_media(
        self, entity_id: str, export_id: str, kind: ExportMediaKind
    ) -> ExportMediaResource:
        """Resolve an export resource for the authenticated HTTP boundary."""
        provider = self._provider(entity_id)
        return await provider.async_resolve_export_media(
            self._hass, entity_id, export_id, kind
        )

    async def _list_entity(self, entity_id: str) -> tuple[ExportItem, ...]:
        entry = er.async_get(self._hass).async_get(entity_id)
        if entry is None:
            return ()
        provider = self._providers.exports(entry.platform)
        if provider is None:
            return ()
        records = await provider.async_list_exports(self._hass, entity_id)
        config_entry = (
            self._hass.config_entries.async_get_entry(entry.config_entry_id)
            if entry.config_entry_id
            else None
        )
        provider_name = config_entry.title if config_entry else entry.platform
        encoded_entity = quote(entity_id, safe="")
        return tuple(
            ExportItem(
                id=record.id,
                entity_id=entity_id,
                camera=record.camera,
                provider_name=provider_name,
                name=record.name,
                created_time=record.created_time,
                in_progress=record.in_progress,
                case_id=record.case_id,
                case_scope_id=record.case_scope_id,
                thumbnail_path=self._media_path(encoded_entity, record.id, "thumbnail"),
                video_path=self._media_path(encoded_entity, record.id, "video"),
                download_path=(
                    f"{self._media_path(encoded_entity, record.id, 'video')}"
                    "?download=true"
                ),
                revision=record.revision,
            )
            for record in records
        )

    def _provider(self, entity_id: str) -> ExportsProvider:
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.exports(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Exports are unavailable for this camera")
        return provider

    @staticmethod
    def _media_path(entity_id: str, export_id: str, kind: ExportMediaKind) -> str:
        return (
            f"/api/camera_optics/exports/media/{entity_id}/"
            f"{quote(export_id, safe='')}/{kind}"
        )

    async def async_close(self) -> None:
        """Release service resources."""
