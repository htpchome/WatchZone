"""Frigate's native on-demand recording, shared by every camera/client."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from dataclasses import dataclass, field
from math import ceil
from time import monotonic, time
from typing import Any

from homeassistant.const import CONF_URL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ...const import DOMAIN, NAME
from ..camera import CameraRecordingState
from ..frigate_integration import FrigateClient, async_get_frigate_runtime
from .http import async_request_json

_NATIVE_LABEL = "on_demand"
_LEGACY_LABEL = f"{DOMAIN}_recording"
_STATUS_INTERVAL = 5.0
_MAX_INSTANCES = 16
_EVENT_LIMIT = 1000


def normalize_legacy_recording_labels(
    labels: tuple[str, ...], sub_labels: tuple[str, ...]
) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Present dev.180's accidental branding as the native recording label."""
    legacy = {_LEGACY_LABEL, f"{_LEGACY_LABEL}:{NAME}", f"{_LEGACY_LABEL}: {NAME}"}
    if not any(label in legacy for label in labels):
        return labels, sub_labels
    return (
        tuple(
            dict.fromkeys(
                _NATIVE_LABEL if label in legacy else label for label in labels
            )
        ),
        tuple(label for label in sub_labels if label != NAME),
    )


@dataclass(frozen=True, slots=True)
class _Source:
    base_url: str
    client: FrigateClient
    entry_id: str
    camera_name: str
    supported: bool


async def _source(hass: HomeAssistant, entity_id: str) -> _Source:
    """Resolve control identity without touching live media or stream_source."""
    entry = er.async_get(hass).async_get(entity_id)
    state = hass.states.get(entity_id)
    if entry is None or entry.platform != "frigate" or entry.config_entry_id is None:
        raise HomeAssistantError("On-demand recording is unavailable")
    config_entry = hass.config_entries.async_get_entry(entry.config_entry_id)
    camera_name = state.attributes.get("camera_name") if state else None
    if config_entry is None or not isinstance(camera_name, str):
        raise HomeAssistantError("On-demand recording is unavailable")
    base_url = config_entry.data.get(CONF_URL)
    client, _ = await async_get_frigate_runtime(hass, config_entry)
    if client is None or not isinstance(base_url, str):
        raise HomeAssistantError("On-demand recording is unavailable")
    data = hass.data.get("frigate", {}).get(entry.config_entry_id, {})
    config = data.get("config", {}) if isinstance(data, dict) else {}
    cameras = config.get("cameras", {}) if isinstance(config, dict) else {}
    camera = cameras.get(camera_name, {}) if isinstance(cameras, dict) else {}
    record = camera.get("record", {}) if isinstance(camera, dict) else {}
    # This is the same configured capability used by Frigate 0.16's live UI.
    supported = (
        isinstance(record, dict)
        and record.get("enabled_in_config", record.get("enabled")) is True
    )
    return _Source(base_url, client, entry.config_entry_id, camera_name, supported)


@dataclass(slots=True)
class _Instance:
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    events: list[dict[str, Any]] = field(default_factory=list)
    expires: float = 0.0
    write_expires: float = 0.0
    legacy_repaired: bool = False
    refresh_failed: bool = False


class FrigateCameraRecordingProvider:
    """One bounded status query per Frigate instance, never per camera."""

    def __init__(self) -> None:
        self._instances: OrderedDict[tuple[int, str], _Instance] = OrderedDict()

    def _instance(self, hass: HomeAssistant, source: _Source) -> _Instance:
        key = (id(hass), source.entry_id)
        instance = self._instances.setdefault(key, _Instance())
        self._instances.move_to_end(key)
        while len(self._instances) > _MAX_INSTANCES:
            self._instances.popitem(last=False)
        return instance

    async def _end(self, hass: HomeAssistant, source: _Source, event_id: str) -> None:
        result = await async_request_json(
            hass,
            source,
            "PUT",
            f"api/events/{event_id}/end",
            json_body={"end_time": ceil(time())},
        )
        if not isinstance(result, dict) or result.get("success") is not True:
            raise HomeAssistantError("Unable to stop on-demand recording")

    async def _refresh(
        self,
        hass: HomeAssistant,
        source: _Source,
        instance: _Instance,
        *,
        force: bool = False,
    ) -> None:
        now = monotonic()
        if now < instance.write_expires or (not force and now < instance.expires):
            if instance.refresh_failed:
                raise HomeAssistantError("Unable to read on-demand recording state")
            return
        instance.refresh_failed = False
        try:
            payload = await async_request_json(
                hass,
                source,
                "GET",
                "api/events",
                params={
                    "labels": _NATIVE_LABEL
                    if instance.legacy_repaired
                    else f"{_NATIVE_LABEL},{_LEGACY_LABEL}",
                    "in_progress": "1",
                    "include_thumbnails": "0",
                    "limit": str(_EVENT_LIMIT),
                },
                bypass_cache=True,
            )
            if not isinstance(payload, list):
                raise HomeAssistantError("Unable to read on-demand recording state")
            rows = [
                row
                for row in payload
                if isinstance(row, dict)
                and isinstance(row.get("id"), str)
                and isinstance(row.get("camera"), str)
                and row.get("end_time") is None
            ]
            # Repair only captures created by dev.180. Never delete footage/reviews
            # or end a native Frigate recording as an upgrade side effect.
            for row in rows:
                if row.get("label") == _LEGACY_LABEL:
                    await self._end(hass, source, row["id"])
            instance.legacy_repaired = True
            instance.events = [row for row in rows if row.get("label") == _NATIVE_LABEL]
            instance.expires = monotonic() + _STATUS_INTERVAL
        except HomeAssistantError:
            instance.refresh_failed = True
            instance.expires = monotonic() + _STATUS_INTERVAL
            raise

    @staticmethod
    def _state(
        source: _Source, instance: _Instance, created_id: str | None = None
    ) -> CameraRecordingState:
        active = any(row["camera"] == source.camera_name for row in instance.events)
        return CameraRecordingState(source.supported or active, active, created_id)

    async def async_get_recording_state(
        self, hass: HomeAssistant, entity_id: str
    ) -> CameraRecordingState:
        source = await _source(hass, entity_id)
        instance = self._instance(hass, source)
        async with instance.lock:
            await self._refresh(hass, source, instance)
            return self._state(source, instance)

    async def async_set_recording(
        self,
        hass: HomeAssistant,
        entity_id: str,
        recording: bool,
        recording_id: str | None = None,
    ) -> CameraRecordingState:
        source = await _source(hass, entity_id)
        instance = self._instance(hass, source)
        async with instance.lock:
            # One fresh shared query catches recordings started in Frigate or
            # another browser, without ten repeated read-after-write requests.
            await self._refresh(hass, source, instance, force=True)
            active = [
                row for row in instance.events if row["camera"] == source.camera_name
            ]
            created_id: str | None = None
            changed = False
            if recording and not active:
                if not source.supported:
                    raise HomeAssistantError("On-demand recording is not supported")
                result = await async_request_json(
                    hass,
                    source,
                    "POST",
                    f"api/events/{source.camera_name}/{_NATIVE_LABEL}/create",
                    json_body={"include_recording": True, "duration": None},
                )
                if (
                    not isinstance(result, dict)
                    or result.get("success") is not True
                    or not isinstance(result.get("event_id"), str)
                ):
                    raise HomeAssistantError("Unable to start on-demand recording")
                created_id = result["event_id"]
                changed = True
                instance.events.append(
                    {
                        "id": created_id,
                        "camera": source.camera_name,
                        "label": _NATIVE_LABEL,
                        "end_time": None,
                    }
                )
            elif not recording:
                for row in active:
                    if recording_id is None or row["id"] == recording_id:
                        await self._end(hass, source, row["id"])
                        instance.events.remove(row)
                        changed = True
            # Native create/end acknowledges queued writes. Keep that accepted
            # state until the next ordinary poll, matching Frigate's own UI.
            if changed:
                instance.write_expires = monotonic() + _STATUS_INTERVAL
            instance.expires = monotonic() + _STATUS_INTERVAL
            return self._state(source, instance, created_id)


camera_recording = FrigateCameraRecordingProvider()
