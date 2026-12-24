"""Shared camera groups retain provider ownership and authorized projections."""

from ast import literal_eval
from copy import deepcopy
from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.camera_optics.api.camera_groups import (
    ws_camera_groups_delete,
    ws_camera_groups_list,
    ws_camera_groups_save,
)
from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.camera_groups import (
    CameraGroupsConflict,
    CameraGroupsService,
)
from custom_components.camera_optics.features.camera_groups.models import (
    normalize_entities,
)
from custom_components.camera_optics.providers.camera_groups import (
    CameraGroupScope,
    ProviderCameraGroup,
)
from custom_components.camera_optics.providers.frigate.camera_groups import (
    FrigateCameraGroupsProvider,
    _Source,
)


@pytest.mark.parametrize("entity", ["camera.", "camera.door bell", "camera.doorbell\n"])
def test_camera_group_requires_valid_camera_entity_ids(entity: str) -> None:
    with pytest.raises(HomeAssistantError, match="Camera group members are invalid"):
        normalize_entities([entity])


class GroupProvider:
    def __init__(self, scopes: dict[str, CameraGroupScope]) -> None:
        self.scopes = scopes
        self.groups = {
            scope.id: [
                ProviderCameraGroup("outside", "Outside", scope.entity_ids, 1, 2)
            ]
            for scope in scopes.values()
        }
        self.saved: list[tuple[str, str | None, tuple[str, ...]]] = []
        self.deleted: list[tuple[str, str]] = []

    async def async_group_scope(self, hass, entity_id):
        return self.scopes[entity_id]

    async def async_list_groups(self, hass, entity_id):
        return tuple(self.groups[self.scopes[entity_id].id])

    async def async_save_group(self, hass, entity_id, group_id, name, entity_ids):
        scope_id = self.scopes[entity_id].id
        record = ProviderCameraGroup(name, name, entity_ids, 1, 2)
        self.groups[scope_id] = (
            [record if item.id == group_id else item for item in self.groups[scope_id]]
            if group_id
            else [*self.groups[scope_id], record]
        )
        self.saved.append((entity_id, group_id, entity_ids))
        return record

    async def async_delete_group(self, hass, entity_id, group_id):
        scope_id = self.scopes[entity_id].id
        self.groups[scope_id] = [
            item for item in self.groups[scope_id] if item.id != group_id
        ]
        self.deleted.append((entity_id, group_id))


def _service(hass: HomeAssistant):
    registry = er.async_get(hass)
    front = registry.async_get_or_create("camera", "group_test", "front").entity_id
    rear = registry.async_get_or_create("camera", "group_test", "rear").entity_id
    garage = registry.async_get_or_create("camera", "group_test", "garage").entity_id
    first = CameraGroupScope("first", "Server", (front, rear), "Test Provider")
    second = CameraGroupScope("second", "Server", (garage,), "Test Provider")
    provider = GroupProvider({front: first, rear: first, garage: second})
    providers = ProviderRegistry()
    provider.unregister = providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="test",
            entity_platforms=frozenset({"group_test"}),
            camera_groups=provider,
        )
    )
    service = CameraGroupsService(hass, providers)
    service._store._store.async_save = AsyncMock(wraps=service._store._store.async_save)
    return service, provider, (front, rear, garage)


async def test_custom_groups_persist_once_and_reject_stale_edits(hass):
    service, _, (front, rear, _) = _service(hass)
    revision, group_id = await service.async_save(0, " Home ", [front, rear, front])
    assert revision == 1
    window = await service.async_list([front], {front, rear}, True)
    assert window.groups[0].id == group_id
    assert window.groups[0].name == "Home"
    assert window.groups[0].provider_name is None
    assert window.groups[0].entity_ids == (front, rear)
    with pytest.raises(CameraGroupsConflict):
        await service.async_save(0, "Stale", [front], group_id=group_id)
    restored = CameraGroupsService(hass, ProviderRegistry())
    await restored.async_setup()
    loaded = await restored.async_list([], {front, rear}, True)
    assert loaded.revision == revision
    assert loaded.groups[0].id == group_id
    assert loaded.groups[0].entity_ids == (front, rear)


async def test_native_scope_isolation_and_all_authorized_members(hass):
    service, provider, (front, rear, garage) = _service(hass)
    window = await service.async_list([front, garage], {front, rear, garage}, True)
    assert len(window.groups) == 2
    assert window.groups[0].id != window.groups[1].id
    first = next(item for item in window.groups if item.scope_id == "first")
    assert first.entity_ids == (front, rear)
    assert first.unmapped_count == 1
    assert first.provider_name == "Test Provider"
    assert window.scopes[0].provider_name == "Test Provider"
    with pytest.raises(HomeAssistantError, match="another group source"):
        await service.async_save(
            window.revision, "Outside", [garage], group_id=first.id
        )
    revision, new_id = await service.async_save(
        window.revision, "Renamed", [rear], group_id=first.id
    )
    assert provider.saved == [(front, "outside", (rear,))]
    assert new_id == first.id
    await service.async_delete(revision, new_id)
    assert provider.deleted == [(front, "Renamed")]
    assert len(provider.groups["second"]) == 1


async def test_native_rename_keeps_selected_identity_across_restart_and_recreation(
    hass,
):
    service, provider, (front, rear, _) = _service(hass)
    initial = await service.async_list([front], {front, rear}, True)
    selected = initial.groups[0].id
    revision, saved_id = await service.async_save(
        initial.revision, "Renamed", [rear, front], group_id=selected
    )
    assert saved_id == selected
    refreshed = await service.async_list([front], {front, rear}, True)
    assert refreshed.revision == revision
    assert [(item.id, item.name, item.entity_ids) for item in refreshed.groups] == [
        (selected, "Renamed", (rear, front))
    ]
    restored = CameraGroupsService(hass, service._providers)
    await restored.async_setup()
    loaded = await restored.async_list([front], {front, rear}, True)
    assert loaded.groups[0].id == selected
    # Recreating the old native key cannot steal the existing selected identity.
    provider.groups["first"].append(ProviderCameraGroup("outside", "Outside", (front,)))
    recreated = await restored.async_list([front], {front, rear}, True)
    assert len({item.id for item in recreated.groups}) == 2
    assert (
        next(item for item in recreated.groups if item.name == "Renamed").id == selected
    )
    again = CameraGroupsService(hass, service._providers)
    await again.async_setup()
    assert (
        await again.async_list([front], {front, rear}, True)
    ).groups == recreated.groups
    # A rename outside CameraOptics has no trusted identity correlation.
    provider.groups["first"] = [
        replace(item, id="External", name="External") if item.id == "Renamed" else item
        for item in provider.groups["first"]
    ]
    external = await again.async_list([front], {front, rear}, True)
    assert selected not in {item.id for item in external.groups}
    assert ("first", "Renamed") not in again._aliases


async def test_external_native_changes_invalidate_optimistic_revision(hass):
    service, provider, (front, rear, _) = _service(hass)
    window = await service.async_list([front], {front, rear}, True)
    provider.groups["first"][0] = replace(
        provider.groups["first"][0], entity_ids=(rear,)
    )
    with pytest.raises(CameraGroupsConflict):
        await service.async_save(
            window.revision, "Overwrite", [front], group_id=window.groups[0].id
        )
    assert not provider.saved


async def test_nonadmin_group_projection_hides_forbidden_members(hass):
    service, _, (front, rear, garage) = _service(hass)
    revision, _ = await service.async_save(0, "Hidden", [garage])
    await service.async_save(revision, "Shared", [front, rear])
    window = await service.async_list([front, garage], {front}, False)
    assert window.can_manage is False
    assert all(group.entity_ids == (front,) for group in window.groups)
    assert all(not group.can_edit for group in window.groups)
    assert [scope.id for scope in window.scopes] == ["first"]
    assert window.scopes[0].entity_ids == (front,)


async def test_failed_storage_keeps_custom_revision_and_membership(hass):
    service, _, (front, _, _) = _service(hass)
    service._store._store.async_save.side_effect = OSError("Disk unavailable")
    with pytest.raises(OSError):
        await service.async_save(0, "New", [front])
    service._store._store.async_save.side_effect = None
    window = await service.async_list([], {front}, True)
    assert window.revision == 0
    assert not window.groups


@pytest.mark.parametrize(
    ("members", "expected"),
    [
        ([], ["birdseye", "not_in_ha"]),
        (["camera.front"], ["front", "birdseye", "not_in_ha"]),
        (["camera.rear", "camera.front"], ["rear", "birdseye", "front", "not_in_ha"]),
    ],
)
async def test_frigate_targeted_save_preserves_metadata_and_unmapped_members(
    monkeypatch, members, expected
):
    source = _Source(
        "http://frigate",
        Mock(),
        "entry",
        "Home",
        {"camera.front": "front", "camera.rear": "rear"},
    )
    groups = {
        "Outside": {
            "cameras": ["front", "birdseye", "rear", "not_in_ha"],
            "icon": "LuHouse",
            "order": 7,
        },
        "Other": {"cameras": ["rear"], "order": 2},
    }
    request = AsyncMock(return_value={"success": True})
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._groups",
        AsyncMock(return_value=groups),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups.async_request_json",
        request,
    )
    saved = await FrigateCameraGroupsProvider().async_save_group(
        Mock(), "camera.front", "Outside", "Outside", tuple(members)
    )
    params = request.call_args.kwargs["params"]
    assert request.call_args.args[2:4] == ("PUT", "api/config/set")
    assert request.call_args.kwargs["json_body"] == {"requires_restart": 0}
    assert params == [("camera_groups.Outside.cameras", name) for name in expected]
    assert saved.entity_ids == tuple(members)
    assert groups["Outside"]["icon"] == "LuHouse"
    assert groups["Other"]["cameras"] == ["rear"]
    assert saved.unmapped_count == 2
    assert saved.order == 7


async def test_frigate_rename_preserves_icon_order_and_rejects_foreign_members(
    monkeypatch,
):
    source = _Source(
        "http://frigate", Mock(), "entry", "Home", {"camera.front": "front"}
    )
    groups = {"Outside": {"cameras": ["front"], "icon": "LuHouse", "order": 7}}
    request = AsyncMock(return_value={"success": True})
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._groups",
        AsyncMock(return_value=groups),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups.async_request_json",
        request,
    )
    provider = FrigateCameraGroupsProvider()
    with pytest.raises(HomeAssistantError, match="another group source"):
        await provider.async_save_group(
            Mock(), "camera.front", "Outside", "Renamed", ("camera.foreign",)
        )
    await provider.async_save_group(
        Mock(), "camera.front", "Outside", "Renamed", ("camera.front",)
    )
    assert request.call_args.kwargs["params"] == [
        ("camera_groups.Outside", ""),
        ("camera_groups.Renamed.cameras", "['front']"),
        ("camera_groups.Renamed.icon", "LuHouse"),
        ("camera_groups.Renamed.order", "7"),
    ]


async def test_frigate_group_writes_are_immediately_visible_through_api_cache(
    monkeypatch,
):
    """Model Frigate's five-second nginx GET cache, not a fake UI update."""
    auth = {"Authorization": "Bearer test"}
    source = _Source(
        "http://frigate",
        SimpleNamespace(
            get_auth_headers=AsyncMock(return_value=auth), validate_ssl=True
        ),
        "entry",
        "Home",
        {"camera.front": "front", "camera.rear": "rear"},
    )
    groups = {
        "Outside": {
            "cameras": ["front", "birdseye", "rear"],
            "icon": "LuHouse",
            "order": 7,
        }
    }
    cached = deepcopy(groups)
    writes = []

    async def request(method, url, **kwargs):
        assert kwargs["headers"]["Authorization"] == "Bearer test"
        if method == "GET":
            assert url.path == "/api/config"
            payload = {
                "camera_groups": deepcopy(
                    groups if kwargs["headers"].get("X-Cache-Bypass") else cached
                )
            }
        else:
            assert method == "PUT" and url.path == "/api/config/set"
            assert kwargs["json"] == {"requires_restart": 0}
            params = kwargs["params"]
            pairs = list(params.items()) if isinstance(params, dict) else params
            writes.extend(pairs)
            camera_lists = {}
            for key, value in pairs:
                parts = key.split(".")
                assert parts[0] == "camera_groups"
                if len(parts) == 2:
                    assert value == ""
                    groups.pop(parts[1])
                elif parts[2] == "cameras":
                    camera_lists.setdefault(parts[1], []).append(value)
                else:
                    groups.setdefault(parts[1], {})[parts[2]] = (
                        int(value) if parts[2] == "order" else value
                    )
            for name, members in camera_lists.items():
                groups.setdefault(name, {})["cameras"] = (
                    literal_eval(members[0]) if len(members) == 1 else members
                )
            payload = {"success": True}
        return SimpleNamespace(
            status=200,
            raise_for_status=Mock(),
            json=AsyncMock(return_value=payload),
            release=Mock(),
        )

    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.http.async_get_clientsession",
        Mock(return_value=SimpleNamespace(request=AsyncMock(side_effect=request))),
    )
    provider = FrigateCameraGroupsProvider()
    scope = await provider.async_group_scope(Mock(), "camera.front")
    assert scope.provider_name == "Frigate"
    assert scope.name == "Home"
    assert scope.id == "frigate:entry"
    initial = await provider.async_list_groups(Mock(), "camera.front")
    assert initial[0].entity_ids == ("camera.front", "camera.rear")
    await provider.async_save_group(
        Mock(), "camera.front", "Outside", "Renamed", ("camera.rear", "camera.front")
    )
    refreshed = await provider.async_list_groups(Mock(), "camera.front")
    assert [item.name for item in refreshed] == ["Renamed"]
    assert refreshed[0].entity_ids == ("camera.rear", "camera.front")
    assert groups["Renamed"]["cameras"] == ["rear", "birdseye", "front"]
    assert groups["Renamed"]["icon"] == "LuHouse"
    assert groups["Renamed"]["order"] == 7
    await provider.async_delete_group(Mock(), "camera.front", "Renamed")
    assert await provider.async_list_groups(Mock(), "camera.front") == ()
    assert all(key.startswith("camera_groups.") for key, _ in writes)
    assert auth == {"Authorization": "Bearer test"}


def _connection(admin=True, allowed=True):
    return SimpleNamespace(
        user=SimpleNamespace(
            is_admin=admin, permissions=SimpleNamespace(check_entity=lambda *_: allowed)
        ),
        send_error=Mock(),
        send_result=Mock(),
    )


@pytest.mark.parametrize(
    "handler,message",
    [
        (
            ws_camera_groups_save,
            {"id": 8, "revision": 0, "name": "New", "entity_ids": []},
        ),
        (ws_camera_groups_delete, {"id": 8, "revision": 0, "group_id": "custom:one"}),
    ],
)
async def test_group_mutations_require_ha_admin_before_provider_work(
    hass, monkeypatch, handler, message
):
    runtime = Mock()
    monkeypatch.setattr(
        "custom_components.camera_optics.api.camera_groups.runtime_from_hass", runtime
    )
    connection = _connection(admin=False)
    await handler.__wrapped__(hass, connection, message)
    connection.send_error.assert_called_once()
    runtime.assert_not_called()


async def test_group_list_filters_authorization_and_keeps_ws_message_id_separate(
    hass, monkeypatch
):
    service, _, (front, rear, _) = _service(hass)
    runtime = SimpleNamespace(camera_groups=service)
    monkeypatch.setattr(
        "custom_components.camera_optics.api.camera_groups.runtime_from_hass",
        lambda _: runtime,
    )
    connection = _connection()
    await ws_camera_groups_save.__wrapped__(
        hass,
        connection,
        {"id": 12, "revision": 0, "name": "Home", "entity_ids": [front, rear]},
    )
    group = connection.send_result.call_args.args[1]["id"]
    assert group.startswith("custom:")
    connection.send_result.reset_mock()
    await ws_camera_groups_list.__wrapped__(
        hass, connection, {"id": 13, "entity_ids": [front]}
    )
    assert connection.send_result.call_args.args[0] == 13
    assert connection.send_result.call_args.args[1]["groups"][0]["entity_ids"] == (
        front,
        rear,
    )


async def test_native_refresh_storage_failure_still_rejects_stale_editor(hass):
    service, provider, (front, rear, _) = _service(hass)
    initial = await service.async_list([front], {front, rear}, True)
    provider.groups["first"][0] = replace(
        provider.groups["first"][0], entity_ids=(rear,)
    )
    service._store._store.async_save.side_effect = OSError("Disk full")
    with pytest.raises(OSError):
        await service.async_list([front], {front, rear}, True)
    service._store._store.async_save.side_effect = None
    with pytest.raises(CameraGroupsConflict):
        await service.async_save(
            initial.revision, "Stale", [front], group_id=initial.groups[0].id
        )
    assert not provider.saved


@pytest.mark.parametrize("operation", ["save", "delete"])
async def test_native_write_storage_failure_reconciles_before_another_write(
    hass, operation
):
    service, provider, (front, rear, _) = _service(hass)
    initial = await service.async_list([front], {front, rear}, True)
    service._store._store.async_save.side_effect = OSError("Disk full")
    with pytest.raises(OSError):
        if operation == "save":
            await service.async_save(
                initial.revision, "Renamed", [rear], group_id=initial.groups[0].id
            )
        else:
            await service.async_delete(initial.revision, initial.groups[0].id)
    service._store._store.async_save.side_effect = None
    with pytest.raises(CameraGroupsConflict):
        await service.async_save(
            initial.revision, "Stale", [front], group_id=initial.groups[0].id
        )
    assert len(provider.saved) == (1 if operation == "save" else 0)
    assert len(provider.deleted) == (1 if operation == "delete" else 0)


async def test_unregister_stops_new_native_provider_work(hass):
    service, provider, (front, rear, _) = _service(hass)
    initial = await service.async_list([front], {front, rear}, True)
    provider.unregister()
    provider.async_list_groups = AsyncMock(
        side_effect=AssertionError("Unregistered provider called")
    )
    current = await service.async_list([front], {front, rear}, True)
    assert not current.groups
    assert not current.scopes
    with pytest.raises(HomeAssistantError, match="unavailable"):
        await service.async_save(
            initial.revision, "Stale", [front], group_id=initial.groups[0].id
        )
    provider.async_list_groups.assert_not_called()


async def test_anchor_reassigned_instance_cannot_redirect_existing_group_write(hass):
    service, provider, (front, rear, garage) = _service(hass)
    initial = await service.async_list([front], {front, rear, garage}, True)
    provider.scopes[front] = provider.scopes[garage]
    provider.async_list_groups = AsyncMock(
        side_effect=AssertionError("Foreign instance read")
    )
    with pytest.raises(HomeAssistantError, match="unavailable"):
        await service.async_delete(initial.revision, initial.groups[0].id)
    assert not provider.deleted
    provider.async_list_groups.assert_not_called()


async def test_group_members_validate_existence_and_preserve_missing_saved_members(
    hass,
):
    service, _, (front, rear, _) = _service(hass)
    with pytest.raises(HomeAssistantError, match="does not exist"):
        await service.async_save(0, "Unknown", ["camera.unknown"])
    revision, group_id = await service.async_save(0, "Home", [front, rear])
    er.async_get(hass).async_remove(rear)
    revision, _ = await service.async_save(
        revision, "Renamed", [front, rear], group_id=group_id
    )
    assert revision == 2


async def test_nonadmin_scope_anchor_is_authorized_even_after_admin_discovery(hass):
    service, _, (front, rear, _) = _service(hass)
    await service.async_list([front], {front, rear}, True)
    window = await service.async_list([rear], {rear}, False)
    assert window.scopes[0].entity_id == rear
    assert window.scopes[0].entity_ids == (rear,)


async def test_ha_swallowed_atomic_write_failure_never_advances_group_revision(
    hass, monkeypatch
):
    from homeassistant.util.file import WriteError

    service, _, (front, _, _) = _service(hass)
    monkeypatch.setattr(
        service._store._store,
        "_async_write_data",
        AsyncMock(side_effect=WriteError("Disk full")),
    )
    with pytest.raises(HomeAssistantError, match="persisted"):
        await service.async_save(0, "Home", [front])
    window = await service.async_list([], {front}, True)
    assert window.revision == 0
    assert window.groups == ()


async def test_local_custom_member_reordering_does_not_query_native_servers(hass):
    service, provider, (front, rear, _) = _service(hass)
    await service.async_list([front], {front, rear}, True)
    provider.async_list_groups = AsyncMock(
        side_effect=AssertionError("Unrelated native network work")
    )
    revision, custom = await service.async_save(0, "Home", [front])
    revision, _ = await service.async_save(
        revision, "Home", [rear, front], group_id=custom
    )
    await service.async_delete(revision, custom)
    provider.async_list_groups.assert_not_called()


async def test_context_catalog_never_depends_on_another_cards_previous_discovery(hass):
    service, _, (front, rear, garage) = _service(hass)
    await service.async_list([front, garage], {front, rear, garage}, True)
    window = await service.async_list([front], {front, rear, garage}, True)
    assert [group.scope_id for group in window.groups] == ["first"]
    assert [scope.id for scope in window.scopes] == ["first"]


async def test_all_cameras_api_discovers_every_authorized_instance(hass, monkeypatch):
    service, _, (front, rear, garage) = _service(hass)
    monkeypatch.setattr(
        "custom_components.camera_optics.api.camera_groups.runtime_from_hass",
        lambda _: SimpleNamespace(camera_groups=service),
    )
    connection = _connection()
    await ws_camera_groups_list.__wrapped__(
        hass, connection, {"id": 25, "entity_ids": [front], "all_cameras": True}
    )
    result = connection.send_result.call_args.args[1]
    assert {scope["id"] for scope in result["scopes"]} == {"first", "second"}
    assert {entity for scope in result["scopes"] for entity in scope["entity_ids"]} == {
        front,
        rear,
        garage,
    }


async def test_custom_member_order_is_shared_persisted_and_revision_guarded(hass):
    service, _, (front, rear, garage) = _service(hass)
    revision, group_id = await service.async_save(0, "Home", [front, rear, garage])
    updated_revision, _ = await service.async_save(
        revision, "Home", [garage, front, rear], group_id=group_id
    )
    window = await service.async_list([], {front, rear, garage}, True)
    assert window.groups[0].entity_ids == (garage, front, rear)
    assert updated_revision == revision + 1
    with pytest.raises(CameraGroupsConflict):
        await service.async_save(
            revision, "Home", [front, rear, garage], group_id=group_id
        )
    restored, _, _ = _service(hass)
    await restored.async_setup()
    shared = await restored.async_list([], {front, rear, garage}, True)
    assert shared.groups[0].entity_ids == (garage, front, rear)
    stored = service._store._store.async_save.call_args.args[0]
    assert "order" not in stored


async def test_legacy_group_tile_order_is_ignored_without_discarding_member_order(hass):
    service, _, (front, rear, _) = _service(hass)
    await service._store._store.async_save(
        {
            "revision": 7,
            "groups": [
                {"id": "custom:home", "name": "Home", "entity_ids": [rear, front]}
            ],
            "order": ["provider:obsolete", "custom:home"],
        }
    )
    restored, _, _ = _service(hass)
    await restored.async_setup()
    window = await restored.async_list([], {front, rear}, True)
    assert window.revision == 7
    assert window.groups[0].entity_ids == (rear, front)
    await restored.async_save(7, "Renamed", [rear, front], group_id="custom:home")
    assert "order" not in restored._store._store.async_save.call_args.args[0]


async def test_native_members_list_uses_source_group_order_not_ha_registry_order(
    monkeypatch,
):
    source = _Source(
        "http://frigate",
        Mock(),
        "entry",
        "Home",
        {"camera.front": "front", "camera.rear": "rear"},
    )
    groups = {
        "Outside": {
            "cameras": ["rear", "birdseye", "front"],
            "icon": "LuHouse",
            "order": 7,
        }
    }
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._groups",
        AsyncMock(return_value=groups),
    )
    records = await FrigateCameraGroupsProvider().async_list_groups(
        Mock(), "camera.front"
    )
    assert records[0].entity_ids == ("camera.rear", "camera.front")
    assert records[0].unmapped_count == 1
    assert records[0].order == 7


async def test_external_native_member_reordering_invalidates_stale_editor(hass):
    service, provider, (front, rear, _) = _service(hass)
    initial = await service.async_list([front], {front, rear}, True)
    provider.groups["first"][0] = replace(
        provider.groups["first"][0], entity_ids=(rear, front)
    )
    with pytest.raises(CameraGroupsConflict):
        await service.async_save(
            initial.revision, "Outside", [front, rear], group_id=initial.groups[0].id
        )
    assert not provider.saved
    current = await service.async_list([front], {front, rear}, True)
    assert current.groups[0].entity_ids == (rear, front)


async def test_native_reordering_keeps_existing_group_name_and_other_settings(
    monkeypatch,
):
    source = _Source(
        "http://frigate",
        Mock(),
        "entry",
        "Home",
        {"camera.front": "front", "camera.rear": "rear"},
    )
    groups = {
        "Front Yard": {
            "cameras": ["front", "birdseye", "rear"],
            "icon": "LuHouse",
            "order": 7,
        }
    }
    request = AsyncMock(return_value={"success": True})
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._source",
        AsyncMock(return_value=source),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups._groups",
        AsyncMock(return_value=groups),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.camera_groups.async_request_json",
        request,
    )
    saved = await FrigateCameraGroupsProvider().async_save_group(
        Mock(),
        "camera.front",
        "Front Yard",
        "Front Yard",
        ("camera.rear", "camera.front"),
    )
    assert saved.id == "Front Yard"
    assert saved.entity_ids == ("camera.rear", "camera.front")
    assert request.call_args.kwargs["params"] == [
        ("camera_groups.Front Yard.cameras", "rear"),
        ("camera_groups.Front Yard.cameras", "birdseye"),
        ("camera_groups.Front Yard.cameras", "front"),
    ]
