"""Native review pushes refresh recording truth without inventing active state."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.camera_optics.providers.frigate import (
    activity_updates as activity,
)
from custom_components.camera_optics.providers.frigate import (
    on_demand_recording as recording,
)
from custom_components.camera_optics.providers.frigate.source import (
    FrigateActivityIdentity,
)


def _source_and_entity(hass: HomeAssistant):
    entry = MockConfigEntry(domain="frigate")
    entry.add_to_hass(hass)
    entity = er.async_get(hass).async_get_or_create(
        "camera",
        "frigate",
        "front",
        config_entry=entry,
    )
    source = recording._Source("http://frigate", Mock(), entry.entry_id, "front", True)
    return source, entity.entity_id


async def test_camera_stop_ends_known_ids_without_a_discovery_request(
    hass: HomeAssistant,
) -> None:
    source, entity_id = _source_and_entity(hass)
    provider = recording.FrigateCameraRecordingProvider()
    clock = [100.0]
    requests = []

    async def request(_hass, _source, method, path, **_kwargs):
        requests.append((method, path))
        if method == "GET":
            assert clock[0] == 100.0, "Stop must not depend on discovery staying online"
            return []
        if method == "POST":
            return {"success": True, "event_id": "accepted"}
        return {"success": True}

    with (
        patch.object(recording, "_source", AsyncMock(return_value=source)),
        patch.object(recording, "monotonic", side_effect=lambda: clock[0]),
        patch.object(recording, "async_request_json", side_effect=request),
    ):
        await provider.async_set_recording(hass, entity_id, True)
        clock[0] = 106.0
        assert not (
            await provider.async_set_recording(hass, entity_id, False)
        ).recording
    assert requests == [
        ("GET", "api/events"),
        ("POST", "api/events/front/on_demand/create"),
        ("PUT", "api/events/accepted/end"),
    ]


async def test_invalidation_refreshes_shared_status_but_protects_accepted_writes(
    hass: HomeAssistant,
) -> None:
    source, entity_id = _source_and_entity(hass)
    provider = recording.FrigateCameraRecordingProvider()
    request = AsyncMock(
        side_effect=[[], [], [], {"success": True, "event_id": "accepted"}]
    )
    with (
        patch.object(recording, "_source", AsyncMock(return_value=source)),
        patch.object(recording, "async_request_json", request),
    ):
        await provider.async_get_recording_state(hass, entity_id)
        await provider.async_get_recording_state(hass, entity_id)
        assert request.await_count == 1
        provider.invalidate_status(hass, entity_id)
        await provider.async_get_recording_state(hass, entity_id)
        assert request.await_count == 2
        await provider.async_set_recording(hass, entity_id, True)
        assert request.await_count == 4
        provider.invalidate_status(hass, entity_id)
        assert (await provider.async_get_recording_state(hass, entity_id)).recording
        assert request.await_count == 4


@pytest.mark.parametrize("label", ["on_demand", "person"])
async def test_review_invalidates_native_status_before_callback_only_for_recording(
    hass: HomeAssistant,
    label: str,
) -> None:
    source = FrigateActivityIdentity("front", "frigate-entry", "frigate")
    subscribe = AsyncMock(return_value=lambda: None)
    order = []
    hints = []
    with (
        patch.object(
            activity, "async_resolve_activity_identity", AsyncMock(return_value=source)
        ),
        patch.object(activity.mqtt, "async_subscribe", subscribe),
        patch.object(
            activity.camera_recording,
            "invalidate_status",
            side_effect=lambda *_args: order.append("invalidate"),
        ),
    ):
        await (
            activity.FrigateActivityUpdatesProvider().async_subscribe_activity_updates(
                hass,
                "camera.front",
                "reviews",
                lambda notification: (
                    hints.append(notification.runtime_changed),
                    order.append("callback"),
                ),
            )
        )
        receive = subscribe.await_args.args[2]
        receive(
            SimpleNamespace(
                payload={
                    "type": "new",
                    "after": {
                        "id": "review",
                        "camera": "front",
                        "severity": "alert",
                        "start_time": 100,
                        "data": {"objects": [label]},
                    },
                }
            )
        )
    assert hints == [label == "on_demand"]
    assert order == (
        ["invalidate", "callback"] if label == "on_demand" else ["callback"]
    )
