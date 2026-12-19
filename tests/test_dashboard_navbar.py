"""Dashboard-navbar commands, visibility and assignment conflicts."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from homeassistant.components.frontend import async_register_built_in_panel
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
        result = await request(
            viewer, "resolve", dashboard="cameras", view="0", device="phone"
        )
        assert result["result"]["position"] == "bottom"
        assert [link["title"] for link in result["result"]["automatic_links"]] == [
            "Front"
        ]
        assert [link["title"] for link in result["result"]["custom_links"]] == [
            "Detail"
        ]
        for view, device in [("front", "tablet"), ("detail", "phone")]:
            assert (
                await request(
                    viewer, "resolve", dashboard="cameras", view=view, device=device
                )
            )["result"] is None
        assert (
            await request(
                manager,
                "save",
                revision=1,
                bar_id=bar_id,
                bar=None,
            )
        )["result"]["bars"] == []
