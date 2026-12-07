"""Atomic Home Assistant persistence for the shared camera-group catalog."""

from homeassistant.core import CoreState, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store

from ...const import DOMAIN
from .models import (
    MAX_GROUPS,
    MAX_ORDER,
    CameraGroupItem,
    normalize_entities,
    normalize_name,
)


class CameraGroupStore:
    """Persist validated custom groups and global order; never contact providers."""

    def __init__(self, hass: HomeAssistant) -> None:
        self._hass = hass
        self._store = Store[dict[str, object]](
            hass, 1, f"{DOMAIN}.camera_groups", atomic_writes=True
        )

    async def async_load(self) -> tuple[int, dict[str, CameraGroupItem], list[str]]:
        revision_value = 0
        custom_groups: dict[str, CameraGroupItem] = {}
        saved_order: list[str] = []
        stored = await self._store.async_load() or {}
        if not isinstance(stored, dict):
            return revision_value, custom_groups, saved_order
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
        order = stored.get("order", [])
        if isinstance(order, list):
            saved_order = list(
                dict.fromkeys(
                    item
                    for item in order[:MAX_ORDER]
                    if isinstance(item, str) and len(item) <= 1000
                )
            )

        return revision_value, custom_groups, saved_order

    async def async_save(
        self, revision: int, custom: dict[str, CameraGroupItem], order: list[str]
    ) -> None:
        if len(order) > MAX_ORDER:
            raise HomeAssistantError("Shared camera group order limit reached")
        if self._hass.state is CoreState.stopping:
            raise HomeAssistantError(
                "Camera groups cannot be saved while Home Assistant is stopping"
            )
        payload: dict[str, object] = {
            "revision": revision,
            "groups": [
                {"id": item.id, "name": item.name, "entity_ids": list(item.entity_ids)}
                for item in custom.values()
            ],
            "order": order,
        }
        await self._store.async_save(payload)
        # HA logs some atomic-write failures instead of raising. Its public
        # load method verifies the committed data before RAM revisions advance.
        if await self._store.async_load() != payload:
            raise HomeAssistantError("Camera groups could not be persisted")
