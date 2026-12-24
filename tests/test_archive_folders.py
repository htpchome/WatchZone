"""Archive settings accept one quality and validate the whole assignment."""

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import (
    CLIENT_ID,
    MockConfigEntry,
    MockUser,
)

from custom_components.camera_optics import _register_builtin_providers
from custom_components.camera_optics.api.archive_folders import async_register
from custom_components.camera_optics.const import DOMAIN
from custom_components.camera_optics.features.archive_folders import (
    archive_assignments,
    archive_folders,
    async_save_archive_folders,
)


async def test_archive_save_merges_cameras_and_restores_auto(hass, tmp_path):
    hass.config.media_dirs = {"local": str(tmp_path)}
    (tmp_path / "camera clips").mkdir()
    entry = MockConfigEntry(domain=DOMAIN, options={"diagnostic_logging": True})
    entry.add_to_hass(hass)
    entry.mock_state(hass, ConfigEntryState.LOADED)
    choices = {"low": "media-source://reolink/RES|entry|0|sub"}
    copied = "media-source://media_source/local/camera clips"

    await async_save_archive_folders(
        hass, entry, "camera.one", {"low": choices["low"]}, choices, mode="manual"
    )
    await async_save_archive_folders(
        hass, entry, "camera.two", {"high": copied}, {}, mode="manual"
    )
    for untrusted in (
        "https://external.invalid/folder",
        "media-source://media_source/local/../clips",
        "media-source://reolink/RES|entry|1|sub",
        "media-source://media_source/local/missing",
    ):
        with pytest.raises(HomeAssistantError):
            await async_save_archive_folders(
                hass,
                entry,
                "camera.two",
                {"low": untrusted, "high": copied},
                {},
                mode="manual",
            )
    assert archive_assignments(entry) == {
        "camera.one": {"mode": "manual", "folders": choices},
        "camera.two": {"mode": "manual", "folders": {"high": copied}},
    }
    assert archive_folders(hass, "camera.one") == choices
    await async_save_archive_folders(
        hass, entry, "camera.one", {}, {}, mode="automatic"
    )
    assert archive_assignments(entry)["camera.one"] == {
        "mode": "automatic",
        "folders": choices,
    }
    assert archive_folders(hass, "camera.one") == {}
    assert archive_folders(hass, "camera.two") == {"high": copied}
    assert entry.options["diagnostic_logging"] is True


async def test_archive_catalog_and_writes_require_admin(hass, hass_ws_client):
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    async_register(hass)
    user = MockUser(is_owner=False).add_to_hass(hass)
    refresh_token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    client = await hass_ws_client(
        access_token=hass.auth.async_create_access_token(refresh_token)
    )
    for update in ({}, {"entity_id": "camera.one", "folders": {}, "mode": "automatic"}):
        await client.send_json_auto_id(
            {"type": f"{DOMAIN}/archive_folders", "entry_id": entry.entry_id, **update}
        )
        result = await client.receive_json()
        assert not result["success"]
        assert result["error"]["code"] == "unauthorized"


async def test_saved_flat_assignments_keep_manual_mode(hass):
    folders = {"low": "media-source://media_source/local/copied"}
    entry = MockConfigEntry(
        domain=DOMAIN, options={"archive_folders": {"camera.one": folders}}
    )
    entry.add_to_hass(hass)
    entry.mock_state(hass, ConfigEntryState.LOADED)
    assert archive_folders(hass, "camera.one") == folders


async def test_catalog_includes_onvif_and_snapshot_cameras(
    hass, hass_ws_client, tmp_path
):
    hass.config.media_dirs = {"local": str(tmp_path)}
    (tmp_path / "clips").mkdir()
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    registry = er.async_get(hass)
    onvif = registry.async_get_or_create("camera", "onvif", "onvif")
    snapshot = registry.async_get_or_create("camera", "reolink", "hub_0_snapshots_sub")
    frigate = registry.async_get_or_create("camera", "frigate", "frigate")
    hass.states.async_set("camera.yaml_camera", "idle")
    _register_builtin_providers(hass)
    async_register(hass)
    client = await hass_ws_client()
    payload = {"type": f"{DOMAIN}/archive_folders", "entry_id": entry.entry_id}
    await client.send_json_auto_id(payload)
    result = await client.receive_json()
    catalogs = {row["entity_id"]: row["catalog"] for row in result["result"]}
    assert set(catalogs) == {onvif.entity_id, snapshot.entity_id, "camera.yaml_camera"}
    assert catalogs[onvif.entity_id]["native"] == {}

    update = {
        "mode": "manual",
        "folders": {"high": "media-source://media_source/local/clips"},
    }
    await client.send_json_auto_id({**payload, **update, "entity_id": onvif.entity_id})
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id(
        {**payload, **update, "entity_id": frigate.entity_id}
    )
    assert not (await client.receive_json())["success"]
