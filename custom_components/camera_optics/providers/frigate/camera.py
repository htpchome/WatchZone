"""Frigate camera runtime capability."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from time import monotonic
from weakref import WeakKeyDictionary

from aiohttp import ClientError
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import (
    ATTR_ENTITY_ID,
    ATTR_SUPPORTED_FEATURES,
    CONF_URL,
    SERVICE_TURN_OFF,
    SERVICE_TURN_ON,
    STATE_IDLE,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
)
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..camera import CameraRuntimeState
from ..frigate_integration import FrigateClient, async_get_frigate_client
from .http import async_request_json

CAMERA_DOMAIN = "camera"
PROVIDER = "frigate"
_CONFIG_TTL_SECONDS = 15
_CONFIG_TIMEOUT_SECONDS = 2


@dataclass(frozen=True, slots=True)
class _ConfigSource:
    base_url: str
    client: FrigateClient


@dataclass(slots=True)
class _ConfigState:
    base_url: str
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    expires: float = 0
    enabled: dict[str, bool] = field(default_factory=dict)


# Only normalized flags are retained. Key by the owning integration entry,
# since separate Frigate instances can configure the same camera name.
_CONFIG_BY_ENTRY: WeakKeyDictionary[
    HomeAssistant, WeakKeyDictionary[ConfigEntry, _ConfigState]
] = WeakKeyDictionary()


async def _async_configured_enabled(
    hass: HomeAssistant, entity_id: str, camera_name: str
) -> bool | None:
    entry = er.async_get(hass).async_get(entity_id)
    if entry is None or entry.platform != PROVIDER or entry.config_entry_id is None:
        return None
    config_entry = hass.config_entries.async_get_entry(entry.config_entry_id)
    if config_entry is None or not isinstance(
        url := config_entry.data.get(CONF_URL), str
    ):
        return None
    cache = _CONFIG_BY_ENTRY.setdefault(hass, WeakKeyDictionary())
    config = cache.get(config_entry)
    if config is None or config.base_url != url:
        config = cache[config_entry] = _ConfigState(url)
    async with config.lock:
        if monotonic() < config.expires:
            return config.enabled.get(camera_name)
        config.enabled = {}
        try:
            async with asyncio.timeout(_CONFIG_TIMEOUT_SECONDS):
                client = await async_get_frigate_client(hass, config_entry)
                if client is not None:
                    payload = await async_request_json(
                        hass, _ConfigSource(url, client), "GET", "api/config"
                    )
                    cameras = (
                        payload.get("cameras") if isinstance(payload, dict) else None
                    )
                    if isinstance(cameras, dict):
                        config.enabled = {
                            name: camera["enabled_in_config"]
                            for name, camera in cameras.items()
                            if isinstance(camera, dict)
                            and isinstance(camera.get("enabled_in_config"), bool)
                        }
        except ClientError, HomeAssistantError, TimeoutError:
            # The runtime monitor will retry on the next cache cycle.
            pass
        config.expires = monotonic() + _CONFIG_TTL_SECONDS
        return config.enabled.get(camera_name)


async def async_get_state(hass: HomeAssistant, entity_id: str) -> CameraRuntimeState:
    """Combine Frigate's configured state with HA's runtime camera entity."""
    state = hass.states.get(entity_id)
    available = state is not None and state.state not in {
        STATE_UNAVAILABLE,
        STATE_UNKNOWN,
    }
    attributes = state.attributes if state is not None else {}
    camera_name = attributes.get("camera_name")
    frigate_owned = (
        isinstance(camera_name, str)
        and bool(camera_name.strip())
        and bool(attributes.get("client_id") or attributes.get("mqtt_client_id"))
    )
    raw_supported_features = attributes.get(ATTR_SUPPORTED_FEATURES)
    if isinstance(raw_supported_features, int | str):
        try:
            supported_features = int(raw_supported_features)
        except ValueError:
            supported_features = None
    else:
        supported_features = None
    enabled = (
        await _async_configured_enabled(hass, entity_id, camera_name.strip())
        if frigate_owned and isinstance(camera_name, str)
        else None
    )
    looks_off = (
        frigate_owned
        and state is not None
        and state.state == STATE_IDLE
        and supported_features == 0
    )
    disabled = enabled is False
    available = available and not disabled and (not looks_off or enabled is True)
    return CameraRuntimeState(
        available=available,
        provider=PROVIDER,
        supported=available and frigate_owned,
        suspended=available and looks_off,
        disabled=disabled,
    )


async def async_set_suspended(
    hass: HomeAssistant,
    entity_id: str,
    suspended: bool,
    context: Context | None,
) -> None:
    """Suspend or resume Frigate using its public camera entity service."""
    await hass.services.async_call(
        CAMERA_DOMAIN,
        SERVICE_TURN_OFF if suspended else SERVICE_TURN_ON,
        {ATTR_ENTITY_ID: entity_id},
        blocking=True,
        context=context,
    )
