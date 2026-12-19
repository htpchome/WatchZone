"""Store dashboard bars and resolve the layout for a dashboard and device."""

from typing import Literal, NotRequired, TypedDict, cast
from urllib.parse import unquote, urlsplit
from uuid import uuid4

from homeassistant.auth.models import User
from homeassistant.components.frontend import DATA_PANELS, DATA_PANELS_CONFIG
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from ..const import CONF_DASHBOARD_NAVBARS
from .lovelace import Dashboard, View, async_views, dashboards, valid_segment

type Device = Literal["phone", "tablet"]

# Home Assistant's Dashboards settings also lists these generated panels.
_BUILT_IN_DASHBOARDS = {"home", "light", "security", "climate", "energy", "maintenance"}


class Assignment(TypedDict):
    dashboard: str
    view: str | None


class Link(TypedDict):
    title: str
    path: str
    icon: str


class ViewLink(Link):
    show_title: bool


class Navbar(TypedDict):
    id: str
    name: str
    devices: list[Device]
    all_dashboards: bool
    assignments: list[Assignment]
    position: Literal["top", "bottom"]
    keep_top: NotRequired[bool]
    appearance: Literal["default", "stacked", "icon"]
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
        return cast(NavbarSettings, saved)
    return {"version": 1, "revision": 0, "bars": []}


def _sidebar_dashboards(hass: HomeAssistant) -> dict[str, Dashboard]:
    panels = hass.data.get(DATA_PANELS, {})
    overrides = hass.data.get(DATA_PANELS_CONFIG, {})
    result = {}
    for path, panel in panels.items():
        if not valid_segment(path) or (
            panel.component_name != "lovelace" and path not in _BUILT_IN_DASHBOARDS
        ):
            continue
        if path == "lovelace" and not panel.config and not panel.sidebar_title:
            # HA also registers a compatibility route without a dashboard.
            continue
        config = overrides.get(path, {})
        if not config.get("show_in_sidebar", panel.show_in_sidebar):
            continue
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
            for dashboard in _sidebar_dashboards(hass).values()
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
        if not bar["all_dashboards"] and not bar["assignments"]:
            raise InvalidNavbar("Choose at least one dashboard or view")
        if bar["all_dashboards"] and bar["assignments"]:
            raise InvalidNavbar("Choose all dashboards or specific assignments")
        targets = [(a["dashboard"], a["view"]) for a in bar["assignments"]]
        if len(set(targets)) != len(targets):
            raise InvalidNavbar("Choose each dashboard or view only once")
        for link in bar["links"]:
            _link_target(link["path"])
        if not bar["automatic"] and not bar["links"]:
            raise InvalidNavbar("Add a custom link or enable automatic links")

        available = _sidebar_dashboards(hass)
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
    available = _sidebar_dashboards(hass)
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
        _sidebar_dashboards(hass).get(dashboard_path) != dashboard
    ):
        return []
    visible = [view for view in views or () if view.visible_to(user.id)]
    default_view = next((view for view in visible if not view.subview), None)
    view_aliases = {str(view.index): view.path for view in visible}
    if default_view is not None:
        view_aliases[""] = default_view.path
    automatic = [
        ViewLink(title=v.title, path=v.path, icon=v.icon, show_title=v.show_title)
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
                ViewLink(
                    title=dashboard.title,
                    path=path,
                    icon=_panel_icons(hass).get(path, ""),
                    show_title=True,
                )
            ]
        layouts.append(
            {
                "views": sorted(paths) if paths is not None else None,
                "view_aliases": view_aliases,
                "position": bar["position"],
                "keep_top": keep_top,
                "appearance": bar["appearance"],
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
    permitted = []
    for link in links:
        try:
            panel_path, target = _link_target(link["path"])
        except InvalidNavbar:
            continue
        panel = panels.get(panel_path)
        if (
            panel is not None
            and not user.is_admin
            and overrides.get(panel_path, {}).get("require_admin", panel.require_admin)
        ):
            continue
        dashboard = directory.get(panel_path)
        if dashboard is not None and target != f"/{panel_path}":
            if panel_path not in cached:
                cached[panel_path] = await async_views(hass, dashboard)
            views = cached[panel_path]
            if views is not None and not any(
                (
                    unquote(view.path) == target
                    or f"/{panel_path}/{view.index}" == target
                )
                and view.visible_to(user.id)
                for view in views
            ):
                continue
        permitted.append(link)
    return permitted
