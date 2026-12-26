"""Tests for native Home Assistant two-way-audio capability resolution."""

from inspect import unwrap
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from homeassistant.auth.permissions import PermissionLookup, PolicyPermissions

from custom_components.camera_optics.api import talk as talk_api
from custom_components.camera_optics.providers.home_assistant.talk import (
    _resolve_native_talk_capability,
)


@pytest.mark.parametrize(
    ("handler", "error_code"),
    [
        (talk_api.ws_talk_capability, "talk_capability_failed"),
        (talk_api.ws_talk_offer, "talk_offer_failed"),
        (talk_api.ws_talk_candidate, "talk_candidate_failed"),
    ],
)
async def test_read_only_camera_access_does_not_enable_talk(
    monkeypatch, handler, error_code
) -> None:
    permissions = PolicyPermissions(
        {"entities": {"all": {"read": True}}}, PermissionLookup(None, None)
    )
    connection = SimpleNamespace(
        user=SimpleNamespace(permissions=permissions), send_error=Mock()
    )
    runtime = Mock()
    monkeypatch.setattr(talk_api, "runtime_from_hass", runtime)

    await unwrap(handler)(None, connection, {"id": 1, "entity_id": "camera.front"})

    connection.send_error.assert_called_once_with(
        1, error_code, "Camera control is not permitted"
    )
    runtime.assert_not_called()


async def test_standard_non_admin_user_can_resolve_talk_capability(monkeypatch) -> None:
    permissions = PolicyPermissions({"entities": True}, PermissionLookup(None, None))
    connection = SimpleNamespace(
        user=SimpleNamespace(is_admin=False, permissions=permissions),
        send_result=Mock(),
    )
    capability = AsyncMock(return_value=True)
    runtime = SimpleNamespace(
        live_connection=SimpleNamespace(async_talk_capability=capability)
    )
    monkeypatch.setattr(talk_api, "runtime_from_hass", lambda hass: runtime)

    await unwrap(talk_api.ws_talk_capability)(
        SimpleNamespace(data={}),
        connection,
        {"id": 1, "entity_id": "camera.front", "provider": "home_assistant"},
    )

    capability.assert_awaited_once_with("home_assistant", "camera.front")
    connection.send_result.assert_called_once_with(1, {"supported": True})


def test_talk_capability_requires_home_assistant_two_way_audio() -> None:
    """Generic WebRTC support alone must not advertise a camera backchannel."""
    capabilities = SimpleNamespace(frontend_stream_types={"web_rtc"})

    supported, has_webrtc = _resolve_native_talk_capability(capabilities)

    assert supported is False
    assert has_webrtc is True


def test_talk_capability_uses_home_assistant_resolved_signal() -> None:
    """A native HA camera capability is accepted without compatibility probing."""
    capabilities = SimpleNamespace(
        frontend_stream_types={"web_rtc"}, two_way_audio=True
    )

    supported, has_webrtc = _resolve_native_talk_capability(capabilities)

    assert supported is True
    assert has_webrtc is True


def test_talk_capability_rejects_non_webrtc_camera() -> None:
    """A legacy fallback probe is offered only for HA WebRTC cameras."""
    supported, has_webrtc = _resolve_native_talk_capability(
        SimpleNamespace(frontend_stream_types={"hls"})
    )

    assert supported is False
    assert has_webrtc is False
