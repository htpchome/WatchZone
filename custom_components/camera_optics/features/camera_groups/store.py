"""Atomic Home Assistant persistence for the shared camera-group catalog."""

from homeassistant.core import CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store

from ...const import DOMAIN
from .models import (
    MAX_GROUPS,
    MAX_NATIVE_IDENTITIES,
    CameraGroupItem,
    NativeGroupAliases,
    normalize_entities,
    normalize_name,
)


class CameraGroupStore:
    """Persist validated custom groups and member order; never contact providers."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._hass = hass
        self._store = Store[dict[str, object]](
            hass, 1, f"{DOMAIN}.camera_groups", atomic_writes=True
        )

    async def async_load(
        self,
    ) -> tuple[int, dict[str, CameraGroupItem], NativeGroupAliases]:
        revision_value = 0
        custom_groups: dict[str, CameraGroupItem] = {}
        aliases: NativeGroupAliases = {}
        stored = await self._store.async_load() or {}
        if not isinstance(stored, dict):
            return revision_value, custom_groups, aliases
        revision = stored.get("revision")
        if (
            isinstance(revision, int)
            and not isinstance(revision, bool)
            and revision >= 0
        ):
            revision_value = revision
        custom = stored.get("groups", [])
        if isinstance(custom, list):
            for raw in custom[:MAX_GROUPS]:
                if (
                    not isinstance(raw, dict)
                    or not isinstance(raw.get("id"), str)
                    or not raw["id"].startswith("custom:")
                    or not isinstance(raw.get("name"), str)
                ):
                    continue
                members = raw.get("entity_ids")
                if not isinstance(members, list) or any(
                    not isinstance(item, str) for item in members
                ):
                    continue
                try:
                    item = CameraGroupItem(
                        raw["id"],
                        normalize_name(raw["name"]),
                        "custom",
                        normalize_entities(members),
                    )
                except HomeAssistantError:
                    continue
                custom_groups[item.id] = item
        # Old releases stored an app-wide group-tile order. Group membership
        # order remains in entity_ids; the obsolete tile-order field is ignored.

        identities = stored.get("native_identities", [])
        used: set[str] = set()
        if isinstance(identities, list):
            for raw in identities[:MAX_NATIVE_IDENTITIES]:
                if not isinstance(raw, dict) or any(
                    not isinstance(raw.get(key), str)
                    or not raw[key]
                    or len(raw[key]) > 2048
                    for key in ("scope_id", "native_id", "id")
                ):
                    continue
                if not raw["id"].startswith("provider:") or raw["id"] in used:
                    continue
                aliases[(raw["scope_id"], raw["native_id"])] = raw["id"]
                used.add(raw["id"])
        return revision_value, custom_groups, aliases

    async def async_save(
        self,
        revision: int,
        custom: dict[str, CameraGroupItem],
        aliases: NativeGroupAliases,
    ) -> None:
        if self._hass.state is CoreState.stopping:
            raise HomeAssistantError(
                "Camera groups cannot be saved while Home Assistant is stopping"
            )
        if len(aliases) > MAX_NATIVE_IDENTITIES:
            raise HomeAssistantError("Native camera group identity limit reached")
        payload: dict[str, object] = {
            "revision": revision,
            "groups": [
                {"id": item.id, "name": item.name, "entity_ids": list(item.entity_ids)}
                for item in custom.values()
            ],
            "native_identities": [
                {"scope_id": scope, "native_id": native, "id": group_id}
                for (scope, native), group_id in aliases.items()
            ],
        }
        await self._store.async_save(payload)
        # HA logs some atomic-write failures instead of raising. Its public
        # load method verifies the committed data before RAM revisions advance.
        if await self._store.async_load() != payload:
            raise HomeAssistantError("Camera groups could not be persisted")
