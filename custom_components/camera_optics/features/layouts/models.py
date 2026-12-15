"""Strict declarative models for persisted CameraOptics stage designs."""

from __future__ import annotations

from dataclasses import asdict, dataclass, replace
from typing import Any, Literal, cast

from homeassistant.exceptions import HomeAssistantError

STAGE_SCHEMA_VERSION = 4
StageProfile = Literal["mobile", "standard"]
StageType = Literal["camera_only", "full", "minimal_camera_only"]
StageSlotName = Literal[
    "center", "content", "controls", "footer", "leading", "overlay", "trailing"
]
StageControlRegion = Literal["leading", "center", "trailing"]
StageOverlayRegion = Literal[
    "top",
    "left",
    "media",
    "right",
    "lower",
    "metadata",
]
StageVariantName = Literal["default", "phone"]
StageGridRowSize = Literal["content", "fraction"]

_STAGE_SLOT_NAMES: tuple[StageSlotName, ...] = (
    "leading",
    "center",
    "trailing",
    "content",
    "controls",
    "footer",
    "overlay",
)
_STAGE_OVERLAY_REGIONS: tuple[StageOverlayRegion, ...] = (
    "top",
    "left",
    "media",
    "right",
    "lower",
    "metadata",
)


@dataclass(frozen=True, slots=True)
class StageGridArea:
    """Logical grid placement independent of CSS pixels."""

    column: int
    column_span: int
    row: int
    row_span: int


@dataclass(frozen=True, slots=True)
class StageComponentNode:
    """Portable component placed into a module-owned slot."""

    component_type: str
    config: object
    id: str
    control_region: StageControlRegion | None = None
    overlay_region: StageOverlayRegion | None = None
    kind: Literal["component"] = "component"


@dataclass(frozen=True, slots=True)
class StageModuleNode:
    """Major stage content system with semantic component slots."""

    config: object
    id: str
    module_type: str
    slots: dict[StageSlotName, tuple[StageComponentNode, ...]]
    kind: Literal["module"] = "module"


@dataclass(frozen=True, slots=True)
class StageStackNavigation:
    """Navigation metadata for a nested stack's parent entry."""

    icon: str
    label_key: str


@dataclass(frozen=True, slots=True)
class StageStackNode:
    """Ordered modules sharing one placement and navigation surface."""

    children: tuple[StageModuleNode | StageStackNode, ...]
    id: str
    navigation: StageStackNavigation | None = None
    presentation: Literal["tabs", "carousel"] | None = None
    target_module_id: str | None = None
    carousel_placement: Literal["overlay", "side_drawer", "bottom_drawer"] | None = None
    kind: Literal["stack"] = "stack"


@dataclass(frozen=True, slots=True)
class StagePlacement:
    """One module placement within a grid container."""

    grid: StageGridArea
    node: StageContainerNode | StageModuleNode | StageStackNode
    surface: Literal["card-header", "card-footer"] | None = None


@dataclass(frozen=True, slots=True)
class StageContainerNode:
    """Grid container that owns placement only."""

    children: tuple[StagePlacement, ...]
    columns: int
    id: str
    rows: tuple[StageGridRowSize, ...]
    kind: Literal["container"] = "container"


@dataclass(frozen=True, slots=True)
class StageVariant:
    """Responsive variant with stable logical node IDs."""

    root: StageContainerNode


@dataclass(frozen=True, slots=True)
class StageDesign:
    """Canonical persisted stage design."""

    id: str
    name: str
    profiles: tuple[StageProfile, ...]
    revision: int
    stage_type: StageType
    variants: dict[StageVariantName, StageVariant]
    schema_version: int = STAGE_SCHEMA_VERSION

    def with_revision(self, revision: int) -> StageDesign:
        """Return the same validated design with a new store revision."""
        return replace(self, revision=revision)

    def as_json(self) -> dict[str, object]:
        """Serialize using the frontend's camelCase wire schema."""
        result = cast(dict[str, object], _camelize(asdict(self)))
        _remove_unset_placement_regions(result)
        return result


def validate_stage_design(value: object) -> StageDesign:
    """Validate untrusted JSON and return the canonical typed design."""
    source = _mapping(value, "Stage designs")
    if source.get("schemaVersion") != STAGE_SCHEMA_VERSION:
        raise HomeAssistantError("Unsupported stage schema version")
    variants = _mapping(source.get("variants"), "Stage variants")
    validated_variants: dict[StageVariantName, StageVariant] = {}
    for name in ("default", "phone"):
        if name in variants:
            validated_variants[name] = _variant(variants[name], name)
    if not validated_variants:
        raise HomeAssistantError("Stage designs must provide at least one variant")
    return StageDesign(
        id=_text(source.get("id"), "Stage design ID"),
        name=_text(source.get("name"), "Stage design name"),
        profiles=_profiles(source.get("profiles")),
        revision=_non_negative(source.get("revision"), "Stage revision"),
        stage_type=_stage_type(source.get("stageType")),
        variants=validated_variants,
    )


def _profiles(value: object) -> tuple[StageProfile, ...]:
    if not isinstance(value, list) or not value:
        raise HomeAssistantError("Stage designs require at least one profile")
    if any(profile not in ("standard", "mobile") for profile in value):
        raise HomeAssistantError("Stage designs require valid profiles")
    if len(set(value)) != len(value):
        raise HomeAssistantError("Stage design profiles must not contain duplicates")
    return tuple(cast(StageProfile, profile) for profile in value)


def _stage_type(value: object) -> StageType:
    if value not in ("camera_only", "full", "minimal_camera_only"):
        raise HomeAssistantError("Stage designs require a valid stage type")
    return value


def _variant(value: object, name: str) -> StageVariant:
    ids: set[str] = set()
    source = _mapping(value, f"Stage variant {name}")
    root = _container(source.get("root"), ids, root=True)
    nodes = _stage_nodes(root)
    modules = [node for node in nodes if isinstance(node, StageModuleNode)]
    for module in modules:
        if module.module_type != "recording-timeline":
            continue
        config = _mapping(module.config, "Timeline configuration")
        if not any(
            camera.id == config.get("targetModuleId") and camera.module_type == "camera"
            for camera in modules
        ):
            raise HomeAssistantError(
                f"Timeline {module.id} requires a Camera module in its variant"
            )
    for node in nodes:
        if isinstance(node, StageStackNode) and node.presentation == "carousel":
            if not any(
                camera.id == node.target_module_id and camera.module_type == "camera"
                for camera in modules
            ):
                raise HomeAssistantError(
                    f"Carousel {node.id} requires a Camera module in its variant"
                )
    return StageVariant(root=root)


def _container(
    value: object, ids: set[str], *, root: bool = False
) -> StageContainerNode:
    source = _mapping(value, "Stage container")
    node_id = _unique_id(source.get("id"), ids)
    children = source.get("children")
    if source.get("kind") != "container" or not isinstance(children, list):
        raise HomeAssistantError(f"Invalid stage container {node_id}")
    columns = _positive(source.get("columns"), "Stage columns")
    rows = _rows(source.get("rows"))
    return StageContainerNode(
        children=tuple(
            _placement(item, columns, len(rows), ids, root=root) for item in children
        ),
        columns=columns,
        id=node_id,
        rows=rows,
    )


def _placement(
    value: object, columns: int, rows: int, ids: set[str], *, root: bool
) -> StagePlacement:
    source = _mapping(value, "Stage placement")
    surface = source.get("surface")
    if "surface" in source and (
        not root or surface != "card-header" and surface != "card-footer"
    ):
        raise HomeAssistantError("Invalid exterior stage placement surface")
    grid = _mapping(source.get("grid"), "Stage grid area")
    column = _positive(grid.get("column"), "Stage column")
    column_span = _positive(grid.get("columnSpan"), "Stage column span")
    if column + column_span - 1 > columns:
        raise HomeAssistantError("Stage placement exceeds its container")
    row = _positive(grid.get("row"), "Stage row")
    row_span = _positive(grid.get("rowSpan"), "Stage row span")
    if row + row_span - 1 > rows:
        raise HomeAssistantError("Stage placement exceeds its container rows")
    return StagePlacement(
        grid=StageGridArea(
            column=column,
            column_span=column_span,
            row=row,
            row_span=row_span,
        ),
        node=_placement_node(source.get("node"), ids),
        surface=(
            "card-header"
            if surface == "card-header"
            else "card-footer"
            if surface == "card-footer"
            else None
        ),
    )


def _placement_node(
    value: object, ids: set[str]
) -> StageContainerNode | StageModuleNode | StageStackNode:
    source = _mapping(value, "Stage placement node")
    if source.get("kind") == "container":
        return _container(source, ids)
    if source.get("kind") == "module":
        return _module(source, ids)
    if source.get("kind") != "stack":
        raise HomeAssistantError(
            "Stage placements require a container, module, or module stack"
        )
    return _stack(source, ids)


def _stack(source: dict[str, Any], ids: set[str]) -> StageStackNode:
    node_id = _unique_id(source.get("id"), ids)
    children = source.get("children")
    if not isinstance(children, list) or not children:
        raise HomeAssistantError(f"Stage stack {node_id} requires modules")
    presentation = source.get("presentation")
    if "presentation" in source and presentation not in ("tabs", "carousel"):
        raise HomeAssistantError(f"Invalid presentation for stage stack {node_id}")
    carousel_placement = source.get("carouselPlacement")
    if "carouselPlacement" in source and (
        presentation != "carousel"
        or carousel_placement not in ("overlay", "side_drawer", "bottom_drawer")
    ):
        raise HomeAssistantError(
            f"Invalid carousel placement for stage stack {node_id}"
        )
    if presentation == "tabs" and len(children) > 1:
        _unique_id(f"{node_id}:navigation", ids)
    if presentation == "carousel":
        _unique_id(f"{node_id}:activity_calendar", ids)
        _unique_id(f"{node_id}:activity_filter", ids)
    raw_navigation = source.get("navigation")
    navigation = None
    if "navigation" in source:
        nav = _mapping(raw_navigation, "Stack navigation")
        navigation = StageStackNavigation(
            icon=_text(nav.get("icon"), "Stack icon"),
            label_key=_text(nav.get("labelKey"), "Stack label"),
        )
    return StageStackNode(
        children=tuple(_stack_child(item, ids) for item in children),
        id=node_id,
        navigation=navigation,
        presentation=presentation,
        carousel_placement=carousel_placement,
        target_module_id=_text(source.get("targetModuleId"), "Carousel camera")
        if presentation == "carousel"
        else None,
    )


def _stack_child(value: object, ids: set[str]) -> StageModuleNode | StageStackNode:
    source = _mapping(value, "Stack child")
    return (
        _stack(source, ids) if source.get("kind") == "stack" else _module(source, ids)
    )


def _stage_nodes(
    node: StageContainerNode | StageModuleNode | StageStackNode,
) -> list[StageContainerNode | StageModuleNode | StageStackNode]:
    children = (
        [placement.node for placement in node.children]
        if isinstance(node, StageContainerNode)
        else list(node.children)
        if isinstance(node, StageStackNode)
        else []
    )
    return [
        node,
        *(descendant for child in children for descendant in _stage_nodes(child)),
    ]


def _rows(value: object) -> tuple[StageGridRowSize, ...]:
    if not isinstance(value, list) or not value:
        raise HomeAssistantError("Stage grids require at least one row")
    if any(row not in ("content", "fraction") for row in value):
        raise HomeAssistantError("Stage grid rows require valid sizing")
    return tuple(cast(StageGridRowSize, row) for row in value)


def _module(value: object, ids: set[str]) -> StageModuleNode:
    source = _mapping(value, "Stage module")
    node_id = _unique_id(source.get("id"), ids)
    if source.get("kind") != "module":
        raise HomeAssistantError(f"Invalid stage module {node_id}")
    raw_slots = source.get("slots", {})
    slots_source = _mapping(raw_slots, "Stage slots")
    if unknown_slots := sorted(set(slots_source) - set(_STAGE_SLOT_NAMES)):
        raise HomeAssistantError(f"Unknown stage slot: {unknown_slots[0]}")
    slots: dict[StageSlotName, tuple[StageComponentNode, ...]] = {}
    for name in _STAGE_SLOT_NAMES:
        raw_nodes = slots_source.get(name)
        if raw_nodes is None:
            continue
        if not isinstance(raw_nodes, list):
            raise HomeAssistantError(f"Stage slot {name} must be a list")
        slots[name] = tuple(_component(item, ids, name) for item in raw_nodes)
    return StageModuleNode(
        config=source.get("config"),
        id=node_id,
        module_type=_text(source.get("moduleType"), "Module type"),
        slots=slots,
    )


def _component(value: object, ids: set[str], slot: StageSlotName) -> StageComponentNode:
    source = _mapping(value, "Stage component")
    node_id = _unique_id(source.get("id"), ids)
    if source.get("kind") != "component":
        raise HomeAssistantError(f"Invalid stage component {node_id}")
    raw_control_region = source.get("controlRegion")
    if raw_control_region not in (None, "leading", "center", "trailing"):
        raise HomeAssistantError(
            f"Invalid control region for stage component {node_id}"
        )
    if raw_control_region is not None and slot != "controls":
        raise HomeAssistantError(
            f"Control region outside controls slot for stage component {node_id}"
        )
    raw_overlay_region = source.get("overlayRegion")
    if raw_overlay_region is not None and raw_overlay_region not in (
        _STAGE_OVERLAY_REGIONS
    ):
        raise HomeAssistantError(
            f"Invalid overlay region for stage component {node_id}"
        )
    if raw_overlay_region is not None and slot != "overlay":
        raise HomeAssistantError(
            f"Overlay region outside overlay slot for stage component {node_id}"
        )
    return StageComponentNode(
        component_type=_text(source.get("componentType"), "Component type"),
        config=source.get("config"),
        control_region=cast(StageControlRegion | None, raw_control_region),
        overlay_region=cast(StageOverlayRegion | None, raw_overlay_region),
        id=node_id,
    )


def _mapping(value: object, label: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise HomeAssistantError(f"{label} must be an object")
    return value


def _text(value: object, label: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise HomeAssistantError(f"{label} must be a non-empty string")
    return value.strip()


def _unique_id(value: object, ids: set[str]) -> str:
    node_id = _text(value, "Stage node ID")
    if node_id in ids:
        raise HomeAssistantError(f"Duplicate stage node ID: {node_id}")
    ids.add(node_id)
    return node_id


def _positive(value: object, label: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or value < 1:
        raise HomeAssistantError(f"{label} must be a positive integer")
    return value


def _non_negative(value: object, label: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        raise HomeAssistantError(f"{label} must be a non-negative integer")
    return value


def _camelize(value: object) -> Any:
    if isinstance(value, dict):
        return {_camel_key(key): _camelize(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_camelize(item) for item in value]
    return value


def _camel_key(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.title() for part in rest)


def _remove_unset_placement_regions(value: object) -> None:
    """Keep optional placement fields absent in compact wire documents."""
    if isinstance(value, dict):
        if value.get("controlRegion") is None:
            value.pop("controlRegion", None)
        if value.get("overlayRegion") is None:
            value.pop("overlayRegion", None)
        if value.get("slots") == {}:
            value.pop("slots", None)
        if "grid" in value and value.get("surface") is None:
            value.pop("surface", None)
        if value.get("kind") == "stack":
            if value.get("navigation") is None:
                value.pop("navigation", None)
            if value.get("presentation") is None:
                value.pop("presentation", None)
            if value.get("carouselPlacement") is None:
                value.pop("carouselPlacement", None)
            if value.get("targetModuleId") is None:
                value.pop("targetModuleId", None)
        for item in value.values():
            _remove_unset_placement_regions(item)
    elif isinstance(value, list):
        for item in value:
            _remove_unset_placement_regions(item)
