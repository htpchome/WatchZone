"""Frigate 0.18 export case normalization and creation."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ..cases import (
    CaseArchiveResource,
    CaseRecord,
    CaseRequest,
    CaseScope,
    CasesProvider,
)
from .export_capabilities import export_capabilities
from .http import async_request_json, build_url
from .source import FrigateSource, async_resolve_source


class FrigateCasesProvider:
    """Expose Frigate-owned cases only when the instance supports them."""

    async def async_case_scope(
        self, hass: HomeAssistant, entity_id: str
    ) -> CaseScope | None:
        source = await async_resolve_source(hass, entity_id)
        capabilities = await export_capabilities.async_resolve(hass, source)
        if not capabilities.cases:
            return None
        return CaseScope(
            id=f"frigate:{source.config_entry.entry_id}",
            name=source.frigate_instance_id,
        )

    async def async_list_cases(
        self, hass: HomeAssistant, entity_id: str
    ) -> tuple[CaseRecord, ...]:
        source = await async_resolve_source(hass, entity_id)
        capabilities = await export_capabilities.async_resolve(hass, source)
        if not capabilities.cases:
            return ()
        payload = await async_request_json(hass, source, "GET", "api/cases")
        if not isinstance(payload, list):
            raise HomeAssistantError("Frigate returned invalid case data")
        records = [
            record for raw in payload if (record := _normalize_case(raw)) is not None
        ]
        return tuple(sorted(records, key=lambda item: item.updated_time, reverse=True))

    async def async_create_case(
        self, hass: HomeAssistant, entity_id: str, request: CaseRequest
    ) -> CaseRecord:
        source = await _async_supported_source(hass, entity_id)
        payload = await async_request_json(
            hass,
            source,
            "POST",
            "api/cases",
            json_body={"name": request.name, "description": request.description},
        )
        record = _normalize_case(payload)
        if record is None:
            raise HomeAssistantError("Frigate returned invalid case data")
        return record

    async def async_update_case(
        self, hass: HomeAssistant, entity_id: str, case_id: str, request: CaseRequest
    ) -> CaseRecord:
        """Update metadata without touching case membership or exported files."""
        source = await _async_supported_source(hass, entity_id)
        path = f"api/cases/{quote(case_id, safe='')}"
        result = await async_request_json(
            hass,
            source,
            "PATCH",
            path,
            # Frigate treats null as 'unchanged'; an empty string clears notes.
            json_body={"name": request.name, "description": request.description or ""},
        )
        _require_success(result)
        record = _normalize_case(await async_request_json(hass, source, "GET", path))
        if record is None or record.id != case_id:
            raise HomeAssistantError("Frigate returned invalid case data")
        return record

    async def async_delete_case(
        self, hass: HomeAssistant, entity_id: str, case_id: str
    ) -> None:
        """Use Frigate's unassign-only deletion; never delete an export or media."""
        source = await _async_supported_source(hass, entity_id)
        path = f"api/cases/{quote(case_id, safe='')}"
        record = _normalize_case(await async_request_json(hass, source, "GET", path))
        if record is None or record.id != case_id:
            raise HomeAssistantError("Frigate returned invalid case data")
        result = await async_request_json(
            hass, source, "DELETE", path, params={"delete_exports": "false"}
        )
        _require_success(result)

    async def async_resolve_case_archive(
        self, hass: HomeAssistant, entity_id: str, case_id: str
    ) -> CaseArchiveResource:
        source = await _async_supported_source(hass, entity_id)
        payload = await async_request_json(
            hass, source, "GET", f"api/cases/{quote(case_id, safe='')}"
        )
        record = _normalize_case(payload)
        if record is None or record.id != case_id:
            raise HomeAssistantError("Frigate returned invalid case data")
        headers = await source.client.get_auth_headers()
        filename_base = record.name.replace("/", "-").replace("\\", "-").strip()
        return CaseArchiveResource(
            url=str(
                build_url(
                    source.base_url,
                    f"api/cases/{quote(case_id, safe='')}/download",
                )
            ),
            headers=headers,
            filename=f"{filename_base or case_id}.zip",
            verify_ssl=source.client.validate_ssl,
        )


async def _async_supported_source(hass: HomeAssistant, entity_id: str) -> FrigateSource:
    source = await async_resolve_source(hass, entity_id)
    capabilities = await export_capabilities.async_resolve(hass, source)
    if not capabilities.cases:
        raise HomeAssistantError("Export cases require Frigate 0.18 or newer")
    return source


def _require_success(payload: object) -> None:
    if not isinstance(payload, dict) or payload.get("success") is not True:
        raise HomeAssistantError("Frigate did not complete the case change")


def _normalize_case(raw: object) -> CaseRecord | None:
    if not isinstance(raw, dict):
        return None
    case_id = raw.get("id")
    name = raw.get("name")
    description = raw.get("description")
    created = _number(raw.get("created_at"))
    updated = _number(raw.get("updated_at"))
    if (
        not isinstance(case_id, str)
        or not case_id
        or not isinstance(name, str)
        or not name
        or (description is not None and not isinstance(description, str))
        or created is None
        or updated is None
    ):
        return None
    return CaseRecord(
        id=case_id,
        name=name,
        description=description,
        created_time=created,
        updated_time=updated,
    )


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


cases: CasesProvider = FrigateCasesProvider()
