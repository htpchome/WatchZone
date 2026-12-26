"""CameraOptics integration setup."""

from __future__ import annotations

import logging
from pathlib import Path
from urllib.parse import urlsplit

from homeassistant.components.frontend import (
    add_extra_js_url,
    async_remove_panel,
    remove_extra_js_url,
)
from homeassistant.components.http.server import StaticPathConfig
from homeassistant.components.lovelace.const import (
    CONF_RESOURCE_TYPE_WS,
    LOVELACE_DATA,
)
from homeassistant.components.lovelace.resources import (
    ResourceStorageCollection,
    ResourceYAMLCollection,
)
from homeassistant.components.panel_custom import async_register_panel
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_ID, CONF_TYPE, CONF_URL
from homeassistant.core import HomeAssistant
from homeassistant.helpers.typing import ConfigType

from .backend_log import BackendDiagnosticLog
from .const import (
    ADMINISTRATION_FILENAME,
    ADMINISTRATION_MODULE_URL,
    ADMINISTRATION_PATH,
    ADMINISTRATION_TAG,
    CARD_FILENAME,
    CARD_MODULE_URL,
    CONF_DIAGNOSTIC_LOGGING,
    CONF_HLS_PREWARM_CAMERAS,
    CONFIG_ENTRY_VERSION,
    DATA_RUNTIME,
    DEFAULT_DIAGNOSTIC_LOGGING,
    DIAGNOSTICS_STATE_EVENT,
    DOMAIN,
    FRONTEND_URL_BASE,
    LEGACY_PRELOAD_SUBENTRY_TYPE,
    VERSION,
)
from .extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
    get_provider_registry,
)
from .features.activity_updates import ActivityUpdatesService
from .features.administration import preloaded_camera_ids, webrtc_candidates
from .features.archive_folders import archive_folders
from .features.camera_groups import CameraGroupsService
from .features.camera_runtime import CameraRuntimeService
from .features.camera_snapshots import CameraSnapshots
from .features.cases import CasesService
from .features.dashboard_navbar import settings as navbar_settings
from .features.events import EventsService
from .features.exports import ExportsService
from .features.hls_prewarm import HlsPrewarmService
from .features.layouts import StageDesignStore
from .features.live import LiveSignalingService
from .features.live_connection import LiveConnectionService
from .features.ptz import PtzService
from .features.recorded_media import RecordedMediaService
from .features.recordings import RecordingsService
from .features.reviews import ReviewsService
from .features.system_info import SystemInfoService
from .providers.frigate import camera as frigate_camera
from .providers.frigate import live as frigate_live
from .providers.frigate.activity_media import activity_media as frigate_activity_media
from .providers.frigate.activity_updates import (
    activity_updates as frigate_activity_updates,
)
from .providers.frigate.availability import (
    live_availability as frigate_live_availability,
)
from .providers.frigate.camera_groups import camera_groups as frigate_camera_groups
from .providers.frigate.capabilities import talk_capability as frigate_talk_capability
from .providers.frigate.cases import cases as frigate_cases
from .providers.frigate.events import events as frigate_events
from .providers.frigate.exports import (
    export_jobs as frigate_export_jobs,
)
from .providers.frigate.exports import (
    exports as frigate_exports,
)
from .providers.frigate.hls import live_hls as frigate_live_hls
from .providers.frigate.on_demand_recording import (
    camera_recording as frigate_camera_recording,
)
from .providers.frigate.ptz import ptz as frigate_ptz
from .providers.frigate.recorded_media import recorded_media as frigate_recorded_media
from .providers.frigate.recordings import recordings as frigate_recordings
from .providers.frigate.reviews import reviews as frigate_reviews
from .providers.frigate.source import live_source as frigate_live_source
from .providers.frigate.system_info import system_info as frigate_system_info
from .providers.home_assistant import (
    activity_sensors as home_assistant_activity_sensors,
)
from .providers.home_assistant.live_connection import (
    live_source as home_assistant_live_source,
)
from .providers.home_assistant.managed_live import HomeAssistantLiveRelay
from .providers.home_assistant.ptz import ptz as home_assistant_ptz
from .providers.home_assistant.talk import (
    talk_capability as home_assistant_talk_capability,
)
from .providers.reolink import camera as reolink_camera
from .providers.reolink.archive import ArchiveProvider
from .runtime import CameraOpticsRuntime

_LOGGER = logging.getLogger(__name__)

_FRONTEND_DIRECTORY = Path(__file__).parent / "frontend"
_CARD_PATH = _FRONTEND_DIRECTORY / CARD_FILENAME
_ADMINISTRATION_PATH = _FRONTEND_DIRECTORY / ADMINISTRATION_FILENAME
_ASSET_DIRECTORY = _FRONTEND_DIRECTORY / "assets"
_MEDIA_NETWORK_DIRECTORY = _FRONTEND_DIRECTORY / "media-network"
_NAVBAR_PATH = _FRONTEND_DIRECTORY / "dashboard-navbar.js"
_NAVBAR_URL = f"{FRONTEND_URL_BASE}/{_NAVBAR_PATH.name}?v={VERSION}"
_DATA_NAVBAR_MODULE = "navbar_module"
_DATA_RESOURCE_ID = "resource_id"
_DATA_YAML_RESOURCE = "yaml_resource"
_DATA_BUILTIN_PROVIDERS = "builtin_providers_registered"

type CameraOpticsConfigEntry = ConfigEntry[CameraOpticsRuntime]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the packaged frontend's authenticated static routes."""
    for asset_path in (_CARD_PATH, _ADMINISTRATION_PATH):
        if not asset_path.is_file():
            _LOGGER.error("Packaged frontend asset is missing: %s", asset_path)
            return False

    static_paths = [
        StaticPathConfig(
            f"{FRONTEND_URL_BASE}/{CARD_FILENAME}",
            str(_CARD_PATH),
            False,
        )
    ]
    if _ASSET_DIRECTORY.is_dir():
        static_paths.append(
            StaticPathConfig(
                f"{FRONTEND_URL_BASE}/assets",
                str(_ASSET_DIRECTORY),
                True,
            )
        )
    if _MEDIA_NETWORK_DIRECTORY.is_dir():
        # These stable worker URLs own only this narrow browser-worker scope.
        # They contain no credentials/media and must update with the integration.
        static_paths.append(
            StaticPathConfig(
                f"{FRONTEND_URL_BASE}/media-network",
                str(_MEDIA_NETWORK_DIRECTORY),
                False,
            )
        )

    static_paths.append(
        StaticPathConfig(
            f"{FRONTEND_URL_BASE}/{ADMINISTRATION_FILENAME}",
            str(_ADMINISTRATION_PATH),
            False,
        )
    )
    if _NAVBAR_PATH.is_file():
        static_paths.append(
            StaticPathConfig(
                f"{FRONTEND_URL_BASE}/{_NAVBAR_PATH.name}", str(_NAVBAR_PATH), False
            )
        )
    await hass.http.async_register_static_paths(static_paths)
    hass.data.setdefault(DOMAIN, {})
    _register_builtin_providers(hass)
    from .api.activity_updates import (
        async_register as async_register_activity_updates_api,
    )
    from .api.administration import async_register as async_register_administration_api
    from .api.archive_folders import (
        async_register as async_register_archive_folders_api,
    )
    from .api.bootstrap_status import (
        async_register as async_register_bootstrap_status_api,
    )
    from .api.camera import async_register as async_register_camera_api
    from .api.camera_groups import async_register as async_register_camera_groups_api
    from .api.cases import async_register as async_register_cases_api
    from .api.dashboard_navbar import (
        async_register as async_register_dashboard_navbar_api,
    )
    from .api.diagnostics import async_register as async_register_diagnostics_api
    from .api.events import async_register as async_register_events_api
    from .api.exports import async_register as async_register_exports_api
    from .api.live import async_register as async_register_live_api
    from .api.ptz import async_register as async_register_ptz_api
    from .api.recorded_media import async_register as async_register_recorded_media_api
    from .api.recordings import async_register as async_register_recordings_api
    from .api.reviews import async_register as async_register_reviews_api
    from .api.swipe_navigation import (
        async_register as async_register_swipe_navigation_api,
    )
    from .api.system_info import async_register as async_register_system_info_api
    from .api.talk import async_register as async_register_talk_api

    async_register_diagnostics_api(hass)
    async_register_administration_api(hass)
    async_register_archive_folders_api(hass)
    async_register_bootstrap_status_api(hass)
    async_register_activity_updates_api(hass)
    async_register_camera_api(hass)
    async_register_cases_api(hass)
    async_register_camera_groups_api(hass)
    async_register_events_api(hass)
    async_register_exports_api(hass)
    async_register_live_api(hass)
    async_register_talk_api(hass)
    async_register_ptz_api(hass)
    async_register_recordings_api(hass)
    async_register_recorded_media_api(hass)
    async_register_reviews_api(hass)
    async_register_system_info_api(hass)
    async_register_swipe_navigation_api(hass)
    async_register_dashboard_navbar_api(hass)
    return True


async def async_setup_entry(
    hass: HomeAssistant, entry: CameraOpticsConfigEntry
) -> bool:
    """Set up the configured CameraOptics application."""
    providers = _register_builtin_providers(hass)
    camera_runtime = CameraRuntimeService(hass, providers)
    backend_log = BackendDiagnosticLog(enabled=_diagnostic_logging_enabled(entry))
    live_relay = HomeAssistantLiveRelay(
        hass,
        diagnostics=backend_log,
        get_candidates=lambda: webrtc_candidates(entry),
    )
    hls_prewarm = HlsPrewarmService(
        hass,
        diagnostics=backend_log,
        prepare_relay_source=live_relay.async_prepare_source,
    )
    stage_designs = StageDesignStore(hass)
    runtime = CameraOpticsRuntime(
        entry_id=entry.entry_id,
        backend_log=backend_log,
        activity_updates=ActivityUpdatesService(hass, providers),
        camera_runtime=camera_runtime,
        camera_snapshots=CameraSnapshots(hass),
        cases=CasesService(hass, providers),
        camera_groups=CameraGroupsService(hass, providers),
        hls_prewarm=hls_prewarm,
        live_signaling=LiveSignalingService(
            hass, providers, prepare_relay_signaling=live_relay.async_prepare_signaling
        ),
        close_live_relay=live_relay.async_close,
        live_connection=LiveConnectionService(hass, providers),
        stage_designs=stage_designs,
        ptz=PtzService(hass, providers, diagnostics=backend_log),
        recordings=RecordingsService(hass, providers),
        recorded_media=RecordedMediaService(hass, providers),
        events=EventsService(hass, providers),
        exports=ExportsService(hass, providers),
        reviews=ReviewsService(hass, providers),
        system_info=SystemInfoService(hass, providers),
    )
    try:
        await camera_runtime.async_setup()
        await hls_prewarm.async_setup(preloaded_camera_ids(entry))
        await stage_designs.async_setup()
        await runtime.camera_groups.async_setup()
        await _async_register_card_resource(hass)
        await async_register_panel(
            hass,
            frontend_url_path=ADMINISTRATION_PATH,
            webcomponent_name=ADMINISTRATION_TAG,
            module_url=ADMINISTRATION_MODULE_URL,
            require_admin=True,
            config_panel_domain=DOMAIN,
            config={"entry_id": entry.entry_id},
            embed_iframe=False,
        )
    except BaseException:
        await runtime.async_close()
        raise

    backend_log.record(
        logging.INFO, "integration", "started", "Integration services started"
    )
    entry.runtime_data = runtime
    hass.data.setdefault(DOMAIN, {})[DATA_RUNTIME] = runtime
    _update_navbar_module(hass, enabled=bool(navbar_settings(entry)["bars"]))
    hass.bus.async_fire(
        DIAGNOSTICS_STATE_EVENT,
        {"enabled": backend_log.enabled, "generation": backend_log.capture_generation},
    )
    entry.async_on_unload(entry.add_update_listener(_async_entry_updated))
    return True


def _update_navbar_module(hass: HomeAssistant, *, enabled: bool) -> None:
    domain_data = hass.data[DOMAIN]
    if enabled and _NAVBAR_PATH.is_file():
        if not domain_data.get(_DATA_NAVBAR_MODULE):
            add_extra_js_url(hass, _NAVBAR_URL)
            domain_data[_DATA_NAVBAR_MODULE] = True
    elif domain_data.pop(_DATA_NAVBAR_MODULE, False):
        remove_extra_js_url(hass, _NAVBAR_URL)


async def _async_entry_updated(
    hass: HomeAssistant, entry: CameraOpticsConfigEntry
) -> None:
    """Apply integration settings without reloading frontend resources."""
    _update_navbar_module(hass, enabled=bool(navbar_settings(entry)["bars"]))
    log = entry.runtime_data.backend_log
    enabled = _diagnostic_logging_enabled(entry)
    changed = enabled != log.enabled
    log.set_enabled(enabled)
    if changed:
        hass.bus.async_fire(
            DIAGNOSTICS_STATE_EVENT,
            {"enabled": enabled, "generation": log.capture_generation},
        )
        if enabled:
            for status in entry.runtime_data.hls_prewarm.diagnostics():
                log.record(
                    logging.INFO,
                    "preload",
                    "capture_state",
                    f"{status.entity_id}: {status.state} when capture enabled",
                )
    await entry.runtime_data.hls_prewarm.async_set_entities(preloaded_camera_ids(entry))


def _diagnostic_logging_enabled(entry: ConfigEntry) -> bool:
    """Return the integration-wide volatile logging preference."""
    return (
        entry.options.get(CONF_DIAGNOSTIC_LOGGING, DEFAULT_DIAGNOSTIC_LOGGING) is True
    )


async def async_migrate_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Retire the preload child while preserving the configured camera order."""
    if entry.version > CONFIG_ENTRY_VERSION:
        return False
    if entry.version == CONFIG_ENTRY_VERSION:
        return True

    children = entry.get_subentries_of_type(LEGACY_PRELOAD_SUBENTRY_TYPE)
    selected = (
        children[0].data.get(CONF_HLS_PREWARM_CAMERAS, [])
        if children
        else entry.options.get(CONF_HLS_PREWARM_CAMERAS, [])
    )
    # Save the authoritative selection before removing its old owner. Keeping
    # the old version until removal completes makes an interrupted retry safe.
    hass.config_entries.async_update_entry(
        entry,
        options={
            **entry.options,
            CONF_HLS_PREWARM_CAMERAS: list(selected),
        },
    )
    for child in children:
        hass.config_entries.async_remove_subentry(entry, child.subentry_id)
    hass.config_entries.async_update_entry(entry, version=CONFIG_ENTRY_VERSION)
    return True


def _register_builtin_providers(hass: HomeAssistant) -> ProviderRegistry:
    """Compose built-in capabilities once without importing on the event loop."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    registry = get_provider_registry(hass)
    if domain_data.get(_DATA_BUILTIN_PROVIDERS) is True:
        return registry
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="home_assistant",
            entity_platforms=frozenset(),
            entity_signaling_acceleration=True,
            activity_sensors=home_assistant_activity_sensors,
            live_source=home_assistant_live_source,
            ptz=home_assistant_ptz,
            talk_capability=home_assistant_talk_capability,
        )
    )
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate_go2rtc",
            entity_platforms=frozenset({"frigate"}),
            activity_updates=frigate_activity_updates,
            camera_runtime=frigate_camera,
            camera_recording=frigate_camera_recording,
            camera_runtime_poll_interval=1.0,
            live_signaling=frigate_live,
            live_source=frigate_live_source,
            live_hls=frigate_live_hls,
            live_availability=frigate_live_availability,
            talk_signaling=frigate_live,
            talk_capability=frigate_talk_capability,
            ptz=frigate_ptz,
            recordings=frigate_recordings,
            fixed_camera_archive=True,
            recorded_media=frigate_recorded_media,
            activity_media=frigate_activity_media,
            events=frigate_events,
            exports=frigate_exports,
            export_jobs=frigate_export_jobs,
            cases=frigate_cases,
            camera_groups=frigate_camera_groups,
            reviews=frigate_reviews,
            system_info=frigate_system_info,
        )
    )
    reolink_archive = ArchiveProvider(
        hass, lambda entity_id: archive_folders(hass, entity_id)
    )
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id=reolink_camera.PROVIDER,
            entity_platforms=frozenset({reolink_camera.PROVIDER}),
            camera_runtime=reolink_camera,
            archive_playback=reolink_archive,
            archive_folders=reolink_archive,
            activity_media=reolink_archive,
            recordings=reolink_archive,
            reviews=reolink_archive,
        ),
        default_folder_format=True,
    )
    domain_data[_DATA_BUILTIN_PROVIDERS] = True
    return registry


async def async_unload_entry(
    hass: HomeAssistant, entry: CameraOpticsConfigEntry
) -> bool:
    """Unload CameraOptics and remove its Lovelace module resource."""
    domain_data = hass.data.get(DOMAIN)
    if not domain_data:
        return True

    hass.bus.async_fire(DIAGNOSTICS_STATE_EVENT, {"enabled": False})
    async_remove_panel(hass, ADMINISTRATION_PATH, warn_if_unknown=False)
    _update_navbar_module(hass, enabled=False)
    await entry.runtime_data.async_close()
    domain_data.pop(DATA_RUNTIME, None)

    resources = hass.data[LOVELACE_DATA].resources
    if resource_id := domain_data.pop(_DATA_RESOURCE_ID, None):
        if isinstance(resources, ResourceStorageCollection):
            await resources.async_delete_item(resource_id)
    if yaml_resource := domain_data.pop(_DATA_YAML_RESOURCE, None):
        if (
            isinstance(resources, ResourceYAMLCollection)
            and yaml_resource in resources.data
        ):
            resources.data.remove(yaml_resource)

    return True


def _is_camera_optics_resource(resource: dict[str, object]) -> bool:
    """Return whether a Lovelace resource points at CameraOptics's stable entry."""
    url = resource.get(CONF_URL)
    return isinstance(url, str) and urlsplit(url).path == (
        f"{FRONTEND_URL_BASE}/{CARD_FILENAME}"
    )


async def _async_register_card_resource(hass: HomeAssistant) -> None:
    """Register the card through Lovelace's awaited module-resource path."""
    domain_data = hass.data.setdefault(DOMAIN, {})
    resources = hass.data[LOVELACE_DATA].resources
    await resources.async_get_info()
    existing = next(
        (item for item in resources.async_items() if _is_camera_optics_resource(item)),
        None,
    )

    if isinstance(resources, ResourceStorageCollection):
        if existing is None:
            existing = await resources.async_create_item(
                {
                    CONF_RESOURCE_TYPE_WS: "module",
                    CONF_URL: CARD_MODULE_URL,
                }
            )
        elif (
            existing.get(CONF_TYPE) != "module"
            or existing.get(CONF_URL) != CARD_MODULE_URL
        ):
            existing = await resources.async_update_item(
                existing[CONF_ID],
                {
                    CONF_RESOURCE_TYPE_WS: "module",
                    CONF_URL: CARD_MODULE_URL,
                },
            )
        domain_data[_DATA_RESOURCE_ID] = existing[CONF_ID]
        return

    assert isinstance(resources, ResourceYAMLCollection)
    if existing is None:
        existing = {CONF_TYPE: "module", CONF_URL: CARD_MODULE_URL}
        resources.data.append(existing)
        domain_data[_DATA_YAML_RESOURCE] = existing
