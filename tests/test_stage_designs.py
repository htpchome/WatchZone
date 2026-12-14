"""Tests for the Python-owned stage design schema and store."""

import asyncio
import json
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from custom_components.camera_optics.features.layouts import (
    StageDesignStore,
    validate_stage_design,
)
from custom_components.camera_optics.features.layouts.store import StageRevisionConflict

_SHARED_STAGE_V4_FIXTURE = Path(__file__).parent / "fixtures" / "stage-design-v4.json"


def _design(*, revision: int = 0) -> dict[str, object]:
    camera = {
        "config": {},
        "id": "camera-module",
        "kind": "module",
        "moduleType": "camera",
        "slots": {
            "overlay": [
                {
                    "componentType": "ptz",
                    "config": {},
                    "id": "ptz-component",
                    "kind": "component",
                }
            ]
        },
    }
    return {
        "id": "default",
        "name": "Default",
        "revision": revision,
        "schemaVersion": 4,
        "profiles": ["standard", "mobile"],
        "stageType": "full",
        "variants": {
            name: {
                "root": {
                    "children": [
                        {
                            "grid": {
                                "column": 1,
                                "columnSpan": columns,
                                "row": 1,
                                "rowSpan": 1,
                            },
                            "node": camera,
                        }
                    ],
                    "columns": columns,
                    "id": "root",
                    "kind": "container",
                    "rows": ["fraction"],
                }
            }
            for name, columns in (("default", 12), ("phone", 4))
        },
    }


def test_stage_schema_preserves_module_component_and_slot_boundaries() -> None:
    """Camera owns placement while PTZ remains a portable overlay component."""
    design = validate_stage_design(_design())

    camera = design.variants["default"].root.children[0].node
    assert camera.module_type == "camera"
    assert camera.slots["overlay"][0].component_type == "ptz"
    assert design.as_json() == _design()


def test_stage_schema_matches_the_shared_version_four_contract() -> None:
    """Python accepts and preserves the same complete v4 document as TypeScript."""
    value = json.loads(_SHARED_STAGE_V4_FIXTURE.read_text(encoding="utf-8"))

    design = validate_stage_design(value)

    assert design.as_json() == value


def test_stage_schema_rejects_unknown_slots() -> None:
    """Unknown slot names fail instead of being silently discarded on save."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    default = variants["default"]
    assert isinstance(default, dict)
    root = default["root"]
    assert isinstance(root, dict)
    children = root["children"]
    assert isinstance(children, list)
    placement = children[0]
    assert isinstance(placement, dict)
    camera = placement["node"]
    assert isinstance(camera, dict)
    slots = camera["slots"]
    assert isinstance(slots, dict)
    slots["unknown"] = []

    with pytest.raises(HomeAssistantError, match="Unknown stage slot: unknown"):
        validate_stage_design(value)


def test_stage_schema_requires_a_valid_stage_type() -> None:
    """Stage type classifies designs before physical-client flows are selected."""
    value = _design()
    value["stageType"] = "wide"

    with pytest.raises(HomeAssistantError, match="valid stage type"):
        validate_stage_design(value)


def test_stage_schema_preserves_optional_control_regions() -> None:
    """Control placement belongs to the slot renderer, not component config."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    default = variants["default"]
    assert isinstance(default, dict)
    root = default["root"]
    assert isinstance(root, dict)
    children = root["children"]
    assert isinstance(children, list)
    placement = children[0]
    assert isinstance(placement, dict)
    camera = placement["node"]
    assert isinstance(camera, dict)
    slots = camera["slots"]
    assert isinstance(slots, dict)
    overlay = slots.pop("overlay")
    slots["controls"] = overlay
    component = overlay[0]
    assert isinstance(component, dict)
    component["controlRegion"] = "trailing"

    design = validate_stage_design(value)

    assert (
        design.variants["default"]
        .root.children[0]
        .node.slots["controls"][0]
        .control_region
        == "trailing"
    )
    assert design.as_json() == value


def test_stage_schema_rejects_invalid_control_regions() -> None:
    """Unrecognized placement regions cannot enter the persisted layout."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    default = variants["default"]
    assert isinstance(default, dict)
    root = default["root"]
    assert isinstance(root, dict)
    children = root["children"]
    assert isinstance(children, list)
    placement = children[0]
    assert isinstance(placement, dict)
    camera = placement["node"]
    assert isinstance(camera, dict)
    slots = camera["slots"]
    assert isinstance(slots, dict)
    overlay = slots["overlay"]
    assert isinstance(overlay, list)
    component = overlay[0]
    assert isinstance(component, dict)
    component["controlRegion"] = "floating"

    with pytest.raises(HomeAssistantError, match="Invalid control region"):
        validate_stage_design(value)


def test_stage_schema_preserves_optional_overlay_regions() -> None:
    """Overlay placement belongs to the slot renderer, not component config."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    default = variants["default"]
    assert isinstance(default, dict)
    root = default["root"]
    assert isinstance(root, dict)
    children = root["children"]
    assert isinstance(children, list)
    placement = children[0]
    assert isinstance(placement, dict)
    camera = placement["node"]
    assert isinstance(camera, dict)
    slots = camera["slots"]
    assert isinstance(slots, dict)
    overlay = slots["overlay"]
    assert isinstance(overlay, list)
    component = overlay[0]
    assert isinstance(component, dict)
    component["overlayRegion"] = "metadata"

    design = validate_stage_design(value)

    assert (
        design.variants["default"]
        .root.children[0]
        .node.slots["overlay"][0]
        .overlay_region
        == "metadata"
    )
    assert design.as_json() == value


def test_stage_schema_rejects_obsolete_overlay_regions() -> None:
    """Version four accepts only the approved six-area overlay grid."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    default = variants["default"]
    assert isinstance(default, dict)
    root = default["root"]
    assert isinstance(root, dict)
    children = root["children"]
    assert isinstance(children, list)
    placement = children[0]
    assert isinstance(placement, dict)
    camera = placement["node"]
    assert isinstance(camera, dict)
    slots = camera["slots"]
    assert isinstance(slots, dict)
    overlay = slots["overlay"]
    assert isinstance(overlay, list)
    component = overlay[0]
    assert isinstance(component, dict)
    component["overlayRegion"] = "bottom-trailing"

    with pytest.raises(HomeAssistantError, match="Invalid overlay region"):
        validate_stage_design(value)


def test_stage_schema_rejects_regions_outside_their_slot() -> None:
    """A placement hint cannot bypass the semantic slot that owns it."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    default = variants["default"]
    assert isinstance(default, dict)
    root = default["root"]
    assert isinstance(root, dict)
    children = root["children"]
    assert isinstance(children, list)
    placement = children[0]
    assert isinstance(placement, dict)
    camera = placement["node"]
    assert isinstance(camera, dict)
    slots = camera["slots"]
    assert isinstance(slots, dict)
    overlay = slots["overlay"]
    assert isinstance(overlay, list)
    component = overlay[0]
    assert isinstance(component, dict)
    component["controlRegion"] = "trailing"

    with pytest.raises(HomeAssistantError, match="outside controls slot"):
        validate_stage_design(value)


def test_stage_schema_rejects_duplicate_node_ids() -> None:
    """Stable IDs are unique within each responsive variant."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    default = variants["default"]
    assert isinstance(default, dict)
    root = default["root"]
    assert isinstance(root, dict)
    children = root["children"]
    assert isinstance(children, list)
    children.append(children[0])

    with pytest.raises(HomeAssistantError, match="Duplicate stage node ID"):
        validate_stage_design(value)


def test_stage_schema_preserves_an_ordered_module_stack() -> None:
    """A stack owns navigation order without merging its child modules."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    for variant in variants.values():
        assert isinstance(variant, dict)
        root = variant["root"]
        assert isinstance(root, dict)
        children = root["children"]
        assert isinstance(children, list)
        placement = children[0]
        assert isinstance(placement, dict)
        camera = placement["node"]
        placement["node"] = {
            "children": [
                camera,
                {
                    "config": {},
                    "id": "events-module",
                    "kind": "module",
                    "moduleType": "events",
                },
            ],
            "id": "activity-stack",
            "kind": "stack",
        }

    design = validate_stage_design(value)

    stack = design.variants["default"].root.children[0].node
    assert stack.kind == "stack"
    assert [module.module_type for module in stack.children] == [
        "camera",
        "events",
    ]
    assert design.as_json() == value


def test_stage_schema_keeps_profiles_independent_from_responsive_variants() -> None:
    """Physical-client eligibility does not change with responsive width."""
    value = _design()
    value["profiles"] = ["mobile"]

    design = validate_stage_design(value)

    assert design.profiles == ("mobile",)
    assert tuple(design.variants) == ("default", "phone")
    assert design.as_json() == value


def test_stage_schema_requires_valid_unique_profiles() -> None:
    """Every design explicitly declares at least one physical-client profile."""
    for profiles, message in (
        ([], "at least one profile"),
        (["watch"], "valid profiles"),
        (["mobile", "mobile"], "must not contain duplicates"),
    ):
        value = _design()
        value["profiles"] = profiles
        with pytest.raises(HomeAssistantError, match=message):
            validate_stage_design(value)


def test_stage_schema_requires_at_least_one_variant() -> None:
    """A design without a responsive presentation cannot be saved."""
    value = _design()
    value["variants"] = {}

    with pytest.raises(HomeAssistantError, match="at least one variant"):
        validate_stage_design(value)


async def test_stage_store_uses_optimistic_revisions(hass: HomeAssistant) -> None:
    """A stale editor cannot overwrite a successfully saved design."""
    store = StageDesignStore(hass)
    store._store.async_save = AsyncMock()  # type: ignore[method-assign]

    saved = await store.async_save(_design(), expected_revision=0)

    assert saved.revision == 1
    assert store.get("default") is saved
    with pytest.raises(StageRevisionConflict):
        await store.async_save(_design(revision=1), expected_revision=0)


async def test_stage_store_migrates_pre_gatekeeper_designs(
    hass: HomeAssistant,
) -> None:
    """Stored schema-one designs retain their former Full Stage behavior."""
    value = _design()
    value["schemaVersion"] = 1
    value.pop("stageType")
    value.pop("profiles")
    store = StageDesignStore(hass)
    store._store.async_load = AsyncMock(  # type: ignore[method-assign]
        return_value={"designs": [value]}
    )

    await store.async_setup()

    design = store.get("default")
    assert design is not None
    assert design.stage_type == "full"
    assert design.schema_version == 4
    assert design.profiles == ("standard", "mobile")


async def test_stage_store_migrates_variant_eligibility_to_profiles(
    hass: HomeAssistant,
) -> None:
    """Stored schema-two designs retain their former eligibility."""
    value = _design()
    value["schemaVersion"] = 2
    value.pop("profiles")
    variants = value["variants"]
    assert isinstance(variants, dict)
    variants.pop("default")
    store = StageDesignStore(hass)
    store._store.async_load = AsyncMock(  # type: ignore[method-assign]
        return_value={"designs": [value]}
    )

    await store.async_setup()

    design = store.get("default")
    assert design is not None
    assert design.profiles == ("mobile",)
    assert design.schema_version == 4


async def test_stage_store_migrates_flat_schema_three_designs(
    hass: HomeAssistant,
) -> None:
    """Stored flat schema-three designs remain valid version-four layouts."""
    value = _design()
    value["schemaVersion"] = 3
    store = StageDesignStore(hass)
    store._store.async_load = AsyncMock(  # type: ignore[method-assign]
        return_value={"designs": [value]}
    )

    await store.async_setup()

    design = store.get("default")
    assert design is not None
    assert design.profiles == ("standard", "mobile")
    assert design.schema_version == 4


async def test_stage_store_serializes_competing_writes(hass: HomeAssistant) -> None:
    """Only one concurrent editor may commit the same expected revision."""
    store = StageDesignStore(hass)
    store._store.async_save = AsyncMock()  # type: ignore[method-assign]

    results = await asyncio.gather(
        store.async_save(_design(), expected_revision=0),
        store.async_save(_design(), expected_revision=0),
        return_exceptions=True,
    )

    assert sum(isinstance(result, StageRevisionConflict) for result in results) == 1
    assert store.get("default") is not None
    assert store.get("default").revision == 1


def test_stage_schema_preserves_nested_stack_navigation() -> None:
    """Nested stacks serialize unchanged and retain independent module nodes."""
    value = json.loads(
        (
            Path(__file__).parent / "fixtures" / "stage-design-nested-stacks.json"
        ).read_text(encoding="utf-8")
    )
    assert validate_stage_design(value).as_json() == value


@pytest.mark.parametrize("camera_type", [None, "minimal_camera", "reviews"])
def test_timeline_requires_compatible_camera_in_its_variant(
    camera_type: str | None,
) -> None:
    """A Timeline cannot silently depend on an absent or incompatible target."""
    value = json.loads(
        (
            Path(__file__).parent / "fixtures" / "stage-design-nested-stacks.json"
        ).read_text(encoding="utf-8")
    )
    children = value["variants"]["default"]["root"]["children"]
    if camera_type is None:
        children.pop(0)
    else:
        children[0]["node"]["moduleType"] = camera_type
    with pytest.raises(HomeAssistantError, match="requires a Camera"):
        validate_stage_design(value)


@pytest.mark.parametrize("bad_child", [{"kind": "container"}, {"kind": "component"}])
def test_nested_stacks_reject_non_module_children(bad_child: dict[str, str]) -> None:
    """Stacks hold modules or stacks, never layout containers or raw components."""
    value = json.loads(
        (
            Path(__file__).parent / "fixtures" / "stage-design-nested-stacks.json"
        ).read_text(encoding="utf-8")
    )
    bad_child["id"] = "invalid"
    value["variants"]["default"]["root"]["children"][1]["node"]["children"].append(
        bad_child
    )
    with pytest.raises(HomeAssistantError, match="Invalid stage module"):
        validate_stage_design(value)


def test_nested_stack_navigation_reserves_its_generated_id() -> None:
    """Declared nodes cannot take the runtime-owned navigation identity."""
    value = json.loads(
        (
            Path(__file__).parent / "fixtures" / "stage-design-nested-stacks.json"
        ).read_text(encoding="utf-8")
    )
    value["variants"]["default"]["root"]["children"][1]["node"]["children"][1][
        "children"
    ][0]["id"] = "recordings-stack:navigation"
    with pytest.raises(HomeAssistantError, match="Duplicate stage node ID"):
        validate_stage_design(value)


def test_carousel_stack_roundtrips_and_requires_its_camera_target() -> None:
    """Overlay layout remains composition rather than Camera importing activity."""
    value = _design()
    for variant in value["variants"].values():
        root = variant["root"]
        root["children"].append(
            {
                "grid": dict(root["children"][0]["grid"]),
                "node": {
                    "kind": "stack",
                    "id": "rail",
                    "presentation": "carousel",
                    "targetModuleId": "camera-module",
                    "children": [
                        {
                            "kind": "module",
                            "id": "reviews",
                            "moduleType": "reviews",
                            "config": {},
                        }
                    ],
                },
            }
        )
    assert validate_stage_design(value).as_json() == value
    value["variants"]["default"]["root"]["children"][1]["node"]["targetModuleId"] = (
        "absent"
    )
    with pytest.raises(HomeAssistantError, match="requires a Camera"):
        validate_stage_design(value)


@pytest.mark.parametrize("placement", ["overlay", "outside"])
def test_carousel_placement_round_trips(placement: str) -> None:
    """Saved carousel presentation does not change module ownership."""
    value = _design()
    variants = value["variants"]
    assert isinstance(variants, dict)
    for variant in variants.values():
        assert isinstance(variant, dict)
        root = variant["root"]
        assert isinstance(root, dict)
        children = root["children"]
        assert isinstance(children, list)
        children.append(
            {
                "grid": {"column": 1, "columnSpan": 1, "row": 1, "rowSpan": 1},
                "node": {
                    "id": "activity",
                    "kind": "stack",
                    "presentation": "carousel",
                    "carouselPlacement": placement,
                    "targetModuleId": "camera-module",
                    "children": [
                        {
                            "id": "reviews",
                            "kind": "module",
                            "moduleType": "reviews",
                            "config": {},
                        }
                    ],
                },
            }
        )
    assert validate_stage_design(value).as_json() == value
    node = variants["default"]["root"]["children"][1]["node"]
    node["carouselPlacement"] = "below"
    with pytest.raises(HomeAssistantError, match="Invalid carousel placement"):
        validate_stage_design(value)


def test_card_footer_surface_round_trips_and_is_root_only() -> None:
    """Exterior content uses the same validated placeables and renderer."""
    value = _design()
    for variant in value["variants"].values():
        root = variant["root"]
        root["children"][0]["surface"] = "card-footer"
    assert validate_stage_design(value).as_json() == value
    value["variants"]["default"]["root"]["children"][0]["surface"] = "floating"
    with pytest.raises(HomeAssistantError, match="placement surface"):
        validate_stage_design(value)


def test_placement_surface_cleanup_preserves_module_configuration() -> None:
    """A generic module's data is not mistaken for optional placement metadata."""
    value = _design()
    for variant in value["variants"].values():
        variant["root"]["children"][0]["node"]["config"]["surface"] = None
    assert validate_stage_design(value).as_json() == value
