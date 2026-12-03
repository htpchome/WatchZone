"""Tests for Frigate 0.18 export case compatibility."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

from custom_components.camera_optics.providers.cases import CaseRequest
from custom_components.camera_optics.providers.frigate.cases import (
    FrigateCasesProvider,
    _normalize_case,
)
from custom_components.camera_optics.providers.frigate.export_capabilities import (
    FrigateExportCapabilities,
)


def test_case_normalization_matches_frigate_018_contract() -> None:
    """Frigate's timestamp fields become provider-neutral case records."""
    record = _normalize_case(
        {
            "id": "case-1",
            "name": "Front entrance",
            "description": "Visitor evidence",
            "created_at": 100,
            "updated_at": 120.5,
        }
    )

    assert record is not None
    assert record.id == "case-1"
    assert record.description == "Visitor evidence"
    assert record.created_time == 100
    assert record.updated_time == 120.5


async def test_frigate_017_exposes_no_case_scope(monkeypatch) -> None:
    """The existing exports page receives no case capability on Frigate 0.17."""
    provider = FrigateCasesProvider()
    source = SimpleNamespace(
        config_entry=SimpleNamespace(entry_id="entry-1", title="Frigate"),
        frigate_instance_id="Frigate",
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.export_capabilities.async_resolve",
        AsyncMock(
            return_value=FrigateExportCapabilities(native_jobs=False, cases=False)
        ),
    )

    assert await provider.async_case_scope(SimpleNamespace(), "camera.front") is None


async def test_frigate_018_lists_and_creates_cases(monkeypatch) -> None:
    """Case reads and creation stay inside Frigate's native API."""
    provider = FrigateCasesProvider()
    source = SimpleNamespace(
        config_entry=SimpleNamespace(entry_id="entry-1", title="Frigate URL"),
        frigate_instance_id="House Frigate",
    )
    request_json = AsyncMock(
        side_effect=[
            [
                {
                    "id": "case-1",
                    "name": "Front entrance",
                    "description": None,
                    "created_at": 100,
                    "updated_at": 120,
                }
            ],
            {
                "id": "case-2",
                "name": "Driveway incident",
                "description": "Vehicle evidence",
                "created_at": 130,
                "updated_at": 130,
            },
        ]
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.export_capabilities.async_resolve",
        AsyncMock(return_value=FrigateExportCapabilities(native_jobs=True, cases=True)),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.async_request_json",
        request_json,
    )

    scope = await provider.async_case_scope(SimpleNamespace(), "camera.front")
    records = await provider.async_list_cases(SimpleNamespace(), "camera.front")
    created = await provider.async_create_case(
        SimpleNamespace(),
        "camera.front",
        CaseRequest(name="Driveway incident", description="Vehicle evidence"),
    )

    assert scope is not None
    assert scope.id == "frigate:entry-1"
    assert scope.name == "House Frigate"
    assert [record.id for record in records] == ["case-1"]
    assert created.id == "case-2"
    request_json.assert_any_await(SimpleNamespace(), source, "GET", "api/cases")
    request_json.assert_any_await(
        SimpleNamespace(),
        source,
        "POST",
        "api/cases",
        json_body={
            "name": "Driveway incident",
            "description": "Vehicle evidence",
        },
    )


async def test_frigate_018_resolves_native_streaming_case_archive(monkeypatch) -> None:
    """Case downloads retain the exact owning Frigate instance and native ZIP route."""
    provider = FrigateCasesProvider()
    client = SimpleNamespace(
        get_auth_headers=AsyncMock(return_value={"Authorization": "Bearer token"}),
        validate_ssl=False,
    )
    source = SimpleNamespace(
        base_url="https://frigate-house.local/",
        client=client,
        config_entry=SimpleNamespace(entry_id="entry-house", title="House Frigate"),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.export_capabilities.async_resolve",
        AsyncMock(return_value=FrigateExportCapabilities(native_jobs=True, cases=True)),
    )
    request_json = AsyncMock(
        return_value={
            "id": "case-1",
            "name": "Front / entrance",
            "description": None,
            "created_at": 100,
            "updated_at": 120,
        }
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.async_request_json",
        request_json,
    )

    resource = await provider.async_resolve_case_archive(
        SimpleNamespace(), "camera.front", "case-1"
    )

    assert resource.url == "https://frigate-house.local/api/cases/case-1/download"
    assert resource.filename == "Front - entrance.zip"
    assert resource.headers == {"Authorization": "Bearer token"}
    assert resource.verify_ssl is False
    request_json.assert_awaited_once_with(
        SimpleNamespace(), source, "GET", "api/cases/case-1"
    )
