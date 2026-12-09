"""Frigate manual recording events; no stream changes or transcoding."""

from __future__ import annotations

import asyncio
from time import time

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ...const import DOMAIN, NAME
from ..camera import CameraRecordingState
from .http import async_request_json
from .source import FrigateSource, async_resolve_source

_LABEL = f"{DOMAIN}_recording"
_CONFIRM_ATTEMPTS = 10
_CONFIRM_DELAY = 0.25


def _supported(hass: HomeAssistant, source: FrigateSource) -> bool:
    """A manual event needs an enabled Frigate recording stream."""
    data = hass.data.get("frigate", {}).get(source.config_entry.entry_id, {})
    config = data.get("config", {}) if isinstance(data, dict) else {}
    return _recording_enabled(config, source.camera_name)


def _recording_enabled(config: object, camera_name: str) -> bool:
    cameras = config.get("cameras", {}) if isinstance(config, dict) else {}
    camera = cameras.get(camera_name, {}) if isinstance(cameras, dict) else {}
    record = camera.get("record", {}) if isinstance(camera, dict) else {}
    return (
        isinstance(camera, dict)
        and camera.get("enabled", True) is not False
        and isinstance(record, dict)
        and record.get("enabled") is True
    )


async def _active_events(hass: HomeAssistant, source: FrigateSource) -> list[str]:
    payload = await async_request_json(
        hass,
        source,
        "GET",
        "api/events",
        params={
            "camera": source.camera_name,
            "label": _LABEL,
            "in_progress": "1",
            "include_thumbnails": "0",
            "limit": "100",
        },
        bypass_cache=True,
    )
    if not isinstance(payload, list):
        raise HomeAssistantError("Unable to read on-demand recording state")
    return [
        row["id"]
        for row in payload
        if isinstance(row, dict)
        and row.get("camera") == source.camera_name
        and row.get("label") == _LABEL
        and row.get("end_time") is None
        and isinstance(row.get("id"), str)
        and row["id"]
    ]


async def async_get_recording_state(
    hass: HomeAssistant, entity_id: str
) -> CameraRecordingState:
    """Recover state from Frigate, including after HA reload or navigation."""
    source = await async_resolve_source(hass, entity_id)
    supported = _supported(hass, source)
    # Still expose Stop if recording configuration changed during a recording.
    active = await _active_events(hass, source)
    return CameraRecordingState(
        supported=supported or bool(active), recording=bool(active)
    )


async def async_set_recording(
    hass: HomeAssistant, entity_id: str, recording: bool
) -> CameraRecordingState:
    """Only operate on this application's manual events, never regular recording."""
    source = await async_resolve_source(hass, entity_id)
    active = await _active_events(hass, source)
    if recording and not active:
        # HA's discovery config may predate a recording switch change. Check
        # current provider configuration before claiming a new capture can start.
        config = await async_request_json(
            hass, source, "GET", "api/config", bypass_cache=True
        )
        if not _recording_enabled(config, source.camera_name):
            raise HomeAssistantError(
                "Enable recording for this camera in Frigate first"
            )
        result = await async_request_json(
            hass,
            source,
            "POST",
            f"api/events/{source.camera_name}/{_LABEL}/create",
            json_body={"duration": None, "include_recording": True, "sub_label": NAME},
        )
        if not isinstance(result, dict) or result.get("success") is not True:
            raise HomeAssistantError("Unable to start on-demand recording")
    elif not recording:
        for event_id in active:
            result = await async_request_json(
                hass,
                source,
                "PUT",
                f"api/events/{event_id}/end",
                json_body={"end_time": time()},
            )
            if not isinstance(result, dict) or result.get("success") is not True:
                raise HomeAssistantError("Unable to stop on-demand recording")
    else:
        return CameraRecordingState(supported=True, recording=True)
    # Frigate acknowledges queued metadata updates. Wait for database truth
    # before changing the toggle, avoiding duplicate events on a fast second tap.
    for attempt in range(_CONFIRM_ATTEMPTS):
        if attempt:
            await asyncio.sleep(_CONFIRM_DELAY)
        if bool(await _active_events(hass, source)) == recording:
            return CameraRecordingState(supported=True, recording=recording)
    raise HomeAssistantError(
        "Frigate has not confirmed the recording change; try again"
    )
