"""Tests for CameraOptics setup and frontend registration."""

import logging
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.components.lovelace.dashboard import LovelaceStorage
from homeassistant.components.lovelace.resources import (
    ResourceStorageCollection,
    ResourceYAMLCollection,
)
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.camera_optics import (
    _register_builtin_providers,
    async_migrate_entry,
    async_setup,
    async_setup_entry,
    async_unload_entry,
)
from custom_components.camera_optics.backend_log import BackendDiagnosticLog
from custom_components.camera_optics.const import (
    CARD_MODULE_URL,
    CONF_DIAGNOSTIC_LOGGING,
    CONF_HLS_PREWARM_CAMERAS,
    CONFIG_ENTRY_VERSION,
    DATA_RUNTIME,
    DOMAIN,
)
from custom_components.camera_optics.features.administration import (
    preloaded_camera_ids,
    save_preloaded_cameras,
)
from custom_components.camera_optics.providers.frigate import camera as frigate_camera
from custom_components.camera_optics.providers.frigate import live as frigate_live
from custom_components.camera_optics.runtime import CameraOpticsRuntime


def test_builtin_provider_composition_is_idempotent(hass: HomeAssistant) -> None:
    """The composition root registers concrete built-ins exactly once."""
    first = _register_builtin_providers(hass)
    second = _register_builtin_providers(hass)

    assert second is first
    assert first.camera_runtime("frigate") is frigate_camera
    assert first.live_signaling("frigate") is frigate_live


async def test_migration_preserves_version_one_prewarm_options(
    hass: HomeAssistant,
) -> None:
    """Version one entries keep their selected cameras without dual storage."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={},
        options={
            CONF_HLS_PREWARM_CAMERAS: ["camera.porch", "camera.garage"],
            "unrelated": True,
        },
        version=1,
    )
    entry.add_to_hass(hass)

    assert await async_migrate_entry(hass, entry)

    assert entry.version == CONFIG_ENTRY_VERSION
    assert entry.options == {
        "unrelated": True,
        CONF_HLS_PREWARM_CAMERAS: ["camera.porch", "camera.garage"],
    }
    assert not entry.subentries
    assert preloaded_camera_ids(entry) == ["camera.porch", "camera.garage"]


async def test_setup_registers_packaged_frontend(
    hass: HomeAssistant, tmp_path: Path
) -> None:
    """The stable entry is uncached and hashed assets are cached."""
    card_path = tmp_path / "camera-optics.js"
    card_path.write_text("", encoding="utf-8")
    administration_path = tmp_path / "administration.js"
    administration_path.write_text("", encoding="utf-8")
    asset_path = tmp_path / "assets"
    asset_path.mkdir()
    media_network_path = tmp_path / "media-network"
    media_network_path.mkdir()
    register = AsyncMock()
    register_view = Mock()

    with (
        patch("custom_components.camera_optics._CARD_PATH", card_path),
        patch(
            "custom_components.camera_optics._ADMINISTRATION_PATH", administration_path
        ),
        patch("custom_components.camera_optics._ASSET_DIRECTORY", asset_path),
        patch(
            "custom_components.camera_optics._MEDIA_NETWORK_DIRECTORY",
            media_network_path,
        ),
        patch.object(
            hass,
            "http",
            SimpleNamespace(
                async_register_static_paths=register,
                register_view=register_view,
            ),
        ),
    ):
        assert await async_setup(hass, {})

    paths = register.await_args.args[0]
    assert paths[0].cache_headers is False
    assert paths[1].cache_headers is True
    assert paths[2].url_path == "/camera_optics/frontend/media-network"
    assert paths[2].path == str(media_network_path)
    assert paths[2].cache_headers is False
    assert paths[3].url_path == "/camera_optics/frontend/administration.js"
    assert paths[3].path == str(administration_path)
    assert paths[3].cache_headers is False
    assert register_view.call_count == 6
    assert {
        "api:camera_optics:activity-media",
        "api:camera_optics:camera-snapshot",
    } <= {call.args[0].name for call in register_view.call_args_list}


async def test_entry_adds_and_removes_card_module(hass: HomeAssistant) -> None:
    """Config-entry lifecycle controls an awaited Lovelace module resource."""
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    resources = ResourceStorageCollection(hass, LovelaceStorage(hass, None))
    hass.data[LOVELACE_DATA] = SimpleNamespace(resources=resources)

    assert await async_setup_entry(hass, entry)
    assert entry.runtime_data.entry_id == entry.entry_id
    assert resources.async_items() == [
        {
            "id": resources.async_items()[0]["id"],
            "type": "module",
            "url": CARD_MODULE_URL,
        }
    ]

    assert await async_unload_entry(hass, entry)
    assert resources.async_items() == []


async def test_panel_save_reconciles_running_service(hass: HomeAssistant) -> None:
    """Panel saves update one runtime owner without reloading the card resource."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={},
        version=CONFIG_ENTRY_VERSION,
        options={CONF_HLS_PREWARM_CAMERAS: ["camera.porch"]},
    )
    entry.add_to_hass(hass)
    resources = ResourceStorageCollection(hass, LovelaceStorage(hass, None))
    hass.data[LOVELACE_DATA] = SimpleNamespace(resources=resources)
    assert await async_setup_entry(hass, entry)
    runtime = entry.runtime_data
    resource_ids = [item["id"] for item in resources.async_items()]
    save_preloaded_cameras(hass, entry, ["camera.garage", "camera.porch"])
    await hass.async_block_till_done()
    assert [status.entity_id for status in runtime.hls_prewarm.diagnostics()] == [
        "camera.garage",
        "camera.porch",
    ]
    assert entry.runtime_data is runtime
    assert [item["id"] for item in resources.async_items()] == resource_ids
    assert not entry.subentries


async def test_option_update_reconciles_and_releases_diagnostic_log(
    hass: HomeAssistant,
) -> None:
    """The logging switch takes effect without reload and releases its buffer."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={},
        options={CONF_DIAGNOSTIC_LOGGING: True},
    )
    entry.add_to_hass(hass)
    resources = ResourceStorageCollection(hass, LovelaceStorage(hass, None))
    hass.data[LOVELACE_DATA] = SimpleNamespace(resources=resources)

    assert await async_setup_entry(hass, entry)
    assert entry.runtime_data.backend_log.enabled
    entry.runtime_data.backend_log.record(
        20,
        "lifecycle",
        "test_event",
        "Retained only while enabled",
    )
    assert entry.runtime_data.backend_log.snapshot()["records"]

    hass.config_entries.async_update_entry(
        entry,
        options={CONF_DIAGNOSTIC_LOGGING: False},
    )
    await hass.async_block_till_done()

    assert entry.runtime_data.backend_log.snapshot()["enabled"] is False
    assert entry.runtime_data.backend_log.snapshot()["records"] == []
    assert await async_unload_entry(hass, entry)


async def test_setup_failure_releases_diagnostic_handler(
    hass: HomeAssistant,
) -> None:
    """A late setup failure cannot leave the diagnostic handler attached."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={},
        options={CONF_DIAGNOSTIC_LOGGING: True},
    )
    entry.add_to_hass(hass)
    resources = ResourceStorageCollection(hass, LovelaceStorage(hass, None))
    hass.data[LOVELACE_DATA] = SimpleNamespace(resources=resources)

    with patch(
        "custom_components.camera_optics._async_register_card_resource",
        side_effect=RuntimeError("registration failed"),
    ):
        with pytest.raises(RuntimeError, match="registration failed"):
            await async_setup_entry(hass, entry)

    package_logger = logging.getLogger("custom_components.camera_optics")
    assert not any(
        isinstance(handler, BackendDiagnosticLog) for handler in package_logger.handlers
    )


async def test_partial_setup_failure_closes_initialized_services(
    hass: HomeAssistant,
) -> None:
    """A failure during setup unwinds services without publishing the runtime."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={},
        options={CONF_DIAGNOSTIC_LOGGING: True},
    )
    entry.add_to_hass(hass)
    camera_close = AsyncMock()
    prewarm_close = AsyncMock()

    with (
        patch(
            "custom_components.camera_optics.CameraRuntimeService.async_close",
            camera_close,
        ),
        patch(
            "custom_components.camera_optics.HlsPrewarmService.async_close",
            prewarm_close,
        ),
        patch(
            "custom_components.camera_optics.StageDesignStore.async_setup",
            side_effect=RuntimeError("layout setup failed"),
        ),
    ):
        with pytest.raises(RuntimeError, match="layout setup failed"):
            await async_setup_entry(hass, entry)

    camera_close.assert_awaited_once()
    prewarm_close.assert_awaited_once()
    assert DATA_RUNTIME not in hass.data[DOMAIN]
    package_logger = logging.getLogger("custom_components.camera_optics")
    assert not any(
        isinstance(handler, BackendDiagnosticLog) for handler in package_logger.handlers
    )


async def test_runtime_close_continues_after_service_failure(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """One failed cleanup cannot prevent the remaining services from closing."""
    service_names = (
        "activity_updates",
        "camera_runtime",
        "camera_snapshots",
        "cases",
        "hls_prewarm",
        "live_signaling",
        "ptz",
        "recordings",
        "recorded_media",
        "events",
        "exports",
        "reviews",
    )
    services = {
        name: SimpleNamespace(async_close=AsyncMock()) for name in service_names
    }
    services["activity_updates"].async_close.side_effect = RuntimeError(
        "cleanup failed"
    )
    backend_log = Mock()
    runtime = CameraOpticsRuntime(
        entry_id="test-entry",
        backend_log=backend_log,
        live_connection=Mock(),
        close_live_relay=AsyncMock(),
        stage_designs=Mock(),
        system_info=Mock(),
        camera_groups=Mock(),
        **services,
    )

    with caplog.at_level(logging.ERROR):
        await runtime.async_close()

    for service in services.values():
        service.async_close.assert_awaited_once()
    backend_log.close.assert_called_once()
    assert "Unable to close activity updates service" in caplog.text


async def test_entry_updates_existing_card_resource(hass: HomeAssistant) -> None:
    """A version change updates one existing resource instead of duplicating it."""
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    resources = ResourceStorageCollection(hass, LovelaceStorage(hass, None))
    hass.data[LOVELACE_DATA] = SimpleNamespace(resources=resources)
    existing = await resources.async_create_item(
        {"res_type": "module", "url": "/camera_optics/frontend/camera-optics.js?v=old"}
    )

    assert await async_setup_entry(hass, entry)

    assert resources.async_items() == [
        {"id": existing["id"], "type": "module", "url": CARD_MODULE_URL}
    ]


async def test_entry_registers_runtime_resource_in_yaml_mode(
    hass: HomeAssistant,
) -> None:
    """YAML resource mode receives an awaited runtime resource without extra JS."""
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    resources = ResourceYAMLCollection([])
    hass.data[LOVELACE_DATA] = SimpleNamespace(resources=resources)

    assert await async_setup_entry(hass, entry)
    assert resources.async_items() == [{"type": "module", "url": CARD_MODULE_URL}]

    assert await async_unload_entry(hass, entry)
    assert resources.async_items() == []


@pytest.mark.parametrize(
    "cameras", [["camera.garage", "camera.hall", "camera.doorbell"], []]
)
async def test_migration_retires_renamed_child_without_losing_selection(
    hass: HomeAssistant, cameras: list[str]
) -> None:
    """Schema two's child remains authoritative, including an empty allowlist."""
    import json

    fixture = json.loads(
        (Path(__file__).parent / "fixtures/preload-config-entry-v2.json").read_text()
    )
    fixture["subentries_data"][0]["data"][CONF_HLS_PREWARM_CAMERAS] = cameras
    # A stale earlier copy must not override the active schema-two child.
    fixture["options"][CONF_HLS_PREWARM_CAMERAS] = ["camera.stale"]
    fixture["subentries_data"].append(
        {
            "subentry_type": "unrelated_provider",
            "unique_id": "provider-1",
            "title": "Unrelated provider",
            "data": {"preserved": True},
        }
    )
    entry = MockConfigEntry(**fixture)
    entry.add_to_hass(hass)
    assert await async_migrate_entry(hass, entry)
    assert entry.version == CONFIG_ENTRY_VERSION
    assert entry.title == "My CameraOptics"
    assert entry.data == {"unrelated": "preserved"}
    assert entry.options == {
        "diagnostic_logging": True,
        "unrelated": 42,
        CONF_HLS_PREWARM_CAMERAS: cameras,
    }
    assert not entry.get_subentries_of_type("camera_preload")
    assert len(entry.get_subentries_of_type("unrelated_provider")) == 1
    # Retry and future panel writes cannot resurrect the child.
    assert await async_migrate_entry(hass, entry)
    save_preloaded_cameras(hass, entry, ["camera.front"])
    assert not entry.get_subentries_of_type("camera_preload")
    assert preloaded_camera_ids(entry) == ["camera.front"]


async def test_migration_retries_after_old_child_removal(hass: HomeAssistant) -> None:
    """A schema-two entry already copied to options keeps that selection."""
    entry = MockConfigEntry(
        domain=DOMAIN,
        version=2,
        data={},
        options={CONF_HLS_PREWARM_CAMERAS: ["camera.hall"]},
    )
    entry.add_to_hass(hass)
    assert await async_migrate_entry(hass, entry)
    assert preloaded_camera_ids(entry) == ["camera.hall"]
    assert entry.version == CONFIG_ENTRY_VERSION


async def test_migration_rejects_unknown_future_schema(hass: HomeAssistant) -> None:
    entry = MockConfigEntry(domain=DOMAIN, version=CONFIG_ENTRY_VERSION + 1, data={})
    entry.add_to_hass(hass)
    assert not await async_migrate_entry(hass, entry)
    assert entry.options == {}
