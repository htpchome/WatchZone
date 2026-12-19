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
from custom_components.camera_optics.const import DOMAIN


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
        "name": "Front",
        "position": "bottom",
        "appearance": "stacked",
        "all_dashboards": False,
        "assignments": [{"dashboard": "cameras", "view": "path:front"}],
        "automatic": True,
        "devices": ["phone"],
        "links": [
            {"title": "Private", "path": "/cameras/private", "icon": ""},
            {"title": "Detail", "path": "/cameras/detail", "icon": "mdi:door"},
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
        }
        assert catalog["panel_icons"]["/energy"] == "mdi:lightning-bolt"
        assert catalog["dashboards"][0]["views"][0]["icon"] == "mdi:camera"
        assert (await request(viewer, "save", revision=0, bar_id="", bar=bar))["error"][
            "code"
        ] == "unauthorized"
        saved = await request(manager, "save", revision=0, bar_id="", bar=bar)
        assert saved["success"], saved
        bar_id = saved["result"]["bars"][0]["id"]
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
        assert [link["title"] for link in layout["custom_links"]] == ["Detail"]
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
        ] == []
