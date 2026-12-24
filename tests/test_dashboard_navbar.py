"""Dashboard-navbar commands, visibility and assignment conflicts."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from homeassistant.components.frontend import (
    DATA_PANELS_CONFIG,
    async_register_built_in_panel,
)
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import (
    CLIENT_ID,
    MockConfigEntry,
    MockUser,
)
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.camera_optics.api.dashboard_navbar import async_register
from custom_components.camera_optics.const import CONF_DASHBOARD_NAVBARS, DOMAIN
from custom_components.camera_optics.features.dashboard_navbar import settings


def test_legacy_custom_link_titles_keep_their_presentation() -> None:
    link = {"title": "Garage", "path": "/dashboard/garage", "icon": "mdi:garage"}
    legacy = {
        "version": 1,
        "revision": 3,
        "bars": [
            {"id": "top", "appearance": "default", "links": [link]},
            {"id": "bottom", "appearance": "icon", "links": [link]},
        ],
    }
    entry = MockConfigEntry(domain=DOMAIN, options={CONF_DASHBOARD_NAVBARS: legacy})

    assert settings(entry)["bars"] == [
        {"id": "top", "links": [{**link, "show_title": True}]},
        {"id": "bottom", "links": [{**link, "show_title": False}]},
    ]
    assert entry.options[CONF_DASHBOARD_NAVBARS] == legacy


async def test_dashboard_navbar_commands(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    entry = MockConfigEntry(domain=DOMAIN, data={}, options={"unrelated": True})
    entry.add_to_hass(hass)
    admin = MockUser(is_owner=True).add_to_hass(hass)
    guest = MockUser(is_owner=False).add_to_hass(hass)
    config = AsyncMock()
    config.async_load.return_value = {
        "views": [
            {"path": "front", "title": "Front", "icon": "mdi:camera"},
            {"path": "private", "visible": [{"user": admin.id}]},
            {"path": "detail", "subview": True},
        ],
    }
    async_register_built_in_panel(hass, "lovelace", frontend_url_path="cameras")
    async_register_built_in_panel(hass, "lovelace")
    async_register_built_in_panel(
        hass, "energy", "Energy", "mdi:lightning-bolt", show_in_sidebar=False
    )
    async_register_built_in_panel(hass, "history", "History", "mdi:chart-box")
    async_register_built_in_panel(
        hass, "lovelace", frontend_url_path="hidden", show_in_sidebar=False
    )
    async_register_built_in_panel(
        hass,
        "lovelace",
        frontend_url_path="private-dashboard",
        show_in_sidebar=False,
        require_admin=True,
    )
    hass.data[DATA_PANELS_CONFIG] = {"energy": {"show_in_sidebar": True}}
    hass.data[LOVELACE_DATA] = SimpleNamespace(dashboards={"cameras": config})
    async_register(hass)

    async def client(user):
        refresh = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
        return await hass_ws_client(
            access_token=hass.auth.async_create_access_token(refresh)
        )

    async def request(ws, command, **values):
        await ws.send_json_auto_id(
            {
                "type": f"{DOMAIN}/dashboard_navbar/{command}",
                **values,
            }
        )
        return await ws.receive_json()

    manager = await client(admin)
    viewer = await client(guest)
    bar = {
        "name": "  Front\n cameras\x00  ",
        "position": "bottom",
        "all_dashboards": False,
        "assignments": [{"dashboard": "cameras", "view": "path:front"}],
        "automatic": True,
        "devices": ["phone"],
        "links": [
            {"title": "Private", "path": "/cameras/private", "icon": ""},
            {
                "title": " De\x00tail ",
                "path": "/cameras/detail",
                "icon": "mdi:door",
                "show_title": True,
                "double_tap_action": {
                    "action": "navigate",
                    "navigation_path": "/cameras/private",
                },
            },
            {
                "title": "Controls",
                "icon": "",
                "tap_action": {
                    "action": "perform-action",
                    "perform_action": "light.turn_on",
                    "target": {"entity_id": "light.driveway"},
                },
                "hold_action": {"action": "assist", "start_listening": True},
                "double_tap_action": {
                    "action": "url",
                    "url_path": "https://www.home-assistant.io/",
                },
            },
        ],
    }

    with patch(
        "custom_components.camera_optics.api.dashboard_navbar.runtime_from_hass",
        return_value=SimpleNamespace(entry_id=entry.entry_id),
    ):
        assert (await request(viewer, "catalog"))["error"]["code"] == "unauthorized"
        catalog = (await request(manager, "catalog"))["result"]
        assert {dashboard["path"] for dashboard in catalog["dashboards"]} == {
            "cameras",
            "energy",
            "hidden",
            "private-dashboard",
        }
        assert {
            dashboard["path"]
            for dashboard in catalog["dashboards"]
            if dashboard["built_in"]
        } == {"energy"}
        assert catalog["panel_icons"]["/energy"] == "mdi:lightning-bolt"
        assert catalog["dashboards"][0]["views"][0]["icon"] == "mdi:camera"
        assert (await request(viewer, "save", revision=0, bar_id="", bar=bar))["error"][
            "code"
        ] == "unauthorized"
        saved = await request(manager, "save", revision=0, bar_id="", bar=bar)
        assert saved["success"], saved
        bar_id = saved["result"]["bars"][0]["id"]
        assert saved["result"]["bars"][0]["name"] == "Front cameras"
        assert entry.options["unrelated"]
        assert (
            await request(
                manager,
                "save",
                revision=1,
                bar_id="",
                bar=bar,
            )
        )["error"]["code"] == "overlap"
        assert (
            await request(
                manager,
                "save",
                revision=0,
                bar_id=bar_id,
                bar=bar,
            )
        )["error"]["code"] == "stale_revision"
        assert (
            await request(
                manager,
                "save",
                revision=1,
                bar_id=bar_id,
                bar={
                    **bar,
                    "links": [
                        {"title": "Unsafe", "path": "///example.com", "icon": ""}
                    ],
                },
            )
        )["error"]["code"] == "invalid_navbar"
        for action, error in (
            ({"action": "url", "url_path": "javascript:alert(1)"}, "invalid_navbar"),
            (
                {"action": "url", "url_path": "https://example.com:65536"},
                "invalid_navbar",
            ),
            ({"action": "toggle"}, "invalid_format"),
        ):
            rejected = await request(
                manager,
                "save",
                revision=1,
                bar_id=bar_id,
                bar={
                    **bar,
                    "links": [{"title": "Invalid", "icon": "", "tap_action": action}],
                },
            )
            assert rejected["error"]["code"] == error
        config.async_load.reset_mock()
        result = await request(viewer, "layouts", dashboard="cameras", device="phone")
        assert config.async_load.await_count == 1
        [layout] = result["result"]
        assert layout["views"] == ["", "0", "front"]
        assert layout["view_aliases"] == {
            "": "/cameras/front",
            "0": "/cameras/front",
            "2": "/cameras/detail",
        }
        assert layout["position"] == "bottom"
        assert layout["keep_top"] is False
        assert [link["title"] for link in layout["automatic_links"]] == ["Front"]
        assert [link["title"] for link in layout["custom_links"]] == [
            "Detail",
            "Controls",
        ]
        assert "double_tap_action" not in layout["custom_links"][0]
        assert layout["custom_links"][1] == {**bar["links"][2], "show_title": False}
        assert layout["custom_links"][0]["show_title"] is True
        assert (await request(viewer, "layouts", dashboard="cameras", device="tablet"))[
            "result"
        ] == []
        top = {**bar, "name": "Top tools", "position": "top"}
        added = await request(manager, "save", revision=1, bar_id="", bar=top)
        assert added["success"], added
        top_id = added["result"]["bars"][1]["id"]
        assert (await request(manager, "save", revision=2, bar_id="", bar=top))[
            "error"
        ]["code"] == "overlap"
        both = await request(viewer, "layouts", dashboard="cameras", device="phone")
        assert {layout["position"] for layout in both["result"]} == {"top", "bottom"}
        assert (await request(manager, "save", revision=2, bar_id=top_id, bar=None))[
            "success"
        ]
        assert (
            await request(
                manager,
                "save",
                revision=3,
                bar_id=bar_id,
                bar=None,
            )
        )["result"]["bars"] == []
        result = await request(
            manager,
            "save",
            revision=4,
            bar_id="",
            bar={
                **bar,
                "keep_top": True,
                "assignments": [{"dashboard": "energy", "view": None}],
            },
        )
        assert result["success"]
        [layout] = (
            await request(viewer, "layouts", dashboard="energy", device="phone")
        )["result"]
        assert layout["keep_top"] is True
        assert layout["automatic_links"][0]["path"] == "/energy"
        hass.data[DATA_PANELS_CONFIG]["energy"]["show_in_sidebar"] = False
        assert (await request(viewer, "layouts", dashboard="energy", device="phone"))[
            "result"
        ] == [layout]
        hidden = await request(
            manager,
            "save",
            revision=5,
            bar_id=result["result"]["bars"][0]["id"],
            bar={
                **bar,
                "assignments": [
                    {"dashboard": "hidden", "view": None},
                    {"dashboard": "private-dashboard", "view": None},
                ],
            },
        )
        assert hidden["success"], hidden
        assert (await request(viewer, "layouts", dashboard="hidden", device="phone"))[
            "result"
        ]
        assert not (
            await request(
                viewer, "layouts", dashboard="private-dashboard", device="phone"
            )
        )["result"]
        assert (
            await request(
                manager, "layouts", dashboard="private-dashboard", device="phone"
            )
        )["result"]
