"""Exercise real Home Assistant MQTT job dispatch through activity delivery."""

import json
from asyncio import Event, wait_for
from threading import get_ident
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import async_fire_mqtt_message

from custom_components.camera_optics.api.activity_updates import ws_activity_subscribe
from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.activity_updates import (
    ActivityUpdatesService,
)
from custom_components.camera_optics.features.camera_runtime import (
    CameraRuntimeService,
    CameraRuntimeSnapshot,
)
from custom_components.camera_optics.providers.camera import CameraRecordingState
from custom_components.camera_optics.providers.frigate.activity_updates import (
    FrigateActivityUpdatesProvider,
)
from custom_components.camera_optics.providers.frigate.source import (
    FrigateActivityIdentity,
)


@pytest.mark.parametrize(
    ("label", "runtime_failure"),
    [("on_demand", False), ("person", False), ("on_demand", True)],
)
@pytest.mark.parametrize("phase", ["new", "update", "end"])
async def test_mqtt_review_delivery_stays_on_home_assistant_loop(
    hass: HomeAssistant,
    hass_access_token: str,
    mqtt_mock: object,
    label: str,
    runtime_failure: bool,
    phase: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """HA must dispatch provider updates on-loop before runtime and WS fanout."""
    del mqtt_mock  # The fixture installs HA's real MQTT subscription/job dispatcher.
    entity = er.async_get(hass).async_get_or_create("camera", "frigate", "front")
    hass.states.async_set(entity.entity_id, "streaming")
    recording = SimpleNamespace(
        async_get_recording_state=AsyncMock(
            return_value=CameraRecordingState(True, True),
            side_effect=RuntimeError("Provider failed") if runtime_failure else None,
        ),
        async_set_recording=AsyncMock(),
    )
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate",
            entity_platforms=frozenset({"frigate"}),
            activity_updates=FrigateActivityUpdatesProvider(),
            camera_recording=recording,
        )
    )
    service = ActivityUpdatesService(hass, registry)
    connection = Mock()
    token = hass.auth.async_validate_access_token(hass_access_token)
    assert token is not None
    connection.refresh_token_id = token.id
    connection.subscriptions = {}
    connection.user.permissions.check_entity.return_value = True
    order: list[str] = []
    threads: list[int] = []
    receive = service._receive

    def record_receive(*args):
        threads.append(get_ident())
        receive(*args)

    camera_runtime = CameraRuntimeService(hass, registry)
    release_runtime = camera_runtime.async_subscribe(
        entity.entity_id,
        lambda snapshot: order.append("runtime"),
        CameraRuntimeSnapshot(True, entity.entity_id, None, None, False, False),
    )
    runtime = SimpleNamespace(
        activity_updates=service,
        camera_runtime=camera_runtime,
    )
    delivered = Event()

    def send_message(message):
        order.append("review")
        delivered.set()

    connection.send_message.side_effect = send_message
    try:
        with (
            patch(
                "custom_components.camera_optics.providers.frigate.activity_updates.async_resolve_activity_identity",
                AsyncMock(
                    return_value=FrigateActivityIdentity("front", "main", "frigate")
                ),
            ),
            patch(
                "custom_components.camera_optics.api.activity_updates.runtime_from_hass",
                return_value=runtime,
            ),
            patch.object(service, "_receive", side_effect=record_receive),
        ):
            await ws_activity_subscribe.__wrapped__(
                hass,
                connection,
                {"id": 1, "entity_id": entity.entity_id, "kind": "reviews"},
            )
            count = 2 if runtime_failure else 1
            for index in range(count):
                async_fire_mqtt_message(
                    hass,
                    "frigate/reviews",
                    json.dumps(
                        {
                            "type": phase,
                            "after": {
                                "id": f"review-{index + 1}",
                                "camera": "front",
                                "severity": "alert",
                                "start_time": 100,
                                "end_time": 110 if phase == "end" else None,
                                "data": {"objects": [label]},
                            },
                        }
                    ),
                )
                await wait_for(delivered.wait(), 2)
                delivered.clear()

        assert threads == [hass.loop_thread_id] * count
        assert connection.send_message.call_count == count
        notification = connection.send_message.call_args.args[0]["event"]
        assert notification["id"] == f"review-{count}"
        assert notification["phase"] == phase
        assert notification["classification"] == "alert"
        assert notification["review"]["end_time"] == (110 if phase == "end" else None)
        assert notification["review"]["labels"] == (label,)
        assert "authSig=" in notification["review"]["thumbnail_url"]
        if runtime_failure:
            assert order == ["review", "review"]
            assert recording.async_get_recording_state.await_count == 2
            assert (
                sum(
                    "Unable to refresh camera runtime state" in record.message
                    for record in caplog.records
                )
                == 1
            )
        else:
            assert order == (
                ["runtime", "review"] if label == "on_demand" else ["review"]
            )
    finally:
        connection.subscriptions[1]()
        await service.async_close()
        release_runtime()
        await camera_runtime.async_close()
        client = hass.data["mqtt"].client
        await client.async_disconnect()
        # The fake Paho client does not emit socket-close on disconnect.
        client._async_on_socket_close(Mock(), None, Mock(fileno=Mock(return_value=-1)))
