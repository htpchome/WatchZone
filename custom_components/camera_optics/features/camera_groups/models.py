"""Bounded camera-group data and validation shared by storage and orchestration."""

from dataclasses import dataclass

from homeassistant.core import valid_entity_id
from homeassistant.exceptions import HomeAssistantError

from ...plain_text import normalize_plain_text

MAX_GROUPS = 128
MAX_GROUP_MEMBERS = 256
MAX_GROUP_NAME = 80
MAX_SCOPES = 32
MAX_NATIVE_IDENTITIES = MAX_GROUPS * MAX_SCOPES

type NativeGroupAliases = dict[tuple[str, str], str]


class CameraGroupsConflict(HomeAssistantError):
    """A shared group editor is based on an obsolete revision."""


@dataclass(frozen=True, slots=True)
class CameraGroupItem:
    id: str
    name: str
    source: str
    entity_ids: tuple[str, ...]
    unmapped_count: int = 0
    scope_id: str | None = None
    scope_name: str | None = None
    can_edit: bool = False
    provider_name: str | None = None


@dataclass(frozen=True, slots=True)
class CameraGroupsScopeItem:
    id: str
    name: str
    entity_id: str
    entity_ids: tuple[str, ...]
    can_manage: bool
    available: bool = True
    provider_name: str | None = None


@dataclass(frozen=True, slots=True)
class CameraGroupsWindow:
    revision: int
    can_manage: bool
    groups: tuple[CameraGroupItem, ...]
    scopes: tuple[CameraGroupsScopeItem, ...]


def normalize_name(value: str) -> str:
    name = normalize_plain_text(value, max_length=MAX_GROUP_NAME)
    if not name:
        raise HomeAssistantError("Camera group name must not be empty")
    return name


def normalize_entities(values: list[str] | tuple[str, ...]) -> tuple[str, ...]:
    result = tuple(dict.fromkeys(values))
    if len(result) > MAX_GROUP_MEMBERS or any(
        not entity.startswith("camera.")
        or not entity.isprintable()
        or not valid_entity_id(entity)
        for entity in result
    ):
        raise HomeAssistantError("Camera group members are invalid")
    return result
