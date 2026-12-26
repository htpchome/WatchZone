"""Tests for Frigate 0.18 export case compatibility."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, call

import pytest
from aiohttp import web
from aiohttp.test_utils import make_mocked_request
from homeassistant.auth.permissions import PermissionLookup, PolicyPermissions
from homeassistant.components.http.const import KEY_HASS_USER
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.http import KEY_HASS

from custom_components.camera_optics.api import cases as cases_api
from custom_components.camera_optics.providers.cases import (
    CaseArchiveResource,
    CaseRequest,
)
from custom_components.camera_optics.providers.frigate.cases import (
    FrigateCasesProvider,
    _normalize_case,
)
from custom_components.camera_optics.providers.frigate.export_capabilities import (
    FrigateExportCapabilities,
)


@pytest.mark.parametrize(
    ("policy", "allowed"),
    [
        ({"entities": True}, True),
        ({"entities": {"all": {"read": True}}}, True),
        ({"entities": {"entity_ids": {"camera.front": True}}}, False),
        ({}, False),
    ],
)
async def test_case_archive_requires_instance_wide_read_access(
    monkeypatch, policy, allowed
) -> None:
    """Cover regular users, global viewers, and camera-restricted users."""
    app = web.Application()
    app[KEY_HASS] = SimpleNamespace()
    request = make_mocked_request("GET", "/archive", app=app)
    request[KEY_HASS_USER] = SimpleNamespace(
        is_admin=False,
        permissions=PolicyPermissions(policy, PermissionLookup(None, None)),
    )
    resource = CaseArchiveResource(
        "https://provider.test/archive", {}, "case.zip", True
    )
    resolve = AsyncMock(return_value=resource)
    proxy = AsyncMock(return_value=web.Response())
    monkeypatch.setattr(
        cases_api,
        "runtime_from_hass",
        lambda hass: SimpleNamespace(
            cases=SimpleNamespace(async_resolve_archive=resolve)
        ),
    )
    monkeypatch.setattr(cases_api, "proxy_media_resource", proxy)

    if allowed:
        await cases_api.CaseArchiveView().get(request, "camera.front", "case-1")
        resolve.assert_awaited_once_with("camera.front", "case-1")
        proxy.assert_awaited_once()
    else:
        with pytest.raises(web.HTTPForbidden):
            await cases_api.CaseArchiveView().get(request, "camera.front", "case-1")
        resolve.assert_not_awaited()
        proxy.assert_not_awaited()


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


def _raw_case(case_id="case-1", name="Entrance", description="Notes"):
    return {
        "id": case_id,
        "name": name,
        "description": description,
        "created_at": 100,
        "updated_at": 150,
    }


def _patch_provider(monkeypatch, responses, *, supported=True):
    source = SimpleNamespace(
        base_url="https://house-frigate.local",
        config_entry=SimpleNamespace(entry_id="entry-house"),
        frigate_instance_id="House Frigate",
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.export_capabilities.async_resolve",
        AsyncMock(
            return_value=FrigateExportCapabilities(
                native_jobs=supported, cases=supported
            )
        ),
    )
    requests = AsyncMock(side_effect=responses)
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.cases.async_request_json",
        requests,
    )
    return source, requests


async def test_case_update_clears_notes_and_returns_authoritative_record(
    monkeypatch,
) -> None:
    source, requests = _patch_provider(
        monkeypatch, [{"success": True}, _raw_case(name="Updated", description="")]
    )
    hass = SimpleNamespace()
    result = await FrigateCasesProvider().async_update_case(
        hass, "camera.front", "case-1", CaseRequest("Updated", None)
    )
    assert result.name == "Updated"
    assert result.description == ""
    assert result.updated_time == 150
    assert requests.await_args_list == [
        call(
            hass,
            source,
            "PATCH",
            "api/cases/case-1",
            json_body={"name": "Updated", "description": ""},
        ),
        call(hass, source, "GET", "api/cases/case-1"),
    ]


async def test_case_delete_explicitly_preserves_exports(monkeypatch) -> None:
    source, requests = _patch_provider(monkeypatch, [_raw_case(), {"success": True}])
    hass = SimpleNamespace()
    await FrigateCasesProvider().async_delete_case(hass, "camera.front", "case-1")
    assert requests.await_args_list == [
        call(hass, source, "GET", "api/cases/case-1"),
        call(
            hass,
            source,
            "DELETE",
            "api/cases/case-1",
            params={"delete_exports": "false"},
        ),
    ]
    assert all("exports" not in str(args.args[3]) for args in requests.await_args_list)


async def test_case_delete_rejects_mismatched_lookup_without_mutation(
    monkeypatch,
) -> None:
    _, requests = _patch_provider(monkeypatch, [_raw_case(case_id="different-case")])
    with pytest.raises(HomeAssistantError, match="invalid case data"):
        await FrigateCasesProvider().async_delete_case(
            SimpleNamespace(), "camera.front", "case-1"
        )
    assert requests.await_count == 1
    assert requests.await_args.args[2] == "GET"


@pytest.mark.parametrize("operation", ["update", "delete"])
async def test_case_mutation_rejects_unsupported_frigate_and_failed_responses(
    monkeypatch, operation
) -> None:
    provider = FrigateCasesProvider()
    _, requests = _patch_provider(monkeypatch, [], supported=False)
    with pytest.raises(HomeAssistantError, match="0.18"):
        if operation == "update":
            await provider.async_update_case(
                SimpleNamespace(),
                "camera.front",
                "case-1",
                CaseRequest("Updated", None),
            )
        else:
            await provider.async_delete_case(
                SimpleNamespace(), "camera.front", "case-1"
            )
    requests.assert_not_awaited()
    responses = (
        [{"success": False}]
        if operation == "update"
        else [_raw_case(), {"success": False}]
    )
    _patch_provider(monkeypatch, responses)
    with pytest.raises(HomeAssistantError, match="did not complete"):
        if operation == "update":
            await provider.async_update_case(
                SimpleNamespace(),
                "camera.front",
                "case-1",
                CaseRequest("Updated", None),
            )
        else:
            await provider.async_delete_case(
                SimpleNamespace(), "camera.front", "case-1"
            )


async def test_case_service_keeps_same_ids_isolated_by_instance(monkeypatch) -> None:
    from custom_components.camera_optics.features.cases import CasesService
    from custom_components.camera_optics.providers.cases import CaseRecord, CaseScope

    async def scope(_hass, entity_id):
        suffix = entity_id.rsplit(".", 1)[1]
        return CaseScope(id=f"provider:{suffix}", name=suffix.title())

    provider = SimpleNamespace(
        async_case_scope=scope,
        async_update_case=AsyncMock(
            return_value=CaseRecord("same-id", "Updated", None, 100, 200)
        ),
        async_delete_case=AsyncMock(),
    )
    registry = SimpleNamespace(cases=lambda _platform: provider)
    monkeypatch.setattr(
        "custom_components.camera_optics.features.cases.er.async_get",
        lambda _hass: SimpleNamespace(
            async_get=lambda _entity_id: SimpleNamespace(platform="provider")
        ),
    )
    hass = SimpleNamespace()
    service = CasesService(hass, registry)
    updated = await service.async_update(
        "camera.street", "same-id", "  Updated  ", "  "
    )
    await service.async_delete("camera.house", "same-id")
    assert updated.scope_id == "provider:street"
    assert updated.entity_id == "camera.street"
    assert updated.scope_name == "Street"
    provider.async_update_case.assert_awaited_once_with(
        hass, "camera.street", "same-id", CaseRequest("Updated", None)
    )
    provider.async_delete_case.assert_awaited_once_with(hass, "camera.house", "same-id")


async def test_case_delete_query_is_sent_as_query_not_encoded_path(
    hass, aioclient_mock
) -> None:
    from custom_components.camera_optics.providers.frigate.http import (
        async_request_json,
    )

    source = SimpleNamespace(
        base_url="https://frigate.test/",
        client=SimpleNamespace(
            get_auth_headers=AsyncMock(
                return_value={"Authorization": "Bearer private"}
            ),
            validate_ssl=True,
        ),
    )
    aioclient_mock.delete(
        "https://frigate.test/api/cases/case-1?delete_exports=false",
        json={"success": True},
    )
    result = await async_request_json(
        hass, source, "DELETE", "api/cases/case-1", params={"delete_exports": "false"}
    )
    assert result == {"success": True}
    method, url, _data, headers = aioclient_mock.mock_calls[0]
    assert method == "DELETE"
    assert url.path == "/api/cases/case-1"
    assert url.query["delete_exports"] == "false"
    assert headers["Authorization"] == "Bearer private"
