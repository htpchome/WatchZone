"""Provider-owned camera-group capability and normalized records."""

from dataclasses import dataclass
from typing import Protocol

from homeassistant.core import HomeAssistant


@dataclass(frozen=True, slots=True)
class CameraGroupScope:
    """One provider instance and its mapped Home Assistant cameras."""

    id: str
    name: str
    entity_ids: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class ProviderCameraGroup:
    """A native group without exposing provider configuration to clients."""

    id: str
    name: str
    entity_ids: tuple[str, ...]
    unmapped_count: int = 0
    order: int = 0
    can_edit: bool = True


class CameraGroupsProvider(Protocol):
    """Discover and explicitly edit groups owned by one provider instance."""

    async def async_group_scope(
        self, hass: HomeAssistant, entity_id: str
    ) -> CameraGroupScope | None:
        """Resolve a scope without acquiring live media."""

    async def async_list_groups(
        self, hass: HomeAssistant, entity_id: str
    ) -> tuple[ProviderCameraGroup, ...]:
        """Read current native groups."""

    async def async_save_group(
        self,
        hass: HomeAssistant,
        entity_id: str,
        group_id: str | None,
        name: str,
        entity_ids: tuple[str, ...],
    ) -> ProviderCameraGroup:
        """Create or update, preserving native metadata and unmapped members."""

    async def async_delete_group(
        self, hass: HomeAssistant, entity_id: str, group_id: str
    ) -> None:
        """Delete grouping only; cameras and media remain intact."""
