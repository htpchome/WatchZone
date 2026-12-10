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
    known_events: OrderedDict[str, dict[str, Any]] = field(default_factory=OrderedDict)
    stopped_events: dict[str, dict[str, Any]] = field(default_factory=dict)
    verification_cursor: int = 0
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

    def invalidate_status(self, hass: HomeAssistant, entity_id: str) -> None:
        """Let the next existing status read refresh after a native review push."""
        entry = er.async_get(hass).async_get(entity_id)
        if (
            entry is None
            or entry.platform != "frigate"
            or entry.config_entry_id is None
        ):
            return
        instance = self._instances.get((id(hass), entry.config_entry_id))
        if instance is not None:
            # Keep accepted queued writes protected by write_expires.
            instance.expires = 0.0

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
            native = [
                row
                for row in rows
                if row.get("label") == _NATIVE_LABEL
                and row["id"] not in instance.stopped_events
            ]
            present = {row["id"] for row in native}
            # An empty active query is not proof that an acknowledged native
            # create has ended. Frigate acknowledges queued event writes.
            missing_active = [
                key for key in instance.known_events if key not in present
            ]
            # Resolve the requested camera's active state before historical
            # stop housekeeping. Tombstones must not postpone an external Stop.
            candidates = (
                [
                    key
                    for key in missing_active
                    if instance.known_events[key]["camera"] == source.camera_name
                ]
                or missing_active
                or list(instance.stopped_events)
            )
            if candidates:
                index = instance.verification_cursor % len(candidates)
                missing = candidates[index]
                instance.verification_cursor = (index + 1) % len(candidates)
                # Verify at most one missing or acknowledged-stopped ID per
                # shared poll. Absence alone cannot undo accepted commands.
                completed = await async_request_json(
                    hass,
                    source,
                    "GET",
                    "api/events",
                    params={
                        "event_id": missing,
                        "include_thumbnails": "0",
                        "limit": "1",
                    },
                    bypass_cache=True,
                )
                if not isinstance(completed, list):
                    raise HomeAssistantError("Unable to read on-demand recording state")
                known = (
                    instance.known_events.get(missing)
                    or instance.stopped_events[missing]
                )
                if any(
                    isinstance(row, dict)
                    and row.get("id") == missing
                    and row.get("camera") == known["camera"]
                    and row.get("label") == _NATIVE_LABEL
                    and row.get("end_time") is not None
                    for row in completed
                ):
                    instance.known_events.pop(missing, None)
                    instance.stopped_events.pop(missing, None)
            for row in native:
                if (
                    row["id"] not in instance.known_events
                    and len(instance.known_events) + len(instance.stopped_events)
                    >= _EVENT_LIMIT
                ):
                    raise HomeAssistantError("Too many active on-demand recordings")
                instance.known_events[row["id"]] = row
            instance.events = list(instance.known_events.values())
            instance.expires = monotonic() + _STATUS_INTERVAL
        except HomeAssistantError:
            instance.refresh_failed = True
            instance.expires = monotonic() + _STATUS_INTERVAL
            raise

    @staticmethod
    def _state(
        source: _Source, instance: _Instance, created_id: str | None = None
    ) -> CameraRecordingState:
        active_ids = tuple(
            row["id"] for row in instance.events if row["camera"] == source.camera_name
        )
        active = bool(active_ids)
        return CameraRecordingState(
            source.supported or active, active, created_id, active_ids
        )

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
            known = instance.known_events.get(recording_id) if recording_id else None
            refreshed = False
            if (
                not recording
                and recording_id
                and known is None
                and recording_id not in instance.stopped_events
            ):
                await self._refresh(hass, source, instance, force=True)
                refreshed = True
                known = instance.known_events.get(recording_id)
            if known is not None and known["camera"] != source.camera_name:
                raise HomeAssistantError("Recording does not belong to this camera")
            if (
                not recording
                and recording_id
                and known is None
                and recording_id not in instance.stopped_events
            ):
                # A durable deadline can outlive this provider's in-memory discovery.
                # Verify ownership by exact ID; an empty/stale active list cannot
                # acknowledge completion and discard that deadline.
                rows = await async_request_json(
                    hass,
                    source,
                    "GET",
                    "api/events",
                    params={
                        "event_id": recording_id,
                        "include_thumbnails": "0",
                        "limit": "1",
                    },
                    bypass_cache=True,
                )
                verified = (
                    next(
                        (
                            row
                            for row in rows
                            if isinstance(row, dict)
                            and row.get("id") == recording_id
                            and row.get("camera") == source.camera_name
                            and row.get("label") == _NATIVE_LABEL
                        ),
                        None,
                    )
                    if isinstance(rows, list)
                    else None
                )
                if verified is None:
                    raise HomeAssistantError("Unable to verify scheduled recording")
                if verified.get("end_time") is None:
                    if (
                        len(instance.known_events) + len(instance.stopped_events)
                        >= _EVENT_LIMIT
                    ):
                        raise HomeAssistantError("Too many active on-demand recordings")
                    instance.known_events[recording_id] = verified
                    instance.events.append(verified)
                    known = verified
            # Retained camera IDs are already validated. Explicit camera Stop
            # must not depend on a successful discovery read to end those IDs.
            stop_known = not recording and (
                known is not None
                or (
                    recording_id is None
                    and any(
                        row["camera"] == source.camera_name
                        for row in instance.known_events.values()
                    )
                )
            )
            if not stop_known and not refreshed:
                await self._refresh(hass, source, instance, force=True)
            active = [
                row for row in instance.events if row["camera"] == source.camera_name
            ]
            created_id: str | None = None
            changed = False
            if recording and not active:
                if not source.supported:
                    raise HomeAssistantError("On-demand recording is not supported")
                if (
                    len(instance.known_events) + len(instance.stopped_events)
                    >= _EVENT_LIMIT
                ):
                    raise HomeAssistantError("Too many active on-demand recordings")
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
                row = {
                    "id": created_id,
                    "camera": source.camera_name,
                    "label": _NATIVE_LABEL,
                    "end_time": None,
                }
                instance.known_events[created_id] = row
                instance.events.append(row)
            elif not recording:
                for row in active:
                    if recording_id is None or row["id"] == recording_id:
                        await self._end(hass, source, row["id"])
                        instance.events.remove(row)
                        instance.known_events.pop(row["id"], None)
                        instance.stopped_events[row["id"]] = row
                        changed = True
            # Native create/end acknowledges queued writes. Keep that accepted
            # state until the next ordinary poll, matching Frigate's own UI.
            if changed:
                instance.refresh_failed = False
                instance.write_expires = monotonic() + _STATUS_INTERVAL
            instance.expires = monotonic() + _STATUS_INTERVAL
            return self._state(source, instance, created_id)


camera_recording = FrigateCameraRecordingProvider()
