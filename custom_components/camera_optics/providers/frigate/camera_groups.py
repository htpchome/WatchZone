"""Frigate camera groups through its targeted, restart-free configuration API."""

from dataclasses import dataclass
from typing import Any

from homeassistant.const import CONF_URL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..camera_groups import CameraGroupScope, ProviderCameraGroup
from ..frigate_integration import FrigateClient, async_get_frigate_runtime
from .http import async_request_json


@dataclass(frozen=True, slots=True)
class _Source:
    base_url: str
    client: FrigateClient
    entry_id: str
    name: str
    cameras: dict[str, str]


def _mapped_cameras(hass: HomeAssistant, entry_id: str) -> dict[str, str]:
    cameras: dict[str, str] = {}
    for item in er.async_get(hass).entities.values():
        if (
            item.domain != "camera"
            or item.platform != "frigate"
            or item.config_entry_id != entry_id
        ):
            continue
        state = hass.states.get(item.entity_id)
        name = state.attributes.get("camera_name") if state else None
        if isinstance(name, str) and name.strip():
            cameras[item.entity_id] = name.strip()
    return cameras


async def _source(hass: HomeAssistant, entity_id: str) -> _Source:
    entry = er.async_get(hass).async_get(entity_id)
    if entry is None or entry.platform != "frigate" or entry.config_entry_id is None:
        raise HomeAssistantError("Camera has no native group source")
    config_entry = hass.config_entries.async_get_entry(entry.config_entry_id)
    if config_entry is None or not isinstance(config_entry.data.get(CONF_URL), str):
        raise HomeAssistantError("Camera group source is unavailable")
    client, instance_id = await async_get_frigate_runtime(hass, config_entry)
    if client is None:
        raise HomeAssistantError("Camera group source is unavailable")
    return _Source(
        config_entry.data[CONF_URL],
        client,
        config_entry.entry_id,
        config_entry.title or instance_id or "Frigate",
        _mapped_cameras(hass, config_entry.entry_id),
    )


async def _groups(hass: HomeAssistant, source: _Source) -> dict[str, Any]:
    # Frigate's nginx caches API GETs for five seconds, including config.
    # Its supported bypass is required for read-after-write and revision checks.
    config = await async_request_json(
        hass, source, "GET", "api/config", bypass_cache=True
    )
    groups = config.get("camera_groups") if isinstance(config, dict) else None
    if not isinstance(groups, dict):
        raise HomeAssistantError("Native camera groups are not available")
    if len(groups) > 256:
        raise HomeAssistantError("Camera group source exceeds the supported limit")
    return groups


def _members(raw: object) -> tuple[str, ...]:
    if isinstance(raw, str):
        return (raw,)
    return (
        tuple(value for value in raw if isinstance(value, str))
        if isinstance(raw, list)
        else ()
    )


def _record(name: str, raw: object, source: _Source) -> ProviderCameraGroup | None:
    if not isinstance(raw, dict):
        return None
    members = _members(raw.get("cameras"))
    known = set(source.cameras.values())
    order = raw.get("order", 0)
    return ProviderCameraGroup(
        id=name,
        name=name,
        entity_ids=tuple(
            entity
            for camera in dict.fromkeys(members)
            for entity, native_camera in source.cameras.items()
            if native_camera == camera
        ),
        unmapped_count=sum(camera not in known for camera in members),
        order=order if isinstance(order, int) and not isinstance(order, bool) else 0,
        can_edit=bool(
            name
            and "." not in name
            and not name.isdecimal()
            and name.casefold() != "default"
        ),
    )


class FrigateCameraGroupsProvider:
    """Keep native metadata and other groups intact on each targeted edit."""

    async def async_group_scope(
        self, hass: HomeAssistant, entity_id: str
    ) -> CameraGroupScope:
        source = await _source(hass, entity_id)
        return CameraGroupScope(
            f"frigate:{source.entry_id}",
            source.name,
            tuple(source.cameras),
            provider_name="Frigate",
        )

    async def async_list_groups(
        self, hass: HomeAssistant, entity_id: str
    ) -> tuple[ProviderCameraGroup, ...]:
        source = await _source(hass, entity_id)
        groups = await _groups(hass, source)
        return tuple(
            sorted(
                (
                    record
                    for name, raw in groups.items()
                    if isinstance(name, str)
                    and (record := _record(name, raw, source)) is not None
                ),
                key=lambda group: (group.order, group.name.casefold()),
            )
        )

    async def async_save_group(
        self,
        hass: HomeAssistant,
        entity_id: str,
        group_id: str | None,
        name: str,
        entity_ids: tuple[str, ...],
    ) -> ProviderCameraGroup:
        source = await _source(hass, entity_id)
        groups = await _groups(hass, source)
        # Reordering members must not rename an existing hand-authored key.
        name = name if name == group_id else "_".join(name.split())
        if (
            not name
            or "." in name
            or name.casefold() == "default"
            or name.isdecimal()
            or any(ord(char) < 32 for char in name)
        ):
            raise HomeAssistantError("Native group name is not valid")
        if group_id is not None and group_id not in groups:
            raise HomeAssistantError("Native camera group no longer exists")
        if name != group_id and name in groups:
            raise HomeAssistantError("Native camera group name already exists")
        if any(entity not in source.cameras for entity in entity_ids):
            raise HomeAssistantError("Camera belongs to another group source")
        raw = groups.get(group_id, {}) if group_id is not None else {}
        if not isinstance(raw, dict):
            raise HomeAssistantError("Native camera group is invalid")
        known = set(source.cameras.values())
        requested = iter(dict.fromkeys(source.cameras[entity] for entity in entity_ids))
        members: list[str] = []
        for camera in _members(raw.get("cameras")):
            if camera not in known:
                members.append(camera)
            elif (replacement := next(requested, None)) is not None:
                members.append(replacement)
        members.extend(requested)
        # Preserve icon/order and native members (including Birdseye) absent
        # from HA's entity map. Only group fields are targeted, never full config.
        next_group = {**raw, "cameras": members}
        if group_id is None:
            next_group.update(
                icon="LuVideo",
                order=max(
                    (
                        value.get("order", 0)
                        for value in groups.values()
                        if isinstance(value, dict)
                        and isinstance(value.get("order", 0), int)
                    ),
                    default=0,
                )
                + 1,
            )
        prefix = f"camera_groups.{name}"
        params: list[tuple[str, str]] = []
        if group_id is not None and group_id != name:
            if "." in group_id or set(raw) - {"cameras", "icon", "order"}:
                raise HomeAssistantError(
                    "Native group cannot be renamed through this API"
                )
            params.append((f"camera_groups.{group_id}", ""))
        # Frigate 0.16 treats comma-containing values as strings. Its own UI
        # sends repeated camera keys, not JSON objects or comma-separated names.
        if len(members) > 1:
            params.extend((f"{prefix}.cameras", camera) for camera in members)
        else:
            params.append((f"{prefix}.cameras", repr(members)))
        if group_id is None or group_id != name:
            params.extend(
                [
                    (f"{prefix}.icon", str(next_group.get("icon", "LuVideo"))),
                    (f"{prefix}.order", str(next_group.get("order", 0))),
                ]
            )
        result = await async_request_json(
            hass,
            source,
            "PUT",
            "api/config/set",
            params=params,
            json_body={"requires_restart": 0},
        )
        if not isinstance(result, dict) or result.get("success") is not True:
            raise HomeAssistantError("Native camera group could not be saved")
        saved = _record(name, next_group, source)
        assert saved is not None
        return saved

    async def async_delete_group(
        self, hass: HomeAssistant, entity_id: str, group_id: str
    ) -> None:
        source = await _source(hass, entity_id)
        groups = await _groups(hass, source)
        if group_id not in groups:
            raise HomeAssistantError("Native camera group no longer exists")
        if not group_id or "." in group_id:
            raise HomeAssistantError(
                "Native group name cannot be edited through this API"
            )
        result = await async_request_json(
            hass,
            source,
            "PUT",
            "api/config/set",
            params={f"camera_groups.{group_id}": ""},
            json_body={"requires_restart": 0},
        )
        if not isinstance(result, dict) or result.get("success") is not True:
            raise HomeAssistantError("Native camera group could not be removed")


camera_groups = FrigateCameraGroupsProvider()
