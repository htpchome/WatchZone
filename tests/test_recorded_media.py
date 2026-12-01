"""Tests for receiver-safe recorded-media delivery."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

from custom_components.camera_optics.api.recorded_media import (
    add_remote_playback_source,
    recorded_media_path,
)
from custom_components.camera_optics.providers.frigate.recorded_media import (
    FrigateRecordedMediaProvider,
)


def test_remote_playback_source_is_explicit_and_frontend_signable() -> None:
    """Receiver delivery is separate from ordinary browser source selection."""
    payload: dict[str, object] = {"playback_sources": []}

    add_remote_playback_source(payload, "camera.front", 100.25, 110.5)

    assert payload["playback_sources"] == [
        {
            "content_type": "video/mp4",
            "remote_playback_only": True,
            "transport": "file",
            "url": recorded_media_path("camera.front", 100.25, 110.5),
        },
    ]


async def test_frigate_recorded_media_preserves_provider_auth(monkeypatch) -> None:
    """The provider resolves a direct range without exposing its credentials."""
    source = SimpleNamespace(
        base_url="https://frigate.local",
        camera_name="front door",
        client=SimpleNamespace(
            get_auth_headers=AsyncMock(return_value={"Authorization": "Bearer test"}),
            validate_ssl=False,
        ),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.providers.frigate.recorded_media.async_resolve_source",
        AsyncMock(return_value=source),
    )

    resource = await FrigateRecordedMediaProvider().async_resolve_recorded_media(
        SimpleNamespace(),
        "camera.front",
        100.25,
        110.5,
    )

    assert resource.url == (
        "https://frigate.local/api/front%20door/start/100.25/end/110.5/clip.mp4"
    )
    assert resource.headers == {"Authorization": "Bearer test"}
    assert resource.content_type == "video/mp4"
    assert resource.verify_ssl is False
