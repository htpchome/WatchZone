"""Manage integration-wide dashboard swipe selections."""

from typing import Literal, NotRequired, TypedDict, cast

from homeassistant.auth.models import User
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from ...const import CONF_SWIPE_NAVIGATION
from ..lovelace import Dashboard, View, async_views, dashboards

_SCHEMA_VERSION = 1
type SwipeTransition = Literal["instant", "fade", "slide"]


class Selection(TypedDict):
    """Persisted participation for one dashboard."""

    enabled: bool
    view_ids: list[str]
    excluded_preview_view_ids: NotRequired[list[str]]
    mouse_swipe: NotRequired[bool]
    transition: NotRequired[SwipeTransition]


class SwipeRoutes(TypedDict):
    """Dashboard routes and input policy for the signed-in user."""

    routes: list[str]
    preview_routes: NotRequired[list[str]]
    excluded_preview_routes: NotRequired[list[str]]
    mouse_swipe: bool
    transition: NotRequired[SwipeTransition]


class InvalidSelection(ValueError):
    """The selection cannot be applied to the current dashboard inventory."""


def _selections(entry: ConfigEntry) -> dict[str, Selection]:
    saved = entry.options.get(CONF_SWIPE_NAVIGATION)
    if not isinstance(saved, dict) or saved.get("version") != _SCHEMA_VERSION:
        return {}
    selections = saved.get("dashboards")
    return (
        cast(dict[str, Selection], selections) if isinstance(selections, dict) else {}
    )


def _view_summary(view: View) -> dict[str, str | bool]:
    return {
        "id": view.id,
        "title": view.title,
        "path": view.path,
        "subview": view.subview,
        "has_camera_optics": view.camera_optics_cards > 0,
        "has_preview": view.preview_cards > 0,
    }


async def _async_dashboard_summary(
    hass: HomeAssistant, dashboard: Dashboard, selection: Selection
) -> dict[str, object]:
    views = await async_views(hass, dashboard)
    return {
        "dashboard_path": dashboard.path,
        "title": dashboard.title,
        "require_admin": dashboard.require_admin,
        "available": views is not None,
        "views": [_view_summary(view) for view in views or ()],
        **selection,
    }


async def async_catalog(hass: HomeAssistant, entry: ConfigEntry) -> dict[str, object]:
    """Return dashboard and view checkbox data to the administration panel."""
    selections = _selections(entry)
    available = dashboards(hass)
    return {
        "dashboards": [
            await _async_dashboard_summary(
                hass,
                dashboard,
                selections.get(path, {"enabled": False, "view_ids": []}),
            )
            for path, dashboard in available.items()
        ],
        "missing_dashboards": {
            path: selection
            for path, selection in selections.items()
            if path not in available
        },
    }


async def async_save_selection(
    hass: HomeAssistant,
    entry: ConfigEntry,
    dashboard_path: str,
    selection: Selection,
) -> None:
    """Save one dashboard selection and preserve every unrelated option."""
    view_ids = selection["view_ids"]
    excluded_preview_ids = selection.get("excluded_preview_view_ids", [])
    if len(excluded_preview_ids) != len(set(excluded_preview_ids)) or not set(
        excluded_preview_ids
    ) <= set(view_ids):
        raise InvalidSelection("Preview exclusions must refer to selected views")
    if len(set(view_ids)) != len(view_ids):
        raise InvalidSelection("A view may be selected only once")

    if selection["enabled"] or view_ids:
        dashboard = dashboards(hass).get(dashboard_path)
        views = await async_views(hass, dashboard) if dashboard else None
        if selection["enabled"] and (
            views is None or dashboards(hass).get(dashboard_path) != dashboard
        ):
            raise InvalidSelection("The dashboard views are unavailable")
        previous_ids = _selections(entry).get(
            dashboard_path, {"enabled": False, "view_ids": []}
        )["view_ids"]
        known_ids = {view.id for view in views or ()}
        if not set(view_ids) <= known_ids.union(previous_ids):
            raise InvalidSelection("Refresh the dashboard views before saving")

    selections = dict(_selections(entry))
    if selection["enabled"] or view_ids:
        selections[dashboard_path] = selection
    else:
        selections.pop(dashboard_path, None)
    hass.config_entries.async_update_entry(
        entry,
        options={
            **entry.options,
            CONF_SWIPE_NAVIGATION: {
                "version": _SCHEMA_VERSION,
                "dashboards": selections,
            },
        },
    )


async def async_routes(
    hass: HomeAssistant, entry: ConfigEntry, user: User, dashboard_path: str
) -> SwipeRoutes:
    """Return participating routes visible to the signed-in user."""
    selection = _selections(entry).get(dashboard_path)
    if not selection or not selection["enabled"]:
        return {"routes": [], "mouse_swipe": False}
    excluded = set(selection.get("excluded_preview_view_ids", []))
    if len(selection["view_ids"]) < 2 and not excluded:
        return {"routes": [], "mouse_swipe": False}
    dashboard = dashboards(hass).get(dashboard_path)
    if dashboard is None or (dashboard.require_admin and not user.is_admin):
        return {"routes": [], "mouse_swipe": False}

    views = await async_views(hass, dashboard)
    # Settings or dashboard permissions can change while Lovelace loads.
    if (
        _selections(entry).get(dashboard_path) != selection
        or dashboards(hass).get(dashboard_path) != dashboard
    ):
        return {"routes": [], "mouse_swipe": False}
    selected = set(selection["view_ids"])
    eligible = [
        view for view in views or () if view.id in selected and view.visible_to(user.id)
    ]
    routes = [view.path for view in eligible]
    excluded_routes = [view.path for view in eligible if view.id in excluded]
    if len(routes) < 2:
        return {
            "routes": [],
            "mouse_swipe": False,
            "transition": "instant",
            "excluded_preview_routes": excluded_routes,
        }

    transition = selection.get("transition")
    return {
        "routes": routes,
        "preview_routes": [view.path for view in eligible if view.preview_cards == 1],
        "excluded_preview_routes": excluded_routes,
        "mouse_swipe": selection.get("mouse_swipe") is True,
        "transition": (transition if transition in ("fade", "slide") else "instant"),
    }
