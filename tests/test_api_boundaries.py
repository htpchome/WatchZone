"""Integration tests for CameraOptics's registered Home Assistant boundaries."""

from __future__ import annotations

import logging
from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.components.camera import Image
from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.common import (
    CLIENT_ID,
    MockConfigEntry,
    MockUser,
)
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)
from pytest_homeassistant_custom_component.typing import (
    ClientSessionGenerator,
    WebSocketGenerator,
)

from custom_components.camera_optics import async_setup
from custom_components.camera_optics.api.recorded_media import (
    sign_activity_media_images,
)
from custom_components.camera_optics.extensions import (
    ProviderRegistry,
    get_provider_registry,
)
from custom_components.camera_optics.features.activity_updates import (
    ActivityUpdatesService,
)
from custom_components.camera_optics.features.camera_runtime import (
    CameraRuntimeSnapshot,
)
from custom_components.camera_optics.features.exports import ExportItem
from custom_components.camera_optics.features.reviews import ReviewsService
from custom_components.camera_optics.providers.home_assistant import activity_sensors
from custom_components.camera_optics.providers.media import RecordedMediaResource
from custom_components.camera_optics.providers.recordings import RecordingTimelineWindow


@pytest.mark.parametrize("provider", ["home_assistant", "frigate_go2rtc"])
async def test_live_webrtc_requires_receive_only_media(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    provider: str,
) -> None:
    await _async_setup_api(hass, tmp_path)
    client = await hass_ws_client()
    send_offer = AsyncMock(
        side_effect=lambda connection, msg, *_args, **_kwargs: connection.send_result(
            msg["id"]
        )
    )
    base = {
        "type": "camera_optics/live/webrtc/offer",
        "entity_id": "camera.front",
        "provider": provider,
    }
    video = "m=video 9 UDP/TLS/RTP/SAVPF 96\r\na=recvonly\r\n"
    audio = "m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n"
    with (
        patch("custom_components.camera_optics.api.live.async_open_offer", send_offer),
        patch("custom_components.camera_optics.api.live.runtime_from_hass"),
    ):
        for direction in ("", "a=sendonly\r\n", "a=recvonly\r\na=sendrecv\r\n"):
            await client.send_json_auto_id(
                {**base, "offer": f"v=0\r\n{video}{audio}{direction}"}
            )
            result = await client.receive_json()
            assert result["error"]["code"] == "webrtc_offer_failed"
        send_offer.assert_not_awaited()
        await client.send_json_auto_id(
            {
                **base,
                "offer": (
                    f"v=0\r\n{video}{audio}a=recvonly\r\n"
                    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n"
                    "a=sendrecv\r\n"
                ),
            }
        )
        assert (await client.receive_json())["success"]
        send_offer.assert_awaited_once()


async def test_camera_scoped_user_cannot_access_instance_cases(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, tmp_path: Path
) -> None:
    await _async_setup_api(hass, tmp_path)
    user = MockUser().add_to_hass(hass)
    user.mock_policy({"entities": {"entity_ids": {"camera.front": True}}})
    refresh_token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    token = hass.auth.async_create_access_token(refresh_token)
    client = await hass_ws_client(access_token=token)

    with (
        patch("custom_components.camera_optics.api.cases.runtime_from_hass") as cases,
        patch(
            "custom_components.camera_optics.api.exports.runtime_from_hass"
        ) as exports,
    ):
        await client.send_json_auto_id(
            {"type": "camera_optics/cases/list", "entity_ids": ["camera.front"]}
        )
        assert (await client.receive_json())["result"] == {"scopes": [], "items": []}
        for case_id in ("case-1", None):
            await client.send_json_auto_id(
                {
                    "type": "camera_optics/exports/assign_case",
                    "entity_id": "camera.front",
                    "export_id": "export-1",
                    "case_id": case_id,
                }
            )
            assert (await client.receive_json())["error"]["code"] == "exports_forbidden"
        cases.assert_not_called()
        exports.assert_not_called()


async def test_live_sensor_subscription_replays_and_classifies_camera_activity(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Sensor activity uses the real WS schema and preserves each active signal."""
    await _async_setup_api(hass, tmp_path)
    service = ActivityUpdatesService(hass, get_provider_registry(hass))
    monkeypatch.setattr(
        "custom_components.camera_optics.api.activity_updates.runtime_from_hass",
        lambda _: SimpleNamespace(activity_updates=service),
    )
    config = MockConfigEntry(domain="reolink")
    config.add_to_hass(hass)
    devices = dr.async_get(hass)
    device = devices.async_get_or_create(
        config_entry_id=config.entry_id, identifiers={("reolink", "front")}
    )
    registry = er.async_get(hass)
    camera = registry.async_get_or_create(
        "camera", "reolink", "fluent", config_entry=config, device_id=device.id
    )
    hass.states.async_set(camera.entity_id, "idle")
    sensors = {}
    for key in ("person", "cry", "visitor", "doorbell", "motion", "sleep"):
        sensor = registry.async_get_or_create(
            "binary_sensor",
            "reolink",
            key,
            config_entry=config,
            device_id=device.id,
            translation_key=key,
            suggested_object_id=f"renamed_{key}",
        )
        sensors[key] = sensor.entity_id
        hass.states.async_set(sensor.entity_id, "on")

    client = await hass_ws_client()
    await client.send_json_auto_id(
        {
            "type": "camera_optics/activity/subscribe",
            "entity_id": camera.entity_id,
            "kind": "reviews",
            "sensors": True,
        }
    )
    assert (await client.receive_json())["success"]
    active = {}
    for _ in range(5):
        event = (await client.receive_json())["event"]
        assert event["phase"] == "new"
        assert event["sensor"] is True
        assert "review" not in event
        active[event["id"].split(":")[0]] = (event["id"], event["classification"])
    assert {sensor: severity for sensor, (_, severity) in active.items()} == {
        sensors["person"]: "alert",
        sensors["cry"]: "alert",
        sensors["visitor"]: "alert",
        sensors["doorbell"]: "alert",
        sensors["motion"]: "detection",
    }
    snapshot = (await client.receive_json())["event"]
    assert set(snapshot["sensorActiveIds"]) == {key for key, _ in active.values()}

    hass.states.async_set(sensors["cry"], "unavailable")
    ended = (await client.receive_json())["event"]
    assert ended["phase"] == "end"
    assert ended["id"] == active[sensors["cry"]][0]
    hass.states.async_set(sensors["cry"], "on")
    assert (await client.receive_json())["event"]["id"] != ended["id"]

    await client.send_json_auto_id(
        {
            "type": "camera_optics/activity/subscribe",
            "entity_id": camera.entity_id,
            "kind": "reviews",
            "sensors": {
                "alerts": [sensors["visitor"]],
                "alert_hold_seconds": 5,
            },
        }
    )
    assert (await client.receive_json())["success"]
    manual = (await client.receive_json())["event"]
    assert manual["classification"] == "alert"
    assert manual["id"].startswith(f"{sensors['visitor']}:")
    assert (await client.receive_json())["event"]["sensorActiveIds"] == [manual["id"]]
    with patch.object(hass.loop, "call_later", wraps=hass.loop.call_later) as schedule:
        hass.states.async_set(sensors["visitor"], "off")
        await hass.async_block_till_done()
        holds = [
            call.args
            for call in schedule.call_args_list
            if call.args[2:] == (sensors["visitor"],)
        ]
        assert sorted(delay for delay, _, _ in holds) == [5, 10]
        _, finish, sensor_id = next(hold for hold in holds if hold[0] == 5)
        finish(sensor_id)
        assert (await client.receive_json())["event"]["id"] == manual["id"]
    await client.close()

    hass.states.async_set(sensors["visitor"], "on")
    received = []
    unsubscribe = activity_sensors.async_subscribe_sensors(
        hass,
        camera.entity_id,
        {sensors["visitor"]: "alert", sensors["person"]: "detection"},
        lambda entity_id: entity_id == sensors["visitor"],
        received.append,
    )
    await hass.async_block_till_done()
    assert [event.classification for event in received] == ["alert", None]
    unsubscribe()


@pytest.mark.parametrize("manual_hold", [False, True])
async def test_sensor_activity_survives_brief_clear_without_losing_severity(
    hass: HomeAssistant, manual_hold: bool
) -> None:
    """Keep each signal alive through a short gap and end it independently."""
    person = "binary_sensor.person"
    motion = "binary_sensor.motion"
    received = []
    unsubscribe = activity_sensors.async_subscribe_sensors(
        hass,
        "camera.front",
        {person: "alert", motion: "detection"},
        lambda _: True,
        received.append,
        hold_seconds={"alert": 20, "detection": 30} if manual_hold else None,
    )
    try:
        await hass.async_block_till_done()
        hass.states.async_set(person, "on")
        hass.states.async_set(motion, "on")
        await hass.async_block_till_done()
        assert [event.classification for event in received] == [
            None,
            "alert",
            "detection",
        ]
        alert_id = received[1].id

        with patch.object(
            hass.loop, "call_later", wraps=hass.loop.call_later
        ) as schedule:
            hass.states.async_set(person, "off")
            await hass.async_block_till_done()
            assert len(received) == 3

            hass.states.async_set(person, "on")
            await hass.async_block_till_done()
            assert len(received) == 3

            hass.states.async_set(person, "off")
            hass.states.async_set(motion, "off")
            await hass.async_block_till_done()
            assert len(received) == 3
            held = [
                call.args
                for call in schedule.call_args_list
                if call.args[0] in (10, 20, 30) and call.args[2:]
            ]
            assert [entity_id for _, _, entity_id in held] == [person, person, motion]
            assert [delay for delay, _, _ in held] == (
                [20, 20, 30] if manual_hold else [10, 10, 10]
            )

        for _, finish, entity_id in held[1:]:
            finish(entity_id)
        assert [(event.phase, event.id) for event in received[3:]] == [
            ("end", alert_id),
            ("end", received[2].id),
        ]
    finally:
        unsubscribe()


async def test_stuck_sensor_expires_and_is_ignored_on_reconnect(
    hass: HomeAssistant,
) -> None:
    """An unchanged active state cannot restart takeover after its limit."""
    entity_id = "binary_sensor.parked_vehicle"
    received = []
    hass.states.async_set(entity_id, "on")
    with patch.object(hass.loop, "call_later", wraps=hass.loop.call_later) as schedule:
        unsubscribe = activity_sensors.async_subscribe_sensors(
            hass,
            "camera.front",
            {entity_id: "detection"},
            lambda _: True,
            received.append,
        )
        await hass.async_block_till_done()
    try:
        ((delay, expire, sensor_id),) = [
            call.args
            for call in schedule.call_args_list
            if call.args[2:] == (entity_id,)
        ]
        assert 59 < delay <= 60
        expire(sensor_id)
        hass.states.async_set(entity_id, "on", {"confidence": 90})
        await hass.async_block_till_done()
        assert [event.phase for event in received] == ["new", None, "end"]
    finally:
        unsubscribe()

    state = hass.states.get(entity_id)
    assert state is not None
    received.clear()
    with patch.object(
        activity_sensors,
        "utcnow",
        return_value=state.last_changed + timedelta(seconds=61),
    ):
        unsubscribe = activity_sensors.async_subscribe_sensors(
            hass,
            "camera.front",
            {entity_id: "detection"},
            lambda _: True,
            received.append,
        )
        await hass.async_block_till_done()
    try:
        assert [event.sensor_active_ids for event in received] == [()]
        hass.states.async_set(entity_id, "off")
        hass.states.async_set(entity_id, "on")
        await hass.async_block_till_done()
        assert received[-1].phase == "new"
    finally:
        unsubscribe()


async def _async_setup_api(hass: HomeAssistant, tmp_path: Path) -> None:
    """Register the integration through its real Home Assistant setup boundary."""
    assert await async_setup_component(hass, "http", {})
    card_path = tmp_path / "camera-optics.js"
    card_path.write_text("", encoding="utf-8")
    administration_path = tmp_path / "administration.js"
    administration_path.write_text("", encoding="utf-8")
    with (
        patch("custom_components.camera_optics._CARD_PATH", card_path),
        patch(
            "custom_components.camera_optics._ADMINISTRATION_PATH", administration_path
        ),
        patch("custom_components.camera_optics._ASSET_DIRECTORY", tmp_path / "assets"),
    ):
        assert await async_setup(hass, {})


async def test_activity_subscription_reports_missing_and_unsupported_without_warnings(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A missing camera waits, and an existing unsupported camera is explicit."""
    await _async_setup_api(hass, tmp_path)
    providers = ProviderRegistry()
    service = ActivityUpdatesService(hass, providers)
    runtime = SimpleNamespace(
        activity_updates=service, reviews=ReviewsService(hass, providers)
    )
    message = {
        "type": "camera_optics/activity/subscribe",
        "entity_id": "camera.doorbell",
        "kind": "reviews",
    }
    with (
        patch(
            "custom_components.camera_optics.api.activity_updates.runtime_from_hass",
            return_value=runtime,
        ),
        patch(
            "custom_components.camera_optics.api.reviews.runtime_from_hass",
            return_value=runtime,
        ),
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(message)
        assert (await client.receive_json())["success"] is True
        await client.send_json_auto_id(
            {"type": "camera_optics/reviews/list", "entity_id": "camera.doorbell"}
        )
        assert (await client.receive_json())["result"] == {"items": []}

        hass.states.async_set("camera.entryway", "idle")
        await client.send_json_auto_id({**message, "entity_id": "camera.entryway"})
        response = await client.receive_json()
        assert response["success"] is False
        assert response["error"]["code"] == "activity_unsupported"

        await client.close()
    await service.async_close()
    assert "Subscribe to activity updates" not in caplog.text
    assert "List reviews" not in caplog.text


async def test_activity_provider_failure_logs_camera_and_operation(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Real failures keep the camera and operation in the sanitized warning."""
    await _async_setup_api(hass, tmp_path)
    failure = AsyncMock(side_effect=HomeAssistantError("Connection failed"))
    runtime = SimpleNamespace(
        activity_updates=SimpleNamespace(async_subscribe=failure),
        reviews=SimpleNamespace(async_list=failure),
    )
    with (
        patch(
            "custom_components.camera_optics.api.activity_updates.runtime_from_hass",
            return_value=runtime,
        ),
        patch(
            "custom_components.camera_optics.api.reviews.runtime_from_hass",
            return_value=runtime,
        ),
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(
            {
                "type": "camera_optics/activity/subscribe",
                "entity_id": "camera.doorbell",
                "kind": "reviews",
            }
        )
        assert (await client.receive_json())["success"] is False
        await client.send_json_auto_id(
            {"type": "camera_optics/reviews/list", "entity_id": "camera.doorbell"}
        )
        assert (await client.receive_json())["success"] is False

    assert "Subscribe to activity updates [reviews] (camera.doorbell)" in caplog.text
    assert "List reviews (camera.doorbell)" in caplog.text


async def test_recording_timeline_validates_bounded_queries(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
) -> None:
    """The registered command rejects unbounded and nonfinite timeline work."""
    await _async_setup_api(hass, tmp_path)
    query = AsyncMock(
        return_value=RecordingTimelineWindow("ready", "unavailable", (), ())
    )
    runtime = SimpleNamespace(recordings=SimpleNamespace(async_timeline=query))
    message = {
        "type": "camera_optics/recordings/timeline",
        "entity_id": "camera.front",
        "start_time": 1000,
        "end_time": 5000,
        "preview_time": 4700,
        "scale_seconds": 10,
    }
    with patch(
        "custom_components.camera_optics.api.recordings.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(message)
        response = await client.receive_json()
        assert response["success"] is True
        assert response["result"] == {
            "motion_status": "ready",
            "preview_status": "unavailable",
            "motion": [],
            "previews": [],
        }
        for invalid in (
            {"end_time": 1000 + 27 * 3600},
            {"end_time": 900},
            {"preview_time": 6000},
            {"start_time": -1},
            {"scale_seconds": 0},
            {"end_time": 1000 + 25 * 3600, "scale_seconds": 5},
        ):
            await client.send_json_auto_id({**message, **invalid})
            error = await client.receive_json()
            assert error["success"] is False
    query.assert_awaited_once()


async def test_recording_preview_route_authenticates_and_preserves_ranges(
    hass: HomeAssistant,
    hass_access_token: str,
    hass_client_no_auth: ClientSessionGenerator,
    aioclient_mock: AiohttpClientMocker,
    tmp_path: Path,
) -> None:
    """The new asset endpoint uses HA auth and streams ranges without encoding."""
    await _async_setup_api(hass, tmp_path)
    path = "/api/camera_optics/recordings/preview/camera.front/asset-id"
    client = await hass_client_no_auth()
    assert (await client.get(path)).status == 401
    resource = RecordedMediaResource(
        url="https://provider.test/existing-preview.mp4",
        headers={"Authorization": "Bearer private"},
        content_type="video/mp4",
        filename="existing-preview.mp4",
        verify_ssl=True,
    )
    resolve = AsyncMock(return_value=resource)
    runtime = SimpleNamespace(recordings=SimpleNamespace(async_preview=resolve))
    aioclient_mock.get(
        resource.url,
        content=b"video!",
        status=206,
        headers={"Content-Range": "bytes 0-5/6", "Content-Length": "6"},
    )
    token = hass.auth.async_validate_access_token(hass_access_token)
    assert token is not None
    signed = async_sign_path(
        hass, path, timedelta(minutes=5), refresh_token_id=token.id
    )
    with patch(
        "custom_components.camera_optics.api.recordings.runtime_from_hass",
        return_value=runtime,
    ):
        response = await client.get(signed, headers={"Range": "bytes=0-5"})
        assert response.status == 206
        assert await response.read() == b"video!"
        assert response.headers["Content-Range"] == "bytes 0-5/6"
    resolve.assert_awaited_once_with("camera.front", "asset-id")
    assert aioclient_mock.mock_calls[0][3]["Range"] == "bytes=0-5"


async def test_recording_timeline_and_signed_previews_enforce_camera_permission(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_client_no_auth: ClientSessionGenerator,
    tmp_path: Path,
) -> None:
    """Knowing or signing a preview path does not grant camera access."""
    await _async_setup_api(hass, tmp_path)
    user = MockUser().add_to_hass(hass)
    user.mock_policy({})
    token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    access_token = hass.auth.async_create_access_token(token)
    resolve = AsyncMock()
    runtime = SimpleNamespace(
        recordings=SimpleNamespace(async_preview=resolve, async_timeline=resolve)
    )
    with patch(
        "custom_components.camera_optics.api.recordings.runtime_from_hass",
        return_value=runtime,
    ):
        ws = await hass_ws_client(access_token=access_token)
        await ws.send_json_auto_id(
            {
                "type": "camera_optics/recordings/timeline",
                "entity_id": "camera.front",
                "start_time": 1000,
                "end_time": 5000,
                "scale_seconds": 10,
            }
        )
        error = await ws.receive_json()
        assert error["success"] is False
        assert error["error"]["code"] == "recordings_forbidden"
        client = await hass_client_no_auth()
        path = "/api/camera_optics/recordings/preview/camera.front/asset"
        signed = async_sign_path(
            hass, path, timedelta(minutes=5), refresh_token_id=token.id
        )
        assert (await client.get(signed)).status == 403
    resolve.assert_not_awaited()


def _snapshot(*, suspended: bool = False) -> CameraRuntimeSnapshot:
    return CameraRuntimeSnapshot(
        available=True,
        entity_id="camera.front",
        provider="frigate",
        resume_at=None,
        supported=True,
        suspended=suspended,
    )


async def test_registered_read_command_uses_ha_schema_and_dispatch(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
) -> None:
    """A registered read command validates input and reaches its feature service."""
    await _async_setup_api(hass, tmp_path)
    async_get = AsyncMock(return_value=None)
    runtime = SimpleNamespace(events=SimpleNamespace(async_get=async_get))

    with patch(
        "custom_components.camera_optics.api.events.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(
            {
                "type": "camera_optics/events/get",
                "entity_id": "camera.front",
                "event_id": "event-1",
            }
        )
        response = await client.receive_json()

        assert response["success"] is True
        assert response["result"] == {"item": None}
        async_get.assert_awaited_once_with("camera.front", "event-1")

        await client.send_json_auto_id(
            {
                "type": "camera_optics/events/get",
                "entity_id": "not-an-entity",
                "event_id": "event-1",
            }
        )
        invalid = await client.receive_json()

    assert invalid["success"] is False
    assert invalid["error"]["code"] == "invalid_format"
    async_get.assert_awaited_once()


async def test_registered_control_command_carries_the_ha_user_context(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
) -> None:
    """An admin control command reaches the service with authenticated context."""
    await _async_setup_api(hass, tmp_path)
    async_set_suspended = AsyncMock(return_value=_snapshot(suspended=True))
    runtime = SimpleNamespace(
        camera_runtime=SimpleNamespace(async_set_suspended=async_set_suspended)
    )

    with patch(
        "custom_components.camera_optics.api.camera.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(
            {
                "type": "camera_optics/camera/runtime/set",
                "entity_id": "camera.front",
                "suspended": True,
                "resume_after_seconds": 120,
            }
        )
        response = await client.receive_json()

    assert response["success"] is True
    assert response["result"]["suspended"] is True
    entity_id, suspended, resume_after, context = async_set_suspended.await_args.args
    assert entity_id == "camera.front"
    assert suspended is True
    assert resume_after == timedelta(seconds=120)
    assert context.user_id is not None


async def test_export_list_signs_the_provider_thumbnail_proxy(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
) -> None:
    """A case-assigned export exposes its signed thumbnail proxy."""
    await _async_setup_api(hass, tmp_path)
    item = ExportItem(
        id="export-1",
        entity_id="camera.front",
        camera="front",
        provider_name="Frigate",
        name="Evidence",
        created_time=100,
        in_progress=False,
        case_id="case-1",
        case_scope_id="frigate:entry-1",
        thumbnail_path=(
            "/api/camera_optics/exports/media/camera.front/export-1/thumbnail"
        ),
        video_path="/api/camera_optics/exports/media/camera.front/export-1/video",
        download_path=(
            "/api/camera_optics/exports/media/camera.front/export-1/video?download=true"
        ),
        revision="one",
    )
    async_list = AsyncMock(return_value=(item,))
    runtime = SimpleNamespace(exports=SimpleNamespace(async_list=async_list))

    with patch(
        "custom_components.camera_optics.api.exports.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(
            {
                "type": "camera_optics/exports/list",
                "entity_ids": ["camera.front"],
            }
        )
        response = await client.receive_json()

    assert response["success"] is True
    assert response["result"]["items"][0]["thumbnail_path"].startswith(
        "/api/camera_optics/exports/media/camera.front/export-1/thumbnail?authSig="
    )
    async_list.assert_awaited_once_with(["camera.front"])


async def test_registered_subscription_releases_through_ha_unsubscribe(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
) -> None:
    """Home Assistant owns subscription removal and invokes feature cleanup."""
    await _async_setup_api(hass, tmp_path)
    unsubscribe = Mock()
    async_subscribe = Mock(return_value=unsubscribe)
    service = SimpleNamespace(
        async_snapshot=AsyncMock(return_value=_snapshot()),
        async_subscribe=async_subscribe,
    )
    runtime = SimpleNamespace(camera_runtime=service)

    with patch(
        "custom_components.camera_optics.api.camera.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(
            {
                "type": "camera_optics/camera/runtime/subscribe",
                "entity_id": "camera.front",
            }
        )
        subscribed = await client.receive_json()
        initial = await client.receive_json()

        assert subscribed["success"] is True
        assert initial["type"] == "event"
        assert initial["event"]["entity_id"] == "camera.front"

        listener = async_subscribe.call_args.args[1]
        listener(_snapshot(suspended=True))
        update = await client.receive_json()
        assert update["event"]["suspended"] is True

        await client.send_json_auto_id(
            {"type": "unsubscribe_events", "subscription": subscribed["id"]}
        )
        removed = await client.receive_json()

    assert removed["success"] is True
    unsubscribe.assert_called_once_with()


async def test_registered_command_enforces_ha_entity_permissions(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
) -> None:
    """An authenticated user without entity access cannot reach a read service."""
    await _async_setup_api(hass, tmp_path)
    user = MockUser().add_to_hass(hass)
    user.mock_policy({})
    refresh_token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    access_token = hass.auth.async_create_access_token(refresh_token)
    async_get = AsyncMock(return_value=None)
    runtime = SimpleNamespace(events=SimpleNamespace(async_get=async_get))

    with patch(
        "custom_components.camera_optics.api.events.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client(access_token=access_token)
        await client.send_json_auto_id(
            {
                "type": "camera_optics/events/get",
                "entity_id": "camera.front",
                "event_id": "event-1",
            }
        )
        response = await client.receive_json()

    assert response["success"] is False
    assert response["error"]["code"] == "events_forbidden"
    assert response["error"]["message"] == "Camera access is not permitted"
    async_get.assert_not_awaited()


async def test_snapshot_route_checks_each_viewers_permissions(
    hass: HomeAssistant,
    hass_client: ClientSessionGenerator,
    hass_client_no_auth: ClientSessionGenerator,
    tmp_path: Path,
) -> None:
    await _async_setup_api(hass, tmp_path)
    client = await hass_client()
    anonymous = await hass_client_no_auth()
    denied_user = MockUser().add_to_hass(hass)
    denied_user.mock_policy({})
    token = await hass.auth.async_create_refresh_token(denied_user, CLIENT_ID)
    headers = {"Authorization": f"Bearer {hass.auth.async_create_access_token(token)}"}
    capture = AsyncMock(return_value=Image("image/jpeg", b"frame"))
    runtime = SimpleNamespace(camera_snapshots=SimpleNamespace(async_get=capture))
    path = "/api/camera_optics/camera/snapshot/camera.front"

    with patch(
        "custom_components.camera_optics.api.camera.runtime_from_hass",
        return_value=runtime,
    ):
        assert (await anonymous.get(path)).status == 401
        assert (await anonymous.get(path, headers=headers)).status == 403
        capture.assert_not_awaited()
        response = await client.get(path)
        assert response.status == 200
        assert response.headers["Cache-Control"] == "private, no-store"
        assert await response.read() == b"frame"
        assert (await anonymous.get(path, headers=headers)).status == 403
        capture.assert_awaited_once_with("camera.front")


async def test_provider_error_details_do_not_cross_the_websocket_boundary(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Provider failures are safely logged without exposing details to clients."""
    await _async_setup_api(hass, tmp_path)
    sensitive_detail = "https://provider.test/api?access_token=provider-secret"
    async_get = AsyncMock(side_effect=HomeAssistantError(sensitive_detail))
    runtime = SimpleNamespace(events=SimpleNamespace(async_get=async_get))

    with (
        patch(
            "custom_components.camera_optics.api.events.runtime_from_hass",
            return_value=runtime,
        ),
        caplog.at_level(logging.WARNING),
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(
            {
                "type": "camera_optics/events/get",
                "entity_id": "camera.front",
                "event_id": "event-1",
            }
        )
        response = await client.receive_json()

    assert response["success"] is False
    assert response["error"] == {
        "code": "event_get_failed",
        "message": "Unable to load event",
    }
    assert sensitive_detail not in str(response)
    assert sensitive_detail not in caplog.text
    assert "[REDACTED_URL]" in caplog.text


async def test_recorded_media_route_authenticates_signed_range_requests(
    hass: HomeAssistant,
    hass_access_token: str,
    hass_client_no_auth: ClientSessionGenerator,
    aioclient_mock: AiohttpClientMocker,
    tmp_path: Path,
) -> None:
    """The registered HTTP route rejects anonymous access and streams signed ranges."""
    await _async_setup_api(hass, tmp_path)
    path = "/api/camera_optics/recorded-media/camera.front/100/110/recording.mp4"
    client = await hass_client_no_auth()

    anonymous = await client.get(path)
    assert anonymous.status == 401

    resource = RecordedMediaResource(
        url="https://provider.test/recording.mp4",
        headers={"Authorization": "Bearer provider-secret"},
        content_type="video/mp4",
        filename="recording.mp4",
        verify_ssl=True,
    )
    async_resolve = AsyncMock(return_value=resource)
    runtime = SimpleNamespace(
        recorded_media=SimpleNamespace(async_resolve=async_resolve)
    )
    aioclient_mock.get(
        resource.url,
        content=b"video!",
        status=206,
        headers={
            "Accept-Ranges": "bytes",
            "Content-Length": "6",
            "Content-Range": "bytes 0-5/6",
        },
    )
    token = hass.auth.async_validate_access_token(hass_access_token)
    assert token is not None
    signed_path = async_sign_path(
        hass,
        path,
        timedelta(minutes=5),
        refresh_token_id=token.id,
    )

    with patch(
        "custom_components.camera_optics.api.recorded_media.runtime_from_hass",
        return_value=runtime,
    ):
        response = await client.get(signed_path, headers={"Range": "bytes=0-5"})
        body = await response.read()

    assert response.status == 206
    assert body == b"video!"
    assert response.headers["Content-Range"] == "bytes 0-5/6"
    async_resolve.assert_awaited_once_with(
        "camera.front", 100.0, 110.0, "recording.mp4"
    )
    _method, _url, _data, upstream_headers = aioclient_mock.mock_calls[0]
    assert upstream_headers["Range"] == "bytes=0-5"
    assert upstream_headers["Authorization"] == "Bearer provider-secret"


async def test_activity_thumbnail_requires_authentication_and_uses_provider(
    hass: HomeAssistant,
    hass_access_token: str,
    hass_client_no_auth: ClientSessionGenerator,
    aioclient_mock: AiohttpClientMocker,
    tmp_path: Path,
) -> None:
    """A dashboard thumbnail is served independently of Frigate notifications."""
    await _async_setup_api(hass, tmp_path)
    path = (
        "/api/camera_optics/activity-media/camera.front/"
        "review-1/review-thumbnail.webp?v=active"
    )
    client = await hass_client_no_auth()
    assert (await client.get(path)).status == 401
    token = hass.auth.async_validate_access_token(hass_access_token)
    assert token is not None
    signed = sign_activity_media_images(hass, {"thumbnail_url": path}, token.id)
    signed_path = signed["thumbnail_url"]
    assert isinstance(signed_path, str)
    assert sign_activity_media_images(hass, {"thumbnail_url": path}, token.id) == signed

    resource = RecordedMediaResource(
        url="https://provider.test/clips/review/thumb-front-review-1.webp",
        headers={"Authorization": "Bearer provider-secret"},
        content_type="image/webp",
        filename="review-thumbnail.webp",
        verify_ssl=True,
    )
    resolve = AsyncMock(return_value=resource)
    runtime = SimpleNamespace(
        recorded_media=SimpleNamespace(async_resolve_activity=resolve)
    )
    aioclient_mock.get(
        resource.url, content=b"image", headers={"Cache-Control": "public"}
    )
    with patch(
        "custom_components.camera_optics.api.recorded_media.runtime_from_hass",
        return_value=runtime,
    ):
        user = MockUser().add_to_hass(hass)
        user.mock_policy({})
        forbidden_token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
        forbidden_path = sign_activity_media_images(
            hass, {"thumbnail_url": path}, forbidden_token.id
        )["thumbnail_url"]
        assert isinstance(forbidden_path, str)
        assert (await client.get(forbidden_path)).status == 403
        response = await client.get(signed_path)
        assert await response.read() == b"image"
    assert response.status == 200
    assert response.headers["Cache-Control"].startswith("private")
    resolve.assert_awaited_once_with(
        "camera.front", "review-1", "review-thumbnail.webp"
    )
    assert aioclient_mock.mock_calls[0][3]["Authorization"] == "Bearer provider-secret"


async def test_activity_event_hls_signs_its_child_requests(
    hass: HomeAssistant,
    hass_access_token: str,
    hass_client_no_auth: ClientSessionGenerator,
    aioclient_mock: AiohttpClientMocker,
    tmp_path: Path,
) -> None:
    """The event manifest keeps segment requests inside the same camera route."""
    await _async_setup_api(hass, tmp_path)
    root = "/api/camera_optics/activity-media/camera.front/event-1"
    token = hass.auth.async_validate_access_token(hass_access_token)
    assert token is not None
    manifest_path = async_sign_path(
        hass, f"{root}/master.m3u8", timedelta(minutes=5), refresh_token_id=token.id
    )
    upstream = "https://provider.test/vod/event/event-1"
    aioclient_mock.get(f"{upstream}/master.m3u8", text="#EXTM3U\nsegment.ts\n")
    aioclient_mock.get(f"{upstream}/segment.ts", content=b"segment")

    async def resolve(
        _entity_id: str, _item_id: str, asset: str
    ) -> RecordedMediaResource:
        return RecordedMediaResource(
            url=f"{upstream}/{asset}",
            headers={},
            content_type=(
                "application/vnd.apple.mpegurl"
                if asset == "master.m3u8"
                else "video/mp2t"
            ),
            filename=asset,
            verify_ssl=True,
        )

    client = await hass_client_no_auth()
    with patch(
        "custom_components.camera_optics.api.recorded_media.runtime_from_hass",
        return_value=SimpleNamespace(
            recorded_media=SimpleNamespace(async_resolve_activity=resolve)
        ),
    ):
        manifest = await client.get(manifest_path)
        assert manifest.status == 200
        segment_path = (await manifest.text()).splitlines()[1]
        assert segment_path.startswith(f"{root}/segment.ts?authSig=")
        segment = await client.get(segment_path)
        assert segment.status == 200
        assert await segment.read() == b"segment"


async def test_registered_media_routes_translate_invalid_and_provider_failures(
    hass: HomeAssistant,
    hass_client: ClientSessionGenerator,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """HTTP route validation and provider failures retain stable HA statuses."""
    await _async_setup_api(hass, tmp_path)
    client = await hass_client()
    export_resolve = AsyncMock(
        side_effect=HomeAssistantError(
            "https://provider.test?authSig=private-signature"
        )
    )
    export_runtime = SimpleNamespace(
        exports=SimpleNamespace(async_resolve_media=export_resolve)
    )

    with patch(
        "custom_components.camera_optics.api.exports.runtime_from_hass",
        return_value=export_runtime,
    ):
        invalid = await client.get(
            "/api/camera_optics/exports/media/camera.front/export-1/unknown"
        )

    assert invalid.status == 404
    export_resolve.assert_not_awaited()

    with patch(
        "custom_components.camera_optics.api.exports.runtime_from_hass",
        return_value=export_runtime,
    ):
        failed_export = await client.get(
            "/api/camera_optics/exports/media/camera.front/export-1/thumbnail"
        )

    assert failed_export.status == 502
    assert "Unable to resolve thumbnail export media for camera.front" in caplog.text
    assert "private-signature" not in caplog.text
    assert "private-signature" not in await failed_export.text()

    recorded_resolve = AsyncMock(side_effect=HomeAssistantError("provider failed"))
    recorded_runtime = SimpleNamespace(
        recorded_media=SimpleNamespace(async_resolve=recorded_resolve)
    )
    with patch(
        "custom_components.camera_optics.api.recorded_media.runtime_from_hass",
        return_value=recorded_runtime,
    ):
        failed = await client.get(
            "/api/camera_optics/recorded-media/camera.front/100/110/recording.mp4"
        )

    assert failed.status == 502


@pytest.mark.parametrize("operation", ["update", "delete"])
async def test_case_mutations_use_registered_commands_and_safe_schema(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    operation: str,
) -> None:
    from custom_components.camera_optics.features.cases import CaseItem

    await _async_setup_api(hass, tmp_path)
    item = CaseItem(
        "case-1",
        "Updated",
        "New notes",
        100,
        200,
        "frigate:house",
        "House Frigate",
        "camera.front",
        "/case.zip",
    )
    method = AsyncMock(return_value=item if operation == "update" else None)
    runtime = SimpleNamespace(cases=SimpleNamespace(**{f"async_{operation}": method}))
    message = {
        "type": f"camera_optics/cases/{operation}",
        "entity_id": "camera.front",
        "case_id": "case-1",
    }
    if operation == "update":
        message.update(name="Updated", description="New notes")
    with patch(
        "custom_components.camera_optics.api.cases.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(message)
        response = await client.receive_json()
        assert response["success"] is True
        if operation == "update":
            assert response["result"]["item"]["scope_id"] == "frigate:house"
            method.assert_awaited_once_with(
                "camera.front", "case-1", "Updated", "New notes"
            )
        else:
            assert response["result"] == {"success": True}
            method.assert_awaited_once_with("camera.front", "case-1")
        await client.send_json_auto_id({**message, "case_id": ""})
        invalid = await client.receive_json()
        assert invalid["error"]["code"] == "invalid_format"
        # The app's command cannot be made to delete exported footage.
        await client.send_json_auto_id({**message, "delete_exports": True})
        unsafe = await client.receive_json()
        assert unsafe["error"]["code"] == "invalid_format"
    method.assert_awaited_once()


@pytest.mark.parametrize("operation", ["update", "delete"])
@pytest.mark.parametrize("admin", [True, False])
async def test_case_mutations_require_admin_and_camera_control(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    operation: str,
    admin: bool,
) -> None:
    await _async_setup_api(hass, tmp_path)
    user = MockUser(is_owner=admin).add_to_hass(hass)
    user.mock_policy({} if admin else {"entities": {"all": True}})
    refresh_token = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    token = hass.auth.async_create_access_token(refresh_token)
    method = AsyncMock()
    runtime = SimpleNamespace(cases=SimpleNamespace(**{f"async_{operation}": method}))
    message = {
        "type": f"camera_optics/cases/{operation}",
        "entity_id": "camera.front",
        "case_id": "case-1",
    }
    if operation == "update":
        message.update(name="Updated", description=None)
    with patch(
        "custom_components.camera_optics.api.cases.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client(access_token=token)
        await client.send_json_auto_id(message)
        response = await client.receive_json()
    assert response["success"] is False
    assert response["error"]["code"] == "cases_forbidden"
    assert ("Camera control" if admin else "Administrator access") in response["error"][
        "message"
    ]
    method.assert_not_awaited()


@pytest.mark.parametrize("operation", ["update", "delete"])
async def test_case_provider_failure_has_safe_actionable_response(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    tmp_path: Path,
    operation: str,
) -> None:
    await _async_setup_api(hass, tmp_path)
    method = AsyncMock(
        side_effect=HomeAssistantError("https://provider/?token=private")
    )
    runtime = SimpleNamespace(cases=SimpleNamespace(**{f"async_{operation}": method}))
    message = {
        "type": f"camera_optics/cases/{operation}",
        "entity_id": "camera.front",
        "case_id": "case-1",
    }
    if operation == "update":
        message.update(name="Updated", description=None)
    with patch(
        "custom_components.camera_optics.api.cases.runtime_from_hass",
        return_value=runtime,
    ):
        client = await hass_ws_client()
        await client.send_json_auto_id(message)
        response = await client.receive_json()
    assert response["error"]["code"] == f"cases_{operation}_failed"
    assert "private" not in str(response)
