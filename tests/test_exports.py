"""Tests for Frigate persistent export compatibility."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from homeassistant.core import Context
from homeassistant.exceptions import HomeAssistantError

from custom_components.camera_optics.providers.exports import (
    ExportMediaKind,
    ExportRecord,
    ExportRequest,
)
from custom_components.camera_optics.providers.frigate.export_capabilities import (
    FrigateExportCapabilities,
)
from custom_components.camera_optics.providers.frigate.exports import (
    FrigateExportsProvider,
    _normalize_export,
)


def test_frigate_export_normalization_is_camera_scoped() -> None:
    """Mixed Frigate responses expose only exports owned by the camera."""
    assert (
        _normalize_export(
            {
                "id": "export-1",
                "camera": "front",
                "name": "Visitor",
                "date": 1_794_352_800,
                "in_progress": False,
            },
            "front",
        )
        is not None
    )
    assert (
        _normalize_export(
            {
                "id": "export-2",
                "camera": "driveway",
                "name": "Vehicle",
                "date": 1_794_352_900,
                "in_progress": False,
            },
            "front",
        )
        is None
    )


def test_frigate_export_normalizes_case_membership() -> None:
    """Frigate 0.18 list responses expose case ownership as export_case."""
    record = _normalize_export(
        {
            "id": "export-1",
            "camera": "front",
            "name": "Visitor",
            "date": 1_794_352_800,
            "in_progress": False,
            "export_case": "case-1",
            "thumb_path": None,
        },
        "front",
        "frigate:entry-1",
    )

    assert record is not None
    assert record.case_id == "case-1"
    assert record.case_scope_id == "frigate:entry-1"


def test_frigate_export_normalizes_nested_case_membership() -> None:
    """A single-export response may expand the foreign-key case object."""
    record = _normalize_export(
        {
            "id": "export-1",
            "camera": "front",
            "name": "Visitor",
            "date": 1_794_352_800,
            "in_progress": False,
            "export_case": {"id": "case-1", "name": "Evidence"},
        },
        "front",
        "frigate:entry-1",
    )

    assert record is not None
    assert record.case_id == "case-1"


def test_frigate_export_normalizes_case_id_compatibility_field() -> None:
    """Frigate 0.18 responses may expose the foreign key with its column name."""
    record = _normalize_export(
        {
            "id": "export-1",
            "camera": "front",
            "name": "Visitor",
            "date": 1_794_352_800,
            "in_progress": False,
            "export_case_id": "case-1",
        },
        "front",
        "frigate:entry-1",
    )

    assert record is not None
    assert record.case_id == "case-1"
    assert record.case_scope_id == "frigate:entry-1"


@pytest.mark.parametrize("status", [404, 405])
async def test_delete_falls_back_to_frigate_017(monkeypatch, status: int) -> None:
    """A missing 0.18 bulk endpoint falls back to the 0.17 delete route."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    response = SimpleNamespace(status=status, release=Mock())
    request = AsyncMock(return_value=response)
    request_json = AsyncMock(return_value=None)
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(provider, "_validate_export", AsyncMock())
    monkeypatch.setattr(provider, "_request", request)
    monkeypatch.setattr(provider, "_request_json", request_json)

    await provider.async_delete_export(SimpleNamespace(), "camera.front", "export-1")

    request.assert_awaited_once_with(
        SimpleNamespace(),
        source,
        "POST",
        "api/exports/delete",
        json_body={"ids": ["export-1"]},
        accepted_errors={404, 405},
    )
    request_json.assert_awaited_once_with(
        SimpleNamespace(), source, "DELETE", "api/export/export-1"
    )


async def test_delete_uses_frigate_018_bulk_endpoint(monkeypatch) -> None:
    """A supported 0.18 bulk endpoint completes without the legacy request."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    response = SimpleNamespace(
        status=200,
        json=AsyncMock(return_value={"success": True}),
        release=Mock(),
    )
    request = AsyncMock(return_value=response)
    request_json = AsyncMock()
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(provider, "_validate_export", AsyncMock())
    monkeypatch.setattr(provider, "_request", request)
    monkeypatch.setattr(provider, "_request_json", request_json)

    await provider.async_delete_export(SimpleNamespace(), "camera.front", "export-1")

    request.assert_awaited_once()
    request_json.assert_not_awaited()
    response.release.assert_called_once()


async def test_frigate_018_assigns_and_removes_export_case(monkeypatch) -> None:
    """Case membership changes use Frigate's scoped native reassign endpoint."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    validate = AsyncMock(return_value={"export_case": None})
    request_json = AsyncMock(return_value={"success": True})
    monkeypatch.setattr(provider, "_validate_export", validate)
    monkeypatch.setattr(provider, "_request_json", request_json)

    await provider.async_assign_export_case(
        SimpleNamespace(), "camera.front", "export-1", "case-1"
    )

    request_json.assert_awaited_once_with(
        SimpleNamespace(),
        source,
        "POST",
        "api/exports/reassign",
        json_body={"ids": ["export-1"], "export_case_id": "case-1"},
    )

    validate.return_value = {"export_case": "case-1"}
    request_json.reset_mock()
    await provider.async_assign_export_case(
        SimpleNamespace(), "camera.front", "export-1", None
    )
    request_json.assert_awaited_once_with(
        SimpleNamespace(),
        source,
        "POST",
        "api/exports/reassign",
        json_body={"ids": ["export-1"], "export_case_id": None},
    )


@pytest.mark.parametrize(
    ("kind", "path", "expected_url", "expected_content_type"),
    [
        (
            "thumbnail",
            "/media/frigate/clips/export/front-1.webp",
            "https://frigate.local/clips/export/front-1.webp",
            "image/webp",
        ),
        (
            "thumbnail",
            "/media/frigate/clips/export/front-legacy.jpg",
            "https://frigate.local/clips/export/front-legacy.jpg",
            "image/jpeg",
        ),
        (
            "thumbnail",
            "/media/frigate/exports/front-legacy.jpg",
            "https://frigate.local/exports/front-legacy.jpg",
            "image/jpeg",
        ),
        (
            "video",
            "/media/frigate/exports/front-1.mp4",
            "https://frigate.local/exports/front-1.mp4",
            "video/mp4",
        ),
        (
            "video",
            "/media/frigate/exports/evidence/front-1.mp4",
            "https://frigate.local/exports/evidence/front-1.mp4",
            "video/mp4",
        ),
    ],
)
async def test_export_media_resolves_to_frigate_resource(
    monkeypatch,
    kind: ExportMediaKind,
    path: str,
    expected_url: str,
    expected_content_type: str,
) -> None:
    """Real provider media resolution builds a usable upstream URL."""
    provider = FrigateExportsProvider()
    client = SimpleNamespace(
        get_auth_headers=AsyncMock(return_value={"x-auth": "one"}),
        validate_ssl=False,
    )
    source = SimpleNamespace(
        base_url="https://frigate.local",
        camera_name="front",
        client=client,
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    provider._validate_export = AsyncMock(
        return_value={
            "id": "front-1",
            "camera": "front",
            "name": "Front visitor",
            "thumb_path" if kind == "thumbnail" else "video_path": path,
        }
    )

    resource = await provider.async_resolve_export_media(
        SimpleNamespace(), "camera.front", "front-1", kind
    )

    assert resource.url == expected_url
    assert resource.headers == {"x-auth": "one"}
    assert resource.content_type == expected_content_type
    assert resource.verify_ssl is False


async def test_export_validation_falls_back_to_compatible_list_endpoint(
    monkeypatch,
) -> None:
    """A Frigate variant without the single-item route retains media access."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    response = SimpleNamespace(status=404, release=Mock())
    provider._request = AsyncMock(return_value=response)
    provider._request_json = AsyncMock(
        return_value=[
            {
                "id": "front-1",
                "camera": "front",
                "video_path": "/media/frigate/exports/front-1.mp4",
            }
        ]
    )

    result = await provider._validate_export(SimpleNamespace(), source, "front-1")

    assert result["id"] == "front-1"
    response.release.assert_called_once()
    provider._request_json.assert_awaited_once_with(
        SimpleNamespace(), source, "GET", "api/exports"
    )


@pytest.mark.parametrize("status", [422, 500, 502, 503])
async def test_export_validation_falls_back_when_single_item_endpoint_fails(
    status: int,
) -> None:
    """Frigate list data remains authoritative when its item route fails."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    response = SimpleNamespace(status=status, release=Mock())
    provider._request = AsyncMock(return_value=response)
    provider._request_json = AsyncMock(
        return_value=[
            {
                "id": "front-1",
                "camera": "front",
                "video_path": "/media/frigate/exports/front-1.mp4",
                "export_case_id": "case-1",
            }
        ]
    )

    result = await provider._validate_export(SimpleNamespace(), source, "front-1")

    assert result["export_case_id"] == "case-1"
    response.release.assert_called_once()
    provider._request.assert_awaited_once_with(
        SimpleNamespace(),
        source,
        "GET",
        "api/exports/front-1",
        accepted_errors=set(range(500, 600)) | {404, 405, 422},
    )
    provider._request_json.assert_awaited_once_with(
        SimpleNamespace(), source, "GET", "api/exports"
    )


async def test_export_validation_falls_back_from_malformed_item_response() -> None:
    """A malformed successful item response cannot block usable list data."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    response = SimpleNamespace(
        status=200,
        json=AsyncMock(return_value={"message": "unexpected response"}),
        release=Mock(),
    )
    provider._request = AsyncMock(return_value=response)
    provider._request_json = AsyncMock(
        return_value=[
            {
                "id": "front-1",
                "camera": "front",
                "video_path": "/media/frigate/exports/front-1.mp4",
                "export_case_id": "case-1",
            }
        ]
    )

    result = await provider._validate_export(SimpleNamespace(), source, "front-1")

    assert result["id"] == "front-1"
    response.release.assert_called_once()
    provider._request_json.assert_awaited_once_with(
        SimpleNamespace(), source, "GET", "api/exports"
    )


async def test_default_name_matches_frigate_format(monkeypatch) -> None:
    """The editable title begins with Frigate's generated title format."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front_door")
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )

    name = await provider.async_default_export_name(
        SimpleNamespace(), "camera.front", 0, 65
    )

    assert name == "front door 1970-01-01 00:00:00 1970-01-01 00:01:05"


async def test_create_uses_frigate_integration_service(monkeypatch) -> None:
    """Creation delegates to Frigate's public Home Assistant entity service."""
    provider = FrigateExportsProvider()
    services = SimpleNamespace(
        has_service=Mock(return_value=True), async_call=AsyncMock()
    )
    hass = SimpleNamespace(services=services)
    source = SimpleNamespace(camera_name="front")
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.export_capabilities.async_resolve",
        AsyncMock(
            return_value=FrigateExportCapabilities(native_jobs=False, cases=False)
        ),
    )
    context = Context(user_id="user-1")
    created = ExportRecord(
        id="front-abc123",
        camera="front",
        name="Front visitor",
        created_time=101,
        in_progress=True,
        case_id=None,
        case_scope_id=None,
        revision="revision",
    )
    provider.async_list_exports = AsyncMock(side_effect=[(), (created,)])

    export_id = await provider.async_create_export(
        hass,
        "camera.front",
        ExportRequest(start_time=100.5, end_time=124.25, name="Front visitor"),
        context,
    )

    assert export_id == "front-abc123"
    services.async_call.assert_awaited_once_with(
        "frigate",
        "export_recording",
        {
            "playback_factor": "realtime",
            "start_time": "1970-01-01 00:01:40",
            "end_time": "1970-01-01 00:02:04",
            "name": "Front visitor",
        },
        blocking=True,
        context=context,
        target={"entity_id": "camera.front"},
    )


async def test_create_rejects_unverified_background_job(monkeypatch) -> None:
    """An accepted action is not success until its export enters the library."""
    provider = FrigateExportsProvider()
    services = SimpleNamespace(
        has_service=Mock(return_value=True), async_call=AsyncMock()
    )
    hass = SimpleNamespace(services=services)
    source = SimpleNamespace(camera_name="front")
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.export_capabilities.async_resolve",
        AsyncMock(
            return_value=FrigateExportCapabilities(native_jobs=False, cases=False)
        ),
    )
    provider.async_list_exports = AsyncMock(return_value=())
    sleep = AsyncMock()
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports._EXPORT_VERIFY_ATTEMPTS",
        2,
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.asyncio.sleep", sleep
    )

    with pytest.raises(
        HomeAssistantError,
        match="accepted the export request but did not create an export",
    ):
        await provider.async_create_export(
            hass,
            "camera.front",
            ExportRequest(start_time=100, end_time=124, name="Front visitor"),
            Context(user_id="user-1"),
        )

    services.async_call.assert_awaited_once()
    sleep.assert_awaited_once_with(1.0)


async def test_create_tolerates_transient_reconciliation_failure(monkeypatch) -> None:
    """A temporary list failure after acceptance does not report false failure."""
    provider = FrigateExportsProvider()
    services = SimpleNamespace(
        has_service=Mock(return_value=True), async_call=AsyncMock()
    )
    hass = SimpleNamespace(services=services)
    source = SimpleNamespace(camera_name="front")
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.export_capabilities.async_resolve",
        AsyncMock(
            return_value=FrigateExportCapabilities(native_jobs=False, cases=False)
        ),
    )
    created = ExportRecord(
        id="front-abc123",
        camera="front",
        name="Front visitor",
        created_time=101,
        in_progress=True,
        case_id=None,
        case_scope_id=None,
        revision="revision",
    )
    provider.async_list_exports = AsyncMock(
        side_effect=[(), HomeAssistantError("temporary failure"), (created,)]
    )

    export_id = await provider.async_create_export(
        hass,
        "camera.front",
        ExportRequest(start_time=100, end_time=124, name="Front visitor"),
        Context(user_id="user-1"),
    )

    assert export_id == "front-abc123"


async def test_create_uses_frigate_018_native_job(monkeypatch) -> None:
    """Frigate 0.18 returns its job ID without broad library reconciliation."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    request_json = AsyncMock(return_value={"export_id": "front-native"})
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.export_capabilities.async_resolve",
        AsyncMock(return_value=FrigateExportCapabilities(native_jobs=True, cases=True)),
    )
    monkeypatch.setattr(provider, "_request_json", request_json)
    provider.async_list_exports = AsyncMock()

    export_id = await provider.async_create_export(
        SimpleNamespace(),
        "camera.front",
        ExportRequest(start_time=100.5, end_time=124.25, name="Front visitor"),
        Context(user_id="user-1"),
    )

    assert export_id == "front-native"
    request_json.assert_awaited_once_with(
        SimpleNamespace(),
        source,
        "POST",
        "api/export/front/start/100.5/end/124.25",
        json_body={"source": "recordings", "name": "Front visitor"},
    )
    provider.async_list_exports.assert_not_awaited()


@pytest.mark.parametrize(
    ("camera", "status", "expected_state"),
    [
        ("front", "success", "completed"),
        ("front", "failed", "failed"),
        ("back", "running", None),
        (None, "running", None),
    ],
)
async def test_frigate_018_export_job_is_camera_scoped(
    monkeypatch, camera, status, expected_state
) -> None:
    """Job status is only returned for the owning camera, without raw errors."""
    provider = FrigateExportsProvider()
    source = SimpleNamespace(camera_name="front")
    response = SimpleNamespace(
        status=200,
        json=AsyncMock(
            return_value={
                "id": "front-native",
                "camera": camera,
                "status": status,
                "progress_percent": 100,
                "error_message": "Provider diagnostic details",
            }
        ),
        release=Mock(),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.async_resolve_source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.exports.export_capabilities.async_resolve",
        AsyncMock(return_value=FrigateExportCapabilities(native_jobs=True, cases=True)),
    )
    monkeypatch.setattr(provider, "_request", AsyncMock(return_value=response))

    job = await provider.async_export_job(
        SimpleNamespace(), "camera.front", "front-native"
    )

    if expected_state is None:
        assert job is None
        return
    assert job is not None
    assert job.state == expected_state
    assert job.progress_percent == 100
    assert job.error_message is None
