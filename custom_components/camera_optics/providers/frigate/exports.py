"""Frigate persistent export normalization and mutations."""

from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import datetime
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import quote

from aiohttp import ClientResponse
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ..export_jobs import ExportJobsProvider, ExportJobState, ProviderExportJob
from ..exports import (
    ExportMediaKind,
    ExportMediaResource,
    ExportRecord,
    ExportRequest,
    ExportsProvider,
)
from .export_capabilities import export_capabilities
from .http import async_consume_json, async_request, async_request_json, build_url
from .source import FrigateSource, async_resolve_source

_EXPORT_SERVICE = "export_recording"
_EXPORT_VERIFY_ATTEMPTS = 60
_EXPORT_VERIFY_DELAY = 1.0
_EXPORT_LOOKUP_FALLBACK_STATUSES = frozenset({404, 405, 422, *range(500, 600)})


class FrigateExportsProvider:
    """Read and mutate Frigate's persistent export library."""

    async def async_list_exports(
        self, hass: HomeAssistant, entity_id: str
    ) -> tuple[ExportRecord, ...]:
        source = await async_resolve_source(hass, entity_id)
        payload = await self._request_json(hass, source, "GET", "api/exports")
        if not isinstance(payload, list):
            raise HomeAssistantError("Frigate returned invalid export data")
        records = [
            record
            for raw in payload
            if (
                record := _normalize_export(
                    raw,
                    source.camera_name,
                    f"frigate:{source.config_entry.entry_id}",
                    source.frigate_instance_id,
                )
            )
            is not None
        ]
        return tuple(sorted(records, key=lambda item: item.created_time, reverse=True))

    async def async_default_export_name(
        self,
        hass: HomeAssistant,
        entity_id: str,
        start_time: float,
        end_time: float,
    ) -> str:
        source = await async_resolve_source(hass, entity_id)
        camera = source.camera_name.replace("_", " ")
        start = datetime.fromtimestamp(start_time).strftime("%Y-%m-%d %H:%M:%S")
        end = datetime.fromtimestamp(end_time).strftime("%Y-%m-%d %H:%M:%S")
        return f"{camera} {start} {end}"

    async def async_create_export(
        self,
        hass: HomeAssistant,
        entity_id: str,
        request: ExportRequest,
        context: Context,
    ) -> str:
        source = await async_resolve_source(hass, entity_id)
        capabilities = await export_capabilities.async_resolve(hass, source)
        if capabilities.native_jobs:
            payload = await self._request_json(
                hass,
                source,
                "POST",
                (
                    f"api/export/{source.camera_name}/start/{request.start_time}"
                    f"/end/{request.end_time}"
                ),
                json_body={"source": "recordings", "name": request.name},
            )
            export_id = payload.get("export_id") if isinstance(payload, dict) else None
            if not isinstance(export_id, str) or not export_id:
                raise HomeAssistantError("Frigate returned no export ID")
            return export_id

        if not hass.services.has_service("frigate", _EXPORT_SERVICE):
            raise HomeAssistantError("Frigate export service is unavailable")

        existing_ids = {
            item.id for item in await self.async_list_exports(hass, entity_id)
        }
        await hass.services.async_call(
            "frigate",
            _EXPORT_SERVICE,
            {
                "playback_factor": "realtime",
                "start_time": _service_time(request.start_time),
                "end_time": _service_time(request.end_time),
                "name": request.name,
            },
            blocking=True,
            context=context,
            target={"entity_id": entity_id},
        )

        for attempt in range(_EXPORT_VERIFY_ATTEMPTS):
            try:
                exports = await self.async_list_exports(hass, entity_id)
            except HomeAssistantError:
                exports = ()
            created = [
                item
                for item in exports
                if item.id not in existing_ids and item.name == request.name
            ]
            if created:
                return max(created, key=lambda item: item.created_time).id
            if attempt + 1 < _EXPORT_VERIFY_ATTEMPTS:
                await asyncio.sleep(_EXPORT_VERIFY_DELAY)

        raise HomeAssistantError(
            "Frigate accepted the export request but did not create an export"
        )

    async def async_export_job(
        self, hass: HomeAssistant, entity_id: str, export_id: str
    ) -> ProviderExportJob | None:
        source = await async_resolve_source(hass, entity_id)
        capabilities = await export_capabilities.async_resolve(hass, source)
        if not capabilities.native_jobs:
            return None
        response = await self._request(
            hass,
            source,
            "GET",
            f"api/jobs/export/{quote(export_id, safe='')}",
            accepted_errors={404},
        )
        if response.status == 404:
            response.release()
            return None
        payload = await _consume_json(response)
        if not isinstance(payload, dict) or payload.get("id") != export_id:
            raise HomeAssistantError("Frigate returned invalid export job data")
        if payload.get("camera") != source.camera_name:
            return None
        provider_state = payload.get("status")
        states: dict[str, ExportJobState] = {
            "queued": "queued",
            "running": "running",
            "success": "completed",
            "failed": "failed",
            "cancelled": "failed",
        }
        state = states.get(provider_state) if isinstance(provider_state, str) else None
        if state is None:
            raise HomeAssistantError("Frigate returned invalid export job data")
        progress = payload.get("progress_percent", 0)
        if isinstance(progress, bool) or not isinstance(progress, (int, float)):
            progress = 0
        return ProviderExportJob(
            id=export_id,
            state=state,
            progress_percent=max(0.0, min(100.0, float(progress))),
            error_message=None,
        )

    async def async_rename_export(
        self, hass: HomeAssistant, entity_id: str, export_id: str, name: str
    ) -> None:
        source = await async_resolve_source(hass, entity_id)
        await self._validate_export(hass, source, export_id)
        await self._request_json(
            hass,
            source,
            "PATCH",
            f"api/export/{export_id}/rename",
            json_body={"name": name},
        )

    async def async_delete_export(
        self, hass: HomeAssistant, entity_id: str, export_id: str
    ) -> None:
        source = await async_resolve_source(hass, entity_id)
        await self._validate_export(hass, source, export_id)
        response = await self._request(
            hass,
            source,
            "POST",
            "api/exports/delete",
            json_body={"ids": [export_id]},
            accepted_errors={404, 405},
        )
        if response.status in {404, 405}:
            response.release()
            await self._request_json(
                hass,
                source,
                "DELETE",
                f"api/export/{export_id}",
            )
            return
        await _consume_json(response)

    async def async_assign_export_case(
        self,
        hass: HomeAssistant,
        entity_id: str,
        export_id: str,
        case_id: str | None,
    ) -> None:
        source = await async_resolve_source(hass, entity_id)
        raw = await self._validate_export(hass, source, export_id)
        raw_case = raw.get("export_case")
        if raw_case is None:
            raw_case = raw.get("export_case_id")
        if case_id is None and raw_case is None:
            raise HomeAssistantError("Export is not assigned to a case")
        await self._request_json(
            hass,
            source,
            "POST",
            "api/exports/reassign",
            json_body={"ids": [export_id], "export_case_id": case_id},
        )

    async def async_resolve_export_media(
        self,
        hass: HomeAssistant,
        entity_id: str,
        export_id: str,
        kind: ExportMediaKind,
    ) -> ExportMediaResource:
        source = await async_resolve_source(hass, entity_id)
        raw = await self._validate_export(hass, source, export_id)
        path_key = "thumb_path" if kind == "thumbnail" else "video_path"
        media_path = raw.get(path_key)
        if not isinstance(media_path, str) or not media_path:
            raise HomeAssistantError("Frigate export media is unavailable")
        source_filename = PurePosixPath(media_path).name
        if not source_filename or source_filename in {".", ".."}:
            raise HomeAssistantError("Frigate returned an invalid export path")
        headers = await source.client.get_auth_headers()
        title = raw.get("name")
        download_title = (
            title.replace("/", "-").replace("\\", "-").strip()
            if isinstance(title, str)
            else ""
        )
        filename = (
            source_filename
            if kind == "thumbnail" or not download_title
            else (
                download_title
                if download_title.lower().endswith(".mp4")
                else f"{download_title}.mp4"
            )
        )
        return ExportMediaResource(
            url=str(build_url(source.base_url, _relative_media_path(media_path, kind))),
            headers=headers,
            content_type=(
                _thumbnail_content_type(source_filename)
                if kind == "thumbnail"
                else "video/mp4"
            ),
            filename=filename,
            verify_ssl=source.client.validate_ssl,
        )

    async def _validate_export(
        self, hass: HomeAssistant, source: FrigateSource, export_id: str
    ) -> dict[str, Any]:
        response = await self._request(
            hass,
            source,
            "GET",
            f"api/exports/{export_id}",
            accepted_errors=set(_EXPORT_LOOKUP_FALLBACK_STATUSES),
        )
        payload: object
        if response.status in _EXPORT_LOOKUP_FALLBACK_STATUSES:
            response.release()
            payload = await self._export_from_list(hass, source, export_id)
        else:
            try:
                payload = await _consume_json(response)
            except HomeAssistantError:
                payload = await self._export_from_list(hass, source, export_id)
            if not isinstance(payload, dict) or payload.get("id") != export_id:
                payload = await self._export_from_list(hass, source, export_id)
        if not isinstance(payload, dict) or payload.get("id") != export_id:
            raise HomeAssistantError("Frigate returned invalid export data")
        if payload.get("camera") != source.camera_name:
            raise HomeAssistantError("Export does not belong to this camera")
        return payload

    async def _export_from_list(
        self, hass: HomeAssistant, source: FrigateSource, export_id: str
    ) -> dict[str, Any] | None:
        """Resolve an export through the list API used by Frigate's own UI."""
        payload = await self._request_json(hass, source, "GET", "api/exports")
        if not isinstance(payload, list):
            raise HomeAssistantError("Frigate returned invalid export data")
        return next(
            (
                item
                for item in payload
                if isinstance(item, dict) and item.get("id") == export_id
            ),
            None,
        )

    async def _request_json(
        self,
        hass: HomeAssistant,
        source: FrigateSource,
        method: str,
        path: str,
        *,
        json_body: object | None = None,
    ) -> object:
        return await async_request_json(hass, source, method, path, json_body=json_body)

    async def _request(
        self,
        hass: HomeAssistant,
        source: FrigateSource,
        method: str,
        path: str,
        *,
        json_body: object | None = None,
        accepted_errors: set[int] | None = None,
    ) -> ClientResponse:
        return await async_request(
            hass,
            source,
            method,
            path,
            json_body=json_body,
            accepted_errors=accepted_errors,
        )


async def _consume_json(response: ClientResponse) -> object:
    return await async_consume_json(response)


def _normalize_export(
    raw: object,
    camera: str,
    case_scope_id: str | None = None,
    provider_name: str = "Frigate",
) -> ExportRecord | None:
    if not isinstance(raw, dict) or raw.get("camera") != camera:
        return None
    export_id = raw.get("id")
    name = raw.get("name")
    created = raw.get("date")
    in_progress = raw.get("in_progress")
    if (
        not isinstance(export_id, str)
        or not export_id
        or not isinstance(name, str)
        or not name
        or isinstance(created, bool)
        or not isinstance(created, (int, float))
        or not isinstance(in_progress, bool)
    ):
        return None
    raw_case = raw.get("export_case")
    if raw_case is None:
        raw_case = raw.get("export_case_id")
    if isinstance(raw_case, dict):
        raw_case = raw_case.get("id")
    case_id = raw_case if isinstance(raw_case, str) and raw_case else None
    material = json.dumps(raw, sort_keys=True, separators=(",", ":"), default=str)
    return ExportRecord(
        id=export_id,
        camera=camera,
        name=name,
        created_time=float(created),
        in_progress=in_progress,
        case_id=case_id,
        case_scope_id=case_scope_id,
        revision=hashlib.sha256(material.encode()).hexdigest()[:16],
        provider_name=provider_name,
    )


def _relative_media_path(media_path: str, kind: ExportMediaKind) -> str:
    """Validate and retain Frigate's provider-owned media path."""
    path = PurePosixPath(media_path)
    parts = path.parts
    allowed_roots = (
        (
            ("/", "media", "frigate", "clips", "export"),
            ("/", "media", "frigate", "exports"),
        )
        if kind == "thumbnail"
        else (("/", "media", "frigate", "exports"),)
    )
    if not any(
        parts[: len(root)] == root and len(parts) > len(root) for root in allowed_roots
    ):
        raise HomeAssistantError("Frigate returned an invalid export path")
    return "/".join(parts[3:])


def _thumbnail_content_type(filename: str) -> str:
    """Return the real MIME type for current and migrated Frigate thumbnails."""
    suffix = PurePosixPath(filename).suffix.lower()
    content_types = {
        ".jpeg": "image/jpeg",
        ".jpg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
    }
    content_type = content_types.get(suffix)
    if content_type is None:
        raise HomeAssistantError("Frigate returned an invalid thumbnail path")
    return content_type


_provider = FrigateExportsProvider()
exports: ExportsProvider = _provider
export_jobs: ExportJobsProvider = _provider


def _service_time(timestamp: float) -> str:
    """Format an epoch for Frigate's Home Assistant entity service."""
    return datetime.fromtimestamp(timestamp).strftime("%Y-%m-%d %H:%M:%S")
