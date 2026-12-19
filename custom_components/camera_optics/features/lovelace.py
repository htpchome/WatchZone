"""Read dashboard metadata and route information from Home Assistant."""

import re
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from urllib.parse import quote

from homeassistant.components.frontend import DATA_PANELS, DATA_PANELS_CONFIG
from homeassistant.components.lovelace.const import LOVELACE_DATA, ConfigNotFound
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.json import json_dumps_sorted

_ROUTE_SEGMENT = re.compile(r"[\w.-]{1,200}")


def valid_segment(value: str) -> bool:
    """Keep navigation within a single Home Assistant route segment."""
    return value not in {".", ".."} and _ROUTE_SEGMENT.fullmatch(value) is not None


@dataclass(frozen=True, slots=True)
class Dashboard:
    """Metadata for a registered Home Assistant dashboard."""

    path: str
    title: str
    require_admin: bool


@dataclass(frozen=True, slots=True)
class View:
    """A selectable route and its Home Assistant visibility policy."""

    id: str
    title: str
    path: str
    subview: bool
    visible: object
    icon: str = ""
    show_title: bool = False
    index: int = 0
    camera_optics_cards: int = 0
    preview_cards: int = 0

    def visible_to(self, user_id: str) -> bool:
        """Apply Home Assistant's view tab visibility rules."""
        if isinstance(self.visible, list):
            return any(
                isinstance(rule, dict) and rule.get("user") == user_id
                for rule in self.visible
            )
        return self.visible is True


def dashboards(hass: HomeAssistant) -> dict[str, Dashboard]:
    """Include Lovelace panels even when they are hidden from the sidebar."""
    overrides = hass.data.get(DATA_PANELS_CONFIG, {})
    result: dict[str, Dashboard] = {}
    for path, panel in hass.data.get(DATA_PANELS, {}).items():
        if panel.component_name != "lovelace" or not valid_segment(path):
            continue
        settings = overrides.get(path, {})
        title = settings.get("title", panel.sidebar_title)
        result[path] = Dashboard(
            path,
            title if isinstance(title, str) and title else path,
            bool(settings.get("require_admin", panel.require_admin)),
        )
    return result


def _camera_optics_counts(view: dict[str, object]) -> tuple[int, int]:
    """Inspect saved card placements, including Sections, stacks and conditionals."""
    cards = previews = 0
    pending: list[object] = [view]
    while pending:
        node = pending.pop()
        if not isinstance(node, dict):
            continue
        if node.get("type") == "custom:camera-optics-card":
            cards += 1
            if node.get("stage_type", "full") == "full":
                previews += 1
            continue
        for key in ("sections", "cards"):
            children = node.get(key)
            if isinstance(children, list):
                pending.extend(children)
        child = node.get("card")
        if isinstance(child, dict):
            pending.append(child)
    return cards, previews


async def async_views(hass: HomeAssistant, dashboard: Dashboard) -> list[View] | None:
    """Read saved Lovelace views in HA order, or report an unavailable catalog."""
    lovelace = hass.data.get(LOVELACE_DATA)
    if lovelace is None:
        return None
    config = lovelace.dashboards.get(dashboard.path)
    if config is None and dashboard.path == "lovelace":
        config = lovelace.dashboards.get(None)
    if config is None:
        return None
    try:
        saved = await config.async_load(False)
    except ConfigNotFound, HomeAssistantError:
        return None
    raw_views = saved.get("views")
    if "strategy" in saved or not isinstance(raw_views, list):
        return None

    candidates: list[View] = []
    routes: Counter[str] = Counter()
    for index, raw in enumerate(raw_views):
        if not isinstance(raw, dict):
            continue
        path = raw.get("path")
        if path is None or path == "":
            segment = str(index)
            try:
                # The index is a URL fallback, never the persisted view identity.
                fingerprint = sha256(json_dumps_sorted(raw).encode()).hexdigest()
            except TypeError, ValueError:
                continue
            view_id = f"auto:{fingerprint}"
        elif isinstance(path, str) and valid_segment(path):
            segment = path
            if segment == "hass-unused-entities" or (
                segment.isascii() and segment.isdecimal() and segment != str(index)
            ):
                # Home Assistant also interprets numeric routes as view indices.
                routes[f"/{quote(dashboard.path, safe='')}/{segment}"] += 1
                continue
            view_id = f"path:{segment}"
        else:
            continue

        route = f"/{quote(dashboard.path, safe='')}/{quote(segment, safe='')}"
        routes[route] += 1
        title = raw.get("title")
        candidates.append(
            View(
                view_id,
                title if isinstance(title, str) and title else segment,
                route,
                raw.get("subview") is True,
                raw.get("visible", True),
                raw["icon"] if isinstance(raw.get("icon"), str) else "",
                raw.get("show_icon_and_title") is True,
                index,
                *_camera_optics_counts(raw),
            )
        )

    ids = Counter(view.id for view in candidates)
    return [view for view in candidates if ids[view.id] == 1 and routes[view.path] == 1]
