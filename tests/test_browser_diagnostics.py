"""Browser diagnostic upload permissions, bounded schemas and capture isolation."""

from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import CLIENT_ID, MockUser
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.camera_optics.api import record_api_success
from custom_components.camera_optics.api.diagnostics import async_register
from custom_components.camera_optics.backend_log import BackendDiagnosticLog
from custom_components.camera_optics.const import DATA_RUNTIME, DOMAIN
from custom_components.camera_optics.runtime import CameraOpticsRuntime


def test_backend_activity_uses_metadata_without_retaining_payload(
    hass: HomeAssistant,
) -> None:
    log = BackendDiagnosticLog(enabled=True)
    runtime = Mock(spec=CameraOpticsRuntime)
    runtime.backend_log = log
    hass.data[DOMAIN] = {DATA_RUNTIME: runtime}
    record_api_success(
        hass,
        {
            "type": f"{DOMAIN}/reviews/list",
            "entity_id": "camera.hall",
            "url": "https://private/?token=secret",
            "description": "private footage",
        },
    )
    snapshot = str(log.snapshot())
    assert "Completed reviews / list" in snapshot
    assert "camera.hall" in snapshot
    assert "private footage" not in snapshot
    assert "https://private" not in snapshot
    log.close()


def test_capture_identity_does_not_repeat_after_restart_or_disable() -> None:
    first = BackendDiagnosticLog(enabled=True)
    generation = first.capture_generation
    first.set_enabled(False)
    first.set_enabled(True)
    assert first.capture_generation != generation
    second = BackendDiagnosticLog(enabled=True)
    assert first.capture_generation != second.capture_generation
    first.close()
    second.close()


async def test_browser_upload_is_bounded_allowlisted_and_capture_scoped(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    async_register(hass)
    log = BackendDiagnosticLog(enabled=True)
    with patch(
        "custom_components.camera_optics.api.diagnostics.runtime_from_hass",
        return_value=SimpleNamespace(backend_log=log),
    ):
        client = await hass_ws_client()
        message = {
            "type": f"{DOMAIN}/diagnostics/record",
            "client_id": "1234abcd",
            "client": "browser",
            "os": "desktop_other",
            "capture_generation": log.capture_generation,
            "events": [
                {
                    "event": "live_playing",
                    "entity_id": "camera.hall",
                    "transport": "webrtc",
                    "elapsed_ms": 742,
                }
            ],
        }
        await client.send_json_auto_id(message)
        result = await client.receive_json()
        assert result["result"]["accepted"] == 1
        assert "742 ms" in str(log.snapshot())
        trace = {
            "event": "talk_webrtc_attempt",
            "entity_id": "camera.hall",
            "webrtc": {
                "path": "home_assistant:shared_input",
                "phase": "description",
                "candidate_types": ["host"],
                "candidate_protocols": ["tcp"],
                "candidate_addresses": ["private_172"],
                "ice_state": "checking",
                "peer_state": "connecting",
            },
        }
        await client.send_json_auto_id({**message, "events": [trace]})
        assert (await client.receive_json())["result"]["accepted"] == 1
        assert "address classes private_172" in str(log.snapshot())
        for invalid in (
            {"events": [{**trace, "webrtc": {**trace["webrtc"], "candidate": "raw"}}]},
            {"events": [{"event": "live_playing", "message": "token=secret"}]},
            {"events": [{"event": "live_playing"}] * 21},
            {"events": [{"event": "live_playing", "transport": "https://secret"}]},
            {"events": [{"event": "live_playing", "reason": "token=secret"}]},
            {"events": [{"event": "fake"}]},
        ):
            await client.send_json_auto_id({**message, **invalid})
            assert (await client.receive_json())["error"]["code"] == "invalid_format"
        old_generation = log.capture_generation
        log.set_enabled(False)
        await client.send_json_auto_id(message)
        assert (await client.receive_json())["result"]["accepted"] == 0
        log.set_enabled(True)
        await client.send_json_auto_id(
            {**message, "capture_generation": old_generation}
        )
        assert (await client.receive_json())["result"]["accepted"] == 0
        assert "live_playing" not in str(log.snapshot())
    log.close()


async def test_policy_is_public_but_log_and_camera_access_are_restricted(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    async_register(hass)
    user = MockUser(is_owner=False).add_to_hass(hass)
    user.mock_policy({"entities": {}})
    refresh = await hass.auth.async_create_refresh_token(user, CLIENT_ID)
    token = hass.auth.async_create_access_token(refresh)
    log = BackendDiagnosticLog(enabled=True)
    with patch(
        "custom_components.camera_optics.api.diagnostics.runtime_from_hass",
        return_value=SimpleNamespace(backend_log=log),
    ):
        client = await hass_ws_client(access_token=token)
        await client.send_json_auto_id({"type": f"{DOMAIN}/diagnostics/subscribe"})
        assert (await client.receive_json())["success"]
        policy = (await client.receive_json())["event"]
        assert policy == {"enabled": True, "generation": log.capture_generation}
        await client.send_json_auto_id(
            {
                "type": f"{DOMAIN}/diagnostics/record",
                "client_id": "1234abcd",
                "client": "browser",
                "os": "desktop_other",
                "capture_generation": log.capture_generation,
                "events": [{"event": "live_failed", "entity_id": "camera.forbidden"}],
            }
        )
        assert (await client.receive_json())["result"]["accepted"] == 0
        assert "camera.forbidden" not in str(log.snapshot())
    log.close()


@pytest.mark.parametrize(
    "message, private_values",
    [
        (
            "Camera rtsp://admin:private-pass@private-camera/live failed",
            ["private-pass", "private-camera"],
        ),
        ("TURN turns:private-camera:443?transport=tcp failed", ["private-camera"]),
        (
            'Provider {"password": "secret with spaces", "credential": "turn-secret"}',
            ["secret with spaces", "turn-secret"],
        ),
        ("Provider {'client_secret': 'very private secret'}", ["very private secret"]),
        ("Authorization: Basic dGVzdDpzZWNyZXQ=", ["dGVzdDpzZWNyZXQ="]),
        ("X-API-Key: private-key-value", ["private-key-value"]),
        ('Provider password="' + "private words " * 500, ["private words"]),
    ],
)
def test_camera_and_structured_credentials_are_redacted(
    message: str, private_values: list[str]
) -> None:
    from custom_components.camera_optics.backend_log import sanitize_diagnostic_message

    safe = sanitize_diagnostic_message(message)
    for private in private_values:
        assert private not in safe
    assert "[REDACTED" in safe
