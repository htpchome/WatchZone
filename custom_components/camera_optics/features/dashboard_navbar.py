"""Store dashboard bars and resolve the layout for a dashboard and device."""

import re
from typing import Literal, NotRequired, TypedDict, cast
from urllib.parse import unquote, urlsplit
from uuid import uuid4

from homeassistant.auth.models import User
from homeassistant.components.frontend import DATA_PANELS, DATA_PANELS_CONFIG
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from ..const import CONF_DASHBOARD_NAVBARS
from ..plain_text import normalize_plain_text
from .lovelace import Dashboard, View, async_views, dashboards

type Device = Literal["phone", "tablet"]

# Home Assistant's Dashboards settings also lists these generated panels.
_BUILT_IN_DASHBOARDS = ("home", "light", "security", "climate", "energy", "maintenance")
MAX_NAVBAR_TITLE = 80


class Assignment(TypedDict):
    dashboard: str
    view: str | None


class LinkAction(TypedDict):
    action: Literal["navigate", "url", "perform-action", "assist", "none"]
    navigation_path: NotRequired[str]
    url_path: NotRequired[str]
    perform_action: NotRequired[str]


class Link(TypedDict):
    title: str
    path: NotRequired[str]
    tap_action: NotRequired[LinkAction]
    hold_action: NotRequired[LinkAction]
    double_tap_action: NotRequired[LinkAction]
    icon: str
    show_title: NotRequired[bool]


class Navbar(TypedDict):
    id: str
    name: str
    devices: list[Device]
    all_dashboards: bool
    assignments: list[Assignment]
    position: Literal["top", "bottom"]
    keep_top: NotRequired[bool]
    automatic: bool
    links: list[Link]


class NavbarSettings(TypedDict):
    version: Literal[1]
    revision: int
    bars: list[Navbar]


class InvalidNavbar(ValueError):
    """The requested change cannot be saved."""


class NavbarConflict(InvalidNavbar):
    """Two bars in the same position would match a dashboard and device."""


class StaleNavbars(InvalidNavbar):
    """Navbar settings changed since the administrator loaded them."""


def settings(entry: ConfigEntry) -> NavbarSettings:
    saved = entry.options.get(CONF_DASHBOARD_NAVBARS)
    if isinstance(saved, dict) and saved.get("version") == 1:
        current = cast(NavbarSettings, saved)
        if not any("appearance" in bar for bar in current["bars"]):
            return current
        bars = []
        for bar in current["bars"]:
            if "appearance" not in bar:
                bars.append(bar)
                continue
            migrated = dict(bar)
            show_title = migrated.pop("appearance") != "icon"
            migrated["links"] = [
                {**link, "show_title": link.get("show_title", show_title)}
                for link in bar["links"]
            ]
            bars.append(cast(Navbar, migrated))
        return {**current, "bars": bars}
    return {"version": 1, "revision": 0, "bars": []}


def _navbar_dashboards(hass: HomeAssistant) -> dict[str, Dashboard]:
    panels = hass.data.get(DATA_PANELS, {})
    overrides = hass.data.get(DATA_PANELS_CONFIG, {})
    result = dashboards(hass)
    if (
        (legacy := panels.get("lovelace"))
        and not legacy.config
        and not legacy.sidebar_title
    ):
        # HA registers this route for compatibility even without a dashboard.
        result.pop("lovelace", None)
    for path in _BUILT_IN_DASHBOARDS:
        if (panel := panels.get(path)) is None:
            continue
        config = overrides.get(path, {})
        result[path] = Dashboard(
            path,
            config.get("title", panel.sidebar_title) or path,
            bool(config.get("require_admin", panel.require_admin)),
        )
    return result


def _panel_icons(hass: HomeAssistant) -> dict[str, str]:
    overrides = hass.data.get(DATA_PANELS_CONFIG, {})
    return {
        f"/{path}": icon
        for path, panel in hass.data.get(DATA_PANELS, {}).items()
        if (icon := overrides.get(path, {}).get("icon", panel.sidebar_icon))
    }


async def async_catalog(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, object]:
    return {
        **settings(entry),
        "panel_icons": _panel_icons(hass),
        "dashboards": [
            {
                "path": dashboard.path,
                "title": dashboard.title,
                "built_in": dashboard.path in _BUILT_IN_DASHBOARDS,
                "single_page": dashboard.path in _BUILT_IN_DASHBOARDS,
                "views": [
                    {
                        "id": view.id,
                        "title": view.title,
                        "path": view.path,
                        "icon": view.icon,
                    }
                    for view in await async_views(hass, dashboard) or ()
                ],
            }
            for dashboard in _navbar_dashboards(hass).values()
        ],
    }


def _link_target(path: str) -> tuple[str, str]:
    # These are local Home Assistant routes. Validate decoded separators too.
    if (
        not path.startswith("/")
        or path.startswith("//")
        or "\\" in path
        or any(ord(char) < 32 for char in path)
    ):
        raise InvalidNavbar("Use a Home Assistant path starting with /")
    try:
        url = urlsplit(path)
    except ValueError as err:
        raise InvalidNavbar("Invalid Home Assistant path") from err
    decoded = unquote(url.path)
    if (
        not decoded.startswith("/")
        or decoded.startswith("//")
        or "\\" in decoded
        or url.netloc
        or any(ord(char) < 32 for char in decoded)
        or any(segment in {".", ".."} for segment in decoded.split("/"))
    ):
        raise InvalidNavbar("Invalid Home Assistant path")
    return decoded[1:].split("/", 1)[0], decoded.rstrip("/")


def _navbar_title(value: str) -> str:
    title = normalize_plain_text(value, max_length=MAX_NAVBAR_TITLE)
    if not title:
        raise InvalidNavbar("Enter a navbar name and a title for each link")
    return title


def _validate_url(path: str) -> None:
    try:
        url = urlsplit(path)
        port = url.port  # Access validates the syntax and range of an explicit port.
        if (
            url.scheme in {"http", "https"}
            and url.hostname
            and url.username is None
            and port != 0
            and "\\" not in path
            and all(char.isprintable() and not char.isspace() for char in path)
        ):
            return
    except ValueError:
        pass
    raise InvalidNavbar("Enter a valid HTTP or HTTPS URL")


def _validate_action(action: LinkAction) -> None:
    match action["action"]:
        case "navigate":
            _link_target(action.get("navigation_path", ""))
        case "url":
            _validate_url(action.get("url_path", ""))
        case "perform-action":
            if not re.fullmatch(
                r"[a-z0-9_]+\.[a-z0-9_]+", action.get("perform_action", "")
            ):
                raise InvalidNavbar("Choose a Home Assistant action")


def _overlap(first: Navbar, second: Navbar) -> bool:
    if first["position"] != second["position"]:
        return False
    if not set(first["devices"]).intersection(second["devices"]):
        return False
    if first["all_dashboards"] or second["all_dashboards"]:
        return True
    return any(
        a["dashboard"] == b["dashboard"]
        and (a["view"] is None or b["view"] is None or a["view"] == b["view"])
        for a in first["assignments"]
        for b in second["assignments"]
    )


async def async_save(
    hass: HomeAssistant,
    entry: ConfigEntry,
    revision: int,
    bar_id: str,
    bar: Navbar | None,
) -> NavbarSettings:
    existing = settings(entry)
    if existing["revision"] != revision:
        raise StaleNavbars("Navbar settings have changed")
    previous = next((b for b in existing["bars"] if b["id"] == bar_id), None)
    if bar_id and previous is None:
        raise InvalidNavbar("Navbar does not exist")
    if bar is None and not bar_id:
        raise InvalidNavbar("Choose a navbar to delete")

    if bar is not None:
        bar = {
            **bar,
            "name": _navbar_title(bar["name"]),
            "links": [
                {**link, "title": _navbar_title(link["title"])} for link in bar["links"]
            ],
        }
        if not bar["all_dashboards"] and not bar["assignments"]:
            raise InvalidNavbar("Choose at least one dashboard or view")
        if bar["all_dashboards"] and bar["assignments"]:
            raise InvalidNavbar("Choose all dashboards or specific assignments")
        targets = [(a["dashboard"], a["view"]) for a in bar["assignments"]]
        if len(set(targets)) != len(targets):
            raise InvalidNavbar("Choose each dashboard or view only once")
        for link in bar["links"]:
            if tap := link.get("tap_action"):
                if "path" in link:
                    raise InvalidNavbar("Choose one tap action")
                _validate_action(tap)
            else:
                _link_target(link.get("path", ""))
            for action in (link.get("hold_action"), link.get("double_tap_action")):
                if action is not None:
                    _validate_action(action)
        if not bar["automatic"] and not bar["links"]:
            raise InvalidNavbar("Add a custom link or enable automatic links")

        available = _navbar_dashboards(hass)
        previous_targets = (
            {(a["dashboard"], a["view"]) for a in previous["assignments"]}
            if previous
            else set()
        )
        for dashboard_path, view_id in set(targets) - previous_targets:
            dashboard = available.get(dashboard_path)
            if dashboard is None:
                raise InvalidNavbar("Dashboard is unavailable")
            if view_id is not None and not any(
                view.id == view_id for view in await async_views(hass, dashboard) or ()
            ):
                raise InvalidNavbar("View is unavailable")

    # Recheck after loading HA view data, before modifying entry options.
    current = settings(entry)
    if current["revision"] != revision:
        raise StaleNavbars("Navbar settings have changed")
    bars = [candidate for candidate in current["bars"] if candidate["id"] != bar_id]
    if bar is not None:
        if len(bars) >= 50:
            raise InvalidNavbar("The navbar limit is 50")
        if any(_overlap(bar, candidate) for candidate in bars):
            raise NavbarConflict(
                "A navbar in that position already covers the location and device"
            )
        bar = {**bar, "id": bar_id or uuid4().hex}
        bars.insert(current["bars"].index(previous) if previous else len(bars), bar)
    updated: NavbarSettings = {"version": 1, "revision": revision + 1, "bars": bars}
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, CONF_DASHBOARD_NAVBARS: updated}
    )
    return updated


async def async_layouts(
    hass: HomeAssistant,
    entry: ConfigEntry,
    user: User,
    dashboard_path: str,
    device: Device,
) -> list[dict[str, object]]:
    available = _navbar_dashboards(hass)
    dashboard = available.get(dashboard_path)
    if dashboard is None or (dashboard.require_admin and not user.is_admin):
        return []
    config = settings(entry)
    candidates = [
        bar
        for bar in config["bars"]
        if device in bar["devices"]
        and (
            bar["all_dashboards"]
            or any(a["dashboard"] == dashboard_path for a in bar["assignments"])
        )
    ]
    if not candidates:
        return []
    views = await async_views(hass, dashboard)
    if settings(entry)["revision"] != config["revision"] or (
        _navbar_dashboards(hass).get(dashboard_path) != dashboard
    ):
        return []
    visible = [view for view in views or () if view.visible_to(user.id)]
    default_view = next((view for view in visible if not view.subview), None)
    view_aliases = {str(view.index): view.path for view in visible}
    if default_view is not None:
        view_aliases[""] = default_view.path
    automatic = [
        Link(title=v.title, path=v.path, icon=v.icon, show_title=v.show_title)
        for v in visible
        if not v.subview
    ]
    layouts: list[dict[str, object]] = []
    for bar in candidates:
        keep_top = bar["position"] == "bottom" and bar.get("keep_top", False)
        assigned = [
            a["view"] for a in bar["assignments"] if a["dashboard"] == dashboard_path
        ]
        paths: set[str] | None = None
        if not bar["all_dashboards"] and None not in assigned:
            paths = set()
            for view in visible:
                if view.id in assigned:
                    paths.add(unquote(view.path.rsplit("/", 1)[-1]))
                    paths.add(str(view.index))
                    if view == default_view:
                        paths.add("")
            if not paths:
                continue
        custom = await _visible_links(hass, user, bar["links"], dashboard_path, views)
        dashboard_links = automatic
        if views is None and dashboard_path in _BUILT_IN_DASHBOARDS:
            path = f"/{dashboard_path}"
            dashboard_links = [
                Link(
                    title=dashboard.title,
                    path=path,
                    icon=_panel_icons(hass).get(path, ""),
                )
            ]
        layouts.append(
            {
                "views": sorted(paths) if paths is not None else None,
                "view_aliases": view_aliases,
                "position": bar["position"],
                "keep_top": keep_top,
                "automatic": bar["automatic"],
                "automatic_links": dashboard_links if bar["automatic"] else [],
                "custom_links": custom,
                "catalog_available": views is not None,
            }
        )
    if settings(entry)["revision"] != config["revision"]:
        return []
    return layouts


async def _visible_links(
    hass: HomeAssistant,
    user: User,
    links: list[Link],
    current_dashboard: str,
    current_views: list[View] | None,
) -> list[Link]:
    directory = dashboards(hass)
    panels = hass.data.get(DATA_PANELS, {})
    overrides = hass.data.get(DATA_PANELS_CONFIG, {})
    cached = {current_dashboard: current_views}

    async def can_navigate(path: str) -> bool:
        try:
            panel_path, target = _link_target(path)
        except InvalidNavbar:
            return False
        panel = panels.get(panel_path)
        if (
            panel is not None
            and not user.is_admin
            and overrides.get(panel_path, {}).get("require_admin", panel.require_admin)
        ):
            return False
        if panel_path not in directory or target == f"/{panel_path}":
            return True
        if panel_path not in cached:
            cached[panel_path] = await async_views(hass, directory[panel_path])
        views = cached[panel_path]
        return views is None or any(
            (unquote(view.path) == target or f"/{panel_path}/{view.index}" == target)
            and view.visible_to(user.id)
            for view in views
        )

    async def action_visible(action: LinkAction | None) -> bool:
        if action is None:
            return True
        if action["action"] == "navigate":
            return await can_navigate(action.get("navigation_path", ""))
        if action["action"] == "url":
            try:
                _validate_url(action.get("url_path", ""))
            except InvalidNavbar:
                return False
        return True

    permitted = []
    for link in links:
        tap = link.get("tap_action")
        if tap is None:
            if not await can_navigate(link.get("path", "")):
                continue
        elif not await action_visible(tap):
            continue
        visible = link.copy()
        if not await action_visible(link.get("hold_action")):
            visible.pop("hold_action", None)
        if not await action_visible(link.get("double_tap_action")):
            visible.pop("double_tap_action", None)
        permitted.append(visible)
    return permitted
