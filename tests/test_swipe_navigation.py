"""Dashboard discovery, persistence, and user-scoped swipe routes."""

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from homeassistant.components.frontend import (
    DATA_PANELS_CONFIG,
    async_register_built_in_panel,
)
from homeassistant.components.lovelace.const import LOVELACE_DATA, ConfigNotFound
from homeassistant.components.lovelace.dashboard import LovelaceStorage, LovelaceYAML
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import (
    CLIENT_ID,
    MockConfigEntry,
    MockUser,
)
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.camera_optics.api.swipe_navigation import async_register
from custom_components.camera_optics.const import CONF_SWIPE_NAVIGATION, DOMAIN
from custom_components.camera_optics.features.swipe_navigation import async_catalog


def _dashboard(hass: HomeAssistant, path: str, **kwargs: object) -> None:
    async_register_built_in_panel(
        hass,
        "lovelace",
        frontend_url_path=path,
        sidebar_title=path.capitalize(),
        **kwargs,
    )


async def test_swipe_commands(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    entry = MockConfigEntry(domain=DOMAIN, data={}, options={"unrelated": True})
    entry.add_to_hass(hass)
    admin = MockUser(is_owner=True).add_to_hass(hass)
    viewer = MockUser(is_owner=False).add_to_hass(hass)
    _dashboard(hass, "lovelace", show_in_sidebar=False)
    _dashboard(hass, "dash-private", require_admin=True)
    _dashboard(hass, "dash-generated")

    overview_views = [
        {
            "path": "front",
            "title": "Front",
            "sections": [
                {
                    "cards": [
                        {
                            "type": "vertical-stack",
                            "cards": [{"type": "custom:camera-optics-card"}],
                        }
                    ]
                }
            ],
        },
        {
            "path": "detail",
            "title": "Detail",
            "subview": True,
            "cards": [
                {"type": "custom:camera-optics-card", "stage_type": "camera_only"}
            ],
        },
        {
            "path": "only-admin",
            "visible": [{"user": admin.id}],
            "cards": [{"type": "custom:camera-optics-card"}],
        },
        {"title": "Back"},
        {"path": "hidden", "visible": False},
        {"path": "überblick", "title": "Überblick"},
        {"path": ".."},
    ]
    overview = AsyncMock()
    overview.async_load.return_value = {"views": overview_views}
    generated = AsyncMock()
    generated.async_load.side_effect = ConfigNotFound
    private = AsyncMock()
    private.async_load.return_value = {"views": [{"path": "one"}, {"path": "two"}]}
    hass.data[LOVELACE_DATA] = SimpleNamespace(
        dashboards={
            None: overview,
            "dash-private": private,
            "dash-generated": generated,
        }
    )
    async_register(hass)
    clients = []
    for user in (admin, viewer):
        refresh_token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
        clients.append(
            await hass_ws_client(
                access_token=hass.auth.async_create_access_token(refresh_token)
            )
        )
    admin_client, viewer_client = clients

    async def request(client, command, **data):
        await client.send_json_auto_id(
            {"type": f"{DOMAIN}/swipe_navigation/{command}", **data}
        )
        return await client.receive_json()

    with patch(
        "custom_components.camera_optics.api.swipe_navigation.runtime_from_hass",
        return_value=SimpleNamespace(entry_id=entry.entry_id),
    ):
        response = await request(viewer_client, "routes", dashboard_path="lovelace")
        assert response["result"] == {"routes": [], "mouse_swipe": False}
        overview.async_load.assert_not_awaited()
        assert (await request(viewer_client, "catalog"))["error"]["code"] == (
            "unauthorized"
        )

        response = await request(admin_client, "catalog")
        catalog = {
            dash["dashboard_path"]: dash for dash in response["result"]["dashboards"]
        }
        assert catalog["dash-generated"]["available"] is False
        assert catalog["lovelace"]["enabled"] is False
        items = catalog["lovelace"]["views"]
        assert len(items) == 6
        assert items[0]["has_camera_optics"] and items[0]["has_preview"]
        assert items[1]["subview"] is True
        assert items[1]["has_camera_optics"] and not items[1]["has_preview"]
        assert items[3]["path"] == "/lovelace/3"
        assert items[5]["path"] == "/lovelace/%C3%BCberblick"
        assert all("visible" not in view for view in items)

        selection = {
            "dashboard_path": "lovelace",
            "enabled": True,
            "view_ids": [view["id"] for view in reversed(items)],
            "mouse_swipe": True,
        }
        response = await request(viewer_client, "save", **selection)
        assert response["error"]["code"] == "unauthorized"
        for invalid in (["path:missing"], ["path:front", "path:front"]):
            response = await request(
                admin_client, "save", **{**selection, "view_ids": invalid}
            )
            assert response["error"]["code"] == "invalid_selection"
        assert CONF_SWIPE_NAVIGATION not in entry.options

        assert (await request(admin_client, "save", **selection))["success"]
        assert entry.options["unrelated"] is True
        assert entry.options[CONF_SWIPE_NAVIGATION]["version"] == 1
        overview_views.insert(0, {"path": "new", "title": "Added after selection"})
        response = await request(viewer_client, "routes", dashboard_path="lovelace")
        assert response["result"]["mouse_swipe"] is True
        assert response["result"]["routes"] == [
            "/lovelace/front",
            "/lovelace/detail",
            "/lovelace/4",
            "/lovelace/%C3%BCberblick",
        ]
        assert response["result"]["transition"] == "instant"
        assert response["result"]["preview_routes"] == ["/lovelace/front"]
        assert response["result"]["excluded_preview_routes"] == []
        response = await request(
            admin_client,
            "save",
            **selection,
            excluded_preview_view_ids=["path:missing"],
        )
        assert response["error"]["code"] == "invalid_selection"
        assert (
            await request(
                admin_client,
                "save",
                **selection,
                excluded_preview_view_ids=["path:front", "path:only-admin"],
            )
        )["success"]
        response = await request(viewer_client, "routes", dashboard_path="lovelace")
        assert response["result"]["excluded_preview_routes"] == ["/lovelace/front"]
        response = await request(admin_client, "save", **selection, transition="zoom")
        assert response["error"]["code"] == "invalid_format"
        assert (await request(admin_client, "save", **selection, transition="fade"))[
            "success"
        ]
        response = await request(admin_client, "catalog")
        saved = next(
            dash
            for dash in response["result"]["dashboards"]
            if dash["dashboard_path"] == "lovelace"
        )
        assert saved["transition"] == "fade"
        response = await request(viewer_client, "routes", dashboard_path="lovelace")
        assert response["result"]["transition"] == "fade"
        assert (await request(admin_client, "save", **selection, transition="slide"))[
            "success"
        ]
        response = await request(viewer_client, "routes", dashboard_path="lovelace")
        assert response["result"]["transition"] == "slide"
        response = await request(admin_client, "routes", dashboard_path="lovelace")
        assert "/lovelace/only-admin" in response["result"]["routes"]
        assert "/lovelace/hidden" not in response["result"]["routes"]

        assert (
            await request(
                admin_client,
                "save",
                dashboard_path="dash-private",
                enabled=True,
                view_ids=["path:one", "path:two"],
            )
        )["success"]
        private.async_load.reset_mock()
        response = await request(viewer_client, "routes", dashboard_path="dash-private")
        assert response["result"] == {"routes": [], "mouse_swipe": False}
        private.async_load.assert_not_awaited()

        hass.data[DATA_PANELS_CONFIG] = {"lovelace": {"require_admin": True}}
        response = await request(viewer_client, "routes", dashboard_path="lovelace")
        assert response["result"] == {"routes": [], "mouse_swipe": False}
        assert (await request(admin_client, "save", **{**selection, "enabled": False}))[
            "success"
        ]
        response = await request(admin_client, "routes", dashboard_path="lovelace")
        assert response["result"] == {"routes": [], "mouse_swipe": False}
        assert (
            entry.options[CONF_SWIPE_NAVIGATION]["dashboards"]["lovelace"]["view_ids"]
            == selection["view_ids"]
        )


async def test_catalog_reads_storage_and_yaml_dashboards(
    hass: HomeAssistant, tmp_path: Path
) -> None:
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    _dashboard(hass, "lovelace")
    _dashboard(hass, "service-menu")

    storage = LovelaceStorage(hass, None)
    await storage.async_save({"views": [{"path": "home", "title": "Home"}]})
    config_path = tmp_path / "service-menu.yaml"
    config_path.write_text(
        "views:\n  - path: controls\n    title: Controls\n    subview: true\n"
    )
    yaml_dashboard = LovelaceYAML(hass, "service-menu", {"filename": str(config_path)})
    hass.data[LOVELACE_DATA] = SimpleNamespace(
        dashboards={None: storage, "service-menu": yaml_dashboard}
    )

    catalog = await async_catalog(hass, entry)
    views = {
        dashboard["dashboard_path"]: dashboard["views"]
        for dashboard in catalog["dashboards"]
    }
    assert views == {
        "lovelace": [
            {
                "id": "path:home",
                "title": "Home",
                "path": "/lovelace/home",
                "subview": False,
                "has_camera_optics": False,
                "has_preview": False,
            }
        ],
        "service-menu": [
            {
                "id": "path:controls",
                "title": "Controls",
                "path": "/service-menu/controls",
                "subview": True,
                "has_camera_optics": False,
                "has_preview": False,
            }
        ],
    }
