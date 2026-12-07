"""Provider-neutral camera-group orchestration and authorized catalog projections."""

from __future__ import annotations

import asyncio
import base64
import json
from dataclasses import dataclass, replace
from uuid import uuid4

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ...extensions import ProviderRegistry
from ...providers.camera_groups import (
    CameraGroupScope,
    CameraGroupsProvider,
    ProviderCameraGroup,
)
from .models import (
    MAX_GROUPS,
    MAX_SCOPES,
    CameraGroupItem,
    CameraGroupsConflict,
    CameraGroupsScopeItem,
    CameraGroupsWindow,
    NativeGroupAliases,
    normalize_entities,
    normalize_name,
)
from .store import CameraGroupStore


@dataclass(frozen=True, slots=True)
class _Scope:
    provider: CameraGroupsProvider
    record: CameraGroupScope
    anchor: str
    available: bool = True


def _native_id(scope: str, native: str) -> str:
    token = (
        base64.urlsafe_b64encode(
            json.dumps([scope, native], separators=(",", ":")).encode()
        )
        .decode()
        .rstrip("=")
    )
    return f"provider:{token}"


class CameraGroupsService:
    """One integration-owned catalog; no frontend/card-owned persistence."""

    def __init__(self, hass: HomeAssistant, providers: ProviderRegistry) -> None:
        self._hass = hass
        self._providers = providers
        self._store = CameraGroupStore(hass)
        self._lock = asyncio.Lock()
        self._revision = 0
        self._custom: dict[str, CameraGroupItem] = {}
        self._scopes: dict[str, _Scope] = {}
        self._native: dict[str, tuple[str, ProviderCameraGroup]] = {}
        self._initialized_scopes: set[str] = set()
        self._aliases: NativeGroupAliases = {}

    async def async_setup(self) -> None:
        self._revision, self._custom, self._aliases = await self._store.async_load()

    async def async_list(
        self, entity_ids: list[str], allowed: set[str], can_manage: bool
    ) -> CameraGroupsWindow:
        async with self._lock:
            scope_ids = await self._discover(entity_ids)
            await self._refresh(scope_ids)
            return self._window(allowed, can_manage, scope_ids)

    async def async_save(
        self,
        expected_revision: int,
        name: str,
        entity_ids: list[str],
        *,
        group_id: str | None = None,
        scope_id: str | None = None,
    ) -> tuple[int, str]:
        name = normalize_name(name)
        members = normalize_entities(entity_ids)
        async with self._lock:
            native_before = self._native.get(group_id or "")
            if native_before is not None or scope_id is not None:
                await self._refresh(
                    {native_before[0] if native_before else scope_id or ""}
                )
            self._check_revision(expected_revision)
            previous = self._custom.get(group_id or "")
            registry = er.async_get(self._hass)
            if any(
                registry.async_get(entity) is None
                and self._hass.states.get(entity) is None
                and (previous is None or entity not in previous.entity_ids)
                for entity in members
            ):
                raise HomeAssistantError("Camera group member does not exist")
            if group_id is None and scope_id is None or group_id in self._custom:
                if group_id is not None and scope_id is not None:
                    raise HomeAssistantError("Camera group source cannot be changed")
                if group_id is None and len(self._custom) >= MAX_GROUPS:
                    raise HomeAssistantError("Custom camera group limit reached")
                group_id = group_id or f"custom:{uuid4().hex}"
                if any(
                    item.name.casefold() == name.casefold() and item.id != group_id
                    for item in self._custom.values()
                ):
                    raise HomeAssistantError("Custom camera group name already exists")
                custom = {
                    **self._custom,
                    group_id: CameraGroupItem(group_id, name, "custom", members),
                }
                await self._commit(custom)
                return self._revision, group_id
            native = self._native.get(group_id) if group_id is not None else None
            if group_id is not None and native is None:
                raise HomeAssistantError("Camera group no longer exists")
            if native is not None and not native[1].can_edit:
                raise HomeAssistantError(
                    "Native camera group cannot be edited through this API"
                )
            resolved_scope = native[0] if native else scope_id
            if scope_id is not None and resolved_scope != scope_id:
                raise HomeAssistantError("Camera group source cannot be changed")
            scope = self._scope(resolved_scope)
            if any(entity not in scope.record.entity_ids for entity in members):
                raise HomeAssistantError("Camera belongs to another group source")
            record = await scope.provider.async_save_group(
                self._hass,
                scope.anchor,
                native[1].id if native else None,
                name,
                members,
            )
            aliases = dict(self._aliases)
            if native:
                aliases.pop((scope.record.id, native[1].id), None)
            saved_id = group_id or self._identity(scope.record.id, record.id, aliases)
            if saved_id != _native_id(scope.record.id, record.id):
                aliases[(scope.record.id, record.id)] = saved_id
            previous_native = dict(self._native)
            if group_id:
                self._native.pop(group_id, None)
            self._native[saved_id] = (scope.record.id, record)
            await self._commit_native(previous_native, aliases)
            return self._revision, saved_id

    async def async_delete(self, expected_revision: int, group_id: str) -> int:
        async with self._lock:
            native_before = self._native.get(group_id)
            if native_before is not None:
                await self._refresh({native_before[0]})
            self._check_revision(expected_revision)
            previous_native = dict(self._native)
            aliases = dict(self._aliases)
            if group_id in self._custom:
                custom = {
                    key: item for key, item in self._custom.items() if key != group_id
                }
            elif native := self._native.get(group_id):
                if not native[1].can_edit:
                    raise HomeAssistantError(
                        "Native camera group cannot be removed through this API"
                    )
                scope = self._scope(native[0])
                await scope.provider.async_delete_group(
                    self._hass, scope.anchor, native[1].id
                )
                self._native.pop(group_id)
                aliases.pop((scope.record.id, native[1].id), None)
                custom = self._custom
            else:
                raise HomeAssistantError("Camera group no longer exists")
            try:
                await self._commit(custom, aliases)
            except BaseException:
                self._native = previous_native
                raise
            return self._revision

    async def _discover(self, entity_ids: list[str]) -> set[str]:
        discovered: set[str] = set()
        represented: set[str] = set()
        registry = er.async_get(self._hass)
        for entity_id in dict.fromkeys(entity_ids):
            if entity_id in represented:
                continue
            entity = registry.async_get(entity_id)
            provider = (
                self._providers.camera_groups(entity.platform) if entity else None
            )
            if provider is None:
                continue
            try:
                record = await provider.async_group_scope(self._hass, entity_id)
            except HomeAssistantError:
                continue
            if record is not None and (
                record.id in self._scopes or len(self._scopes) < MAX_SCOPES
            ):
                self._scopes[record.id] = _Scope(provider, record, entity_id)
                discovered.add(record.id)
                represented.update(record.entity_ids)
        return discovered

    async def _read_scope(
        self, scope: _Scope
    ) -> tuple[_Scope, tuple[ProviderCameraGroup, ...] | None]:
        registry = er.async_get(self._hass)
        anchor = registry.async_get(scope.anchor)
        if (
            anchor is None
            or self._providers.camera_groups(anchor.platform) is not scope.provider
        ):
            return replace(scope, available=False), None
        try:
            current = await scope.provider.async_group_scope(self._hass, scope.anchor)
            if current is None or current.id != scope.record.id:
                return replace(scope, available=False), None
            records = await scope.provider.async_list_groups(self._hass, scope.anchor)
            return replace(scope, record=current, available=True), records
        except HomeAssistantError:
            return replace(scope, available=False), None

    async def _refresh(self, scope_ids: set[str]) -> None:
        previous_native = dict(self._native)
        aliases = dict(self._aliases)
        initialized = set(self._initialized_scopes)
        changed = False
        semaphore = asyncio.Semaphore(4)

        async def read(
            scope_id: str, scope: _Scope
        ) -> tuple[str, _Scope, tuple[ProviderCameraGroup, ...] | None]:
            async with semaphore:
                current, records = await self._read_scope(scope)
                return scope_id, current, records

        results = await asyncio.gather(
            *(
                read(scope_id, scope)
                for scope_id, scope in self._scopes.items()
                if scope_id in scope_ids
            )
        )
        for scope_id, scope, records in results:
            self._scopes[scope_id] = scope
            if records is None:
                continue
            before = {
                key: item
                for key, (owner, item) in self._native.items()
                if owner == scope_id
            }
            records = records[:MAX_GROUPS]
            current_keys = {item.id for item in records}
            aliases = {
                key: value
                for key, value in aliases.items()
                if key[0] != scope_id or key[1] in current_keys
            }
            after = {
                self._identity(scope_id, item.id, aliases): item for item in records
            }
            if scope_id in self._initialized_scopes and before != after:
                changed = True
            self._initialized_scopes.add(scope_id)
            self._native = {
                key: item for key, item in self._native.items() if item[0] != scope_id
            }
            self._native.update({key: (scope_id, item) for key, item in after.items()})
        if changed or aliases != self._aliases:
            try:
                await self._commit_native(previous_native, aliases)
            except BaseException:
                self._initialized_scopes = initialized
                raise

    @staticmethod
    def _identity(scope: str, native: str, aliases: NativeGroupAliases) -> str:
        key = (scope, native)
        if group_id := aliases.get(key):
            return group_id
        group_id = _native_id(scope, native)
        # A recreated old source key must not steal a renamed group's identity.
        if group_id in aliases.values():
            group_id = f"provider:{uuid4().hex}"
            aliases[key] = group_id
        return group_id

    def _scope(self, scope_id: str | None) -> _Scope:
        scope = self._scopes.get(scope_id or "")
        if scope is None or not scope.available:
            raise HomeAssistantError(
                "Camera group source is unavailable; refresh the group list"
            )
        return scope

    def _check_revision(self, expected: int) -> None:
        if expected != self._revision:
            raise CameraGroupsConflict(
                "Camera groups changed in another editor; refresh before saving"
            )

    def _group_ids(self) -> list[str]:
        """Group titles have deterministic order; members keep their own order."""
        custom = sorted(
            self._custom, key=lambda key: (self._custom[key].name.casefold(), key)
        )
        native = sorted(
            self._native,
            key=lambda key: (
                self._scopes[self._native[key][0]].record.name.casefold(),
                self._native[key][1].order,
                self._native[key][1].name.casefold(),
                key,
            ),
        )
        return [*custom, *native]

    def _window(
        self, allowed: set[str], can_manage: bool, scope_ids: set[str]
    ) -> CameraGroupsWindow:
        groups: list[CameraGroupItem] = []
        for group_id in self._group_ids():
            if group_id in self._custom:
                item = self._custom[group_id]
            elif group_id in self._native:
                scope_id, record = self._native[group_id]
                if scope_id not in scope_ids:
                    continue
                scope = self._scopes[scope_id]
                item = CameraGroupItem(
                    group_id,
                    record.name,
                    "provider",
                    record.entity_ids,
                    record.unmapped_count,
                    scope_id,
                    scope.record.name,
                    provider_name=scope.record.provider_name,
                )
            else:
                continue
            members = tuple(entity for entity in item.entity_ids if entity in allowed)
            if not can_manage and not members:
                continue
            editable = can_manage and (
                item.source == "custom"
                or (
                    self._scopes[item.scope_id or ""].available
                    and self._native[group_id][1].can_edit
                )
            )
            groups.append(replace(item, entity_ids=members, can_edit=editable))
        scopes = tuple(
            CameraGroupsScopeItem(
                scope.record.id,
                scope.record.name,
                next(entity for entity in scope.record.entity_ids if entity in allowed),
                tuple(
                    entity for entity in scope.record.entity_ids if entity in allowed
                ),
                can_manage and scope.available,
                scope.available,
                scope.record.provider_name,
            )
            for scope in self._scopes.values()
            if scope.record.id in scope_ids
            and any(entity in allowed for entity in scope.record.entity_ids)
        )
        return CameraGroupsWindow(self._revision, can_manage, tuple(groups), scopes)

    async def _commit_native(
        self,
        previous: dict[str, tuple[str, ProviderCameraGroup]],
        aliases: NativeGroupAliases | None = None,
    ) -> None:
        try:
            await self._commit(self._custom, aliases)
        except BaseException:
            # A remote write may already have succeeded. Keep the old local
            # view so the next fresh read detects that change and invalidates
            # stale editors instead of silently accepting their old revision.
            self._native = previous
            raise

    async def _commit(
        self,
        custom: dict[str, CameraGroupItem],
        aliases: NativeGroupAliases | None = None,
    ) -> None:
        revision = self._revision + 1
        aliases = self._aliases if aliases is None else aliases
        await self._store.async_save(revision, custom, aliases)
        self._custom = custom
        self._aliases = aliases
        self._revision = revision
