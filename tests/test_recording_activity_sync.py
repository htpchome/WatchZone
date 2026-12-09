"""Recording state reaches runtime subscribers before the related Review."""

from asyncio import Event, wait_for
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from custom_components.camera_optics.api.activity_updates import ws_activity_subscribe
from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.camera_runtime import (
    CameraRuntimeService,
    CameraRuntimeSnapshot,
)
from custom_components.camera_optics.providers.activity_updates import (
    ActivityUpdateNotification,
)
from custom_components.camera_optics.providers.camera import CameraRecordingState


async def test_authoritative_recording_state_is_sent_before_highlight(
    hass: HomeAssistant,
) -> None:
    entity = er.async_get(hass).async_get_or_create("camera", "example", "front")
    provider = SimpleNamespace(
        async_get_recording_state=AsyncMock(
            return_value=CameraRecordingState(True, True)
        ),
        async_set_recording=AsyncMock(),
    )
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="example",
            entity_platforms=frozenset({"example"}),
            camera_recording=provider,
        )
    )
    service = CameraRuntimeService(hass, registry)
    order = []
    release_runtime = service.async_subscribe(
        entity.entity_id,
        lambda snapshot: order.append(("runtime", snapshot.recording)),
        CameraRuntimeSnapshot(True, entity.entity_id, None, None, False, False),
    )
    activity = Mock(async_subscribe=AsyncMock(return_value=Mock()))
    connection = Mock()
    connection.subscriptions = {}
    connection.user.permissions.check_entity.return_value = True
    delivered = Event()

    def send_message(message):
        order.append(("activity", message["event"]["id"]))
        delivered.set()

    connection.send_message.side_effect = send_message
    try:
        with patch(
            "custom_components.camera_optics.api.activity_updates.runtime_from_hass",
            return_value=SimpleNamespace(
                camera_runtime=service, activity_updates=activity
            ),
        ):
            await ws_activity_subscribe.__wrapped__(
                hass,
                connection,
                {"id": 1, "entity_id": entity.entity_id, "kind": "reviews"},
            )
        receive = activity.async_subscribe.call_args.args[2]
        receive(
            ActivityUpdateNotification(
                "front", "reviews", "alert", "review-1", "new", runtime_changed=True
            )
        )
        await wait_for(delivered.wait(), 2)
        assert order == [("runtime", True), ("activity", "review-1")]
        provider.async_get_recording_state.assert_awaited_once()
    finally:
        connection.subscriptions[1]()
        release_runtime()
        await service.async_close()


async def test_pending_reviews_coalesce_and_release_cancels_forwarding(
    hass: HomeAssistant,
) -> None:
    entered, unblock = Event(), Event()

    async def refresh(_entity):
        entered.set()
        await unblock.wait()

    runtime = SimpleNamespace(async_refresh=AsyncMock(side_effect=refresh))
    activity = Mock(async_subscribe=AsyncMock(return_value=Mock()))
    connection = Mock()
    connection.subscriptions = {}
    connection.user.permissions.check_entity.return_value = True
    with patch(
        "custom_components.camera_optics.api.activity_updates.runtime_from_hass",
        return_value=SimpleNamespace(camera_runtime=runtime, activity_updates=activity),
    ):
        await ws_activity_subscribe.__wrapped__(
            hass, connection, {"id": 1, "entity_id": "camera.front", "kind": "reviews"}
        )
    receive = activity.async_subscribe.call_args.args[2]
    for phase in ("new", "update", "update"):
        receive(
            ActivityUpdateNotification(
                "front", "reviews", "alert", "review-1", phase, runtime_changed=True
            )
        )
    await entered.wait()
    connection.subscriptions[1]()
    unblock.set()
    await hass.async_block_till_done()
    runtime.async_refresh.assert_awaited_once()
    connection.send_message.assert_not_called()
    activity.async_subscribe.return_value.assert_called_once()


async def test_ordinary_review_does_not_wait_for_recording_refresh(
    hass: HomeAssistant,
) -> None:
    runtime = SimpleNamespace(async_refresh=AsyncMock())
    activity = Mock(async_subscribe=AsyncMock(return_value=Mock()))
    connection = Mock()
    connection.subscriptions = {}
    connection.user.permissions.check_entity.return_value = True
    with patch(
        "custom_components.camera_optics.api.activity_updates.runtime_from_hass",
        return_value=SimpleNamespace(camera_runtime=runtime, activity_updates=activity),
    ):
        await ws_activity_subscribe.__wrapped__(
            hass, connection, {"id": 1, "entity_id": "camera.front", "kind": "reviews"}
        )
    receive = activity.async_subscribe.call_args.args[2]
    receive(ActivityUpdateNotification("front", "reviews", "alert", "review", "new"))
    connection.send_message.assert_called_once()
    runtime.async_refresh.assert_not_called()
    connection.subscriptions[1]()
