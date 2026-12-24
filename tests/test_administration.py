"""Hidden administration panel, stable settings ownership, and access control."""

from types import SimpleNamespace
from unittest.mock import patch

import pytest
from homeassistant.components.frontend import DATA_PANELS
from homeassistant.components.websocket_api import async_register_command
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from pytest_homeassistant_custom_component.common import (
    CLIENT_ID,
    MockConfigEntry,
    MockUser,
)
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.camera_optics import async_setup_entry, async_unload_entry
from custom_components.camera_optics.api.administration import ws_administration
from custom_components.camera_optics.backend_log import BackendDiagnosticLog
from custom_components.camera_optics.const import (
    ADMINISTRATION_MODULE_URL,
    ADMINISTRATION_PATH,
    ADMINISTRATION_TAG,
    CONF_HLS_PREWARM_CAMERAS,
    CONFIG_ENTRY_VERSION,
    DOMAIN,
)
from custom_components.camera_optics.features.administration import (
    configured_entry,
    save_diagnostic_logging,
    save_preloaded_cameras,
    settings,
)


def _entry(hass: HomeAssistant) -> MockConfigEntry:
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Renamed integration",
        data={},
        version=CONFIG_ENTRY_VERSION,
        options={"unrelated": True, CONF_HLS_PREWARM_CAMERAS: ["camera.front"]},
    )
    entry.add_to_hass(hass)
    return entry


def test_settings_preserve_entry_identity_and_unrelated_options(
    hass: HomeAssistant,
) -> None:
    entry = _entry(hass)
    save_preloaded_cameras(hass, entry, ["camera.back", "camera.front"])
    save_diagnostic_logging(hass, entry, True)
    assert entry.title == "Renamed integration"
    assert not entry.subentries
    assert settings(entry)["preloaded_cameras"] == ["camera.back", "camera.front"]
    assert entry.options == {
        "unrelated": True,
        "diagnostic_logging": True,
        CONF_HLS_PREWARM_CAMERAS: ["camera.back", "camera.front"],
    }
    assert configured_entry(hass, entry.entry_id) is entry
    with pytest.raises(HomeAssistantError):
        configured_entry(hass, "missing")


@pytest.mark.parametrize(
    "selected",
    [["light.front"], ["camera.front"] * 2, [f"camera.c{i}" for i in range(13)]],
)
def test_invalid_selection_does_not_mutate_settings(
    hass: HomeAssistant, selected: list[str]
) -> None:
    entry = _entry(hass)
    with pytest.raises(HomeAssistantError):
        save_preloaded_cameras(hass, entry, selected)
    assert settings(entry)["preloaded_cameras"] == ["camera.front"]


def test_panel_save_never_creates_a_child(hass: HomeAssistant) -> None:
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    save_preloaded_cameras(hass, entry, ["camera.front"])
    save_preloaded_cameras(hass, entry, [])
    assert not entry.subentries
    assert entry.options[CONF_HLS_PREWARM_CAMERAS] == []
    assert settings(entry)["preloaded_cameras"] == []


async def test_hidden_panel_registration_and_unload(hass: HomeAssistant) -> None:
    entry = _entry(hass)
    with patch("custom_components.camera_optics._async_register_card_resource"):
        assert await async_setup_entry(hass, entry)
    panel = hass.data[DATA_PANELS][ADMINISTRATION_PATH]
    assert panel.sidebar_title is None
    assert panel.require_admin is True
    assert panel.config_panel_domain == DOMAIN
    assert panel.config["entry_id"] == entry.entry_id
    assert panel.config["_panel_custom"] == {
        "name": ADMINISTRATION_TAG,
        "embed_iframe": False,
        "trust_external": False,
        "handle_safe_area": False,
        "module_url": ADMINISTRATION_MODULE_URL,
    }
    # Card resources are tested separately; this test has no Lovelace instance.
    with patch.dict(hass.data, {"lovelace": SimpleNamespace(resources=object())}):
        assert await async_unload_entry(hass, entry)
    assert ADMINISTRATION_PATH not in hass.data[DATA_PANELS]


@pytest.mark.parametrize("admin", [True, False])
async def test_api_requires_admin_for_reads_and_writes(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, admin: bool
) -> None:
    entry = _entry(hass)
    log = BackendDiagnosticLog(enabled=True)
    runtime = SimpleNamespace(
        entry_id=entry.entry_id,
        backend_log=log,
        hls_prewarm=SimpleNamespace(diagnostics=lambda: ()),
    )
    user = MockUser(is_owner=admin).add_to_hass(hass)
    refresh_token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    token = hass.auth.async_create_access_token(refresh_token)
    async_register_command(hass, ws_administration)
    with patch(
        "custom_components.camera_optics.api.administration.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client(access_token=token)
        for update in (
            {"include_diagnostics": True},
            {"preloaded_cameras": ["camera.back"]},
            {"webrtc_candidates": ["192.168.50.10", "100.64.0.10"]},
        ):
            await client.send_json_auto_id(
                {
                    "type": f"{DOMAIN}/administration",
                    "entry_id": entry.entry_id,
                    **update,
                }
            )
            response = await client.receive_json()
            assert response["success"] is admin
            if not admin:
                assert response["error"]["code"] == "unauthorized"
            elif update.get("include_diagnostics"):
                assert response["result"]["backend_log"]["enabled"] is True
            elif "webrtc_candidates" in update:
                assert response["result"]["webrtc_candidates"] == [
                    "192.168.50.10",
                    "100.64.0.10",
                ]
        if admin:
            await client.send_json_auto_id(
                {
                    "type": f"{DOMAIN}/administration",
                    "entry_id": entry.entry_id,
                    "webrtc_candidates": ["192.168.50.11", "127.0.0.1"],
                }
            )
            rejected = await client.receive_json()
            assert rejected["success"] is False
            assert rejected["error"]["code"] == "invalid_webrtc_candidates"
        await client.send_json_auto_id(
            {"type": f"{DOMAIN}/administration", "entry_id": "missing"}
        )
        assert (await client.receive_json())["success"] is False
    assert settings(entry)["preloaded_cameras"] == (
        ["camera.back"] if admin else ["camera.front"]
    )
    assert settings(entry)["webrtc_candidates"] == (
        ["192.168.50.10", "100.64.0.10"] if admin else []
    )
    log.close()
