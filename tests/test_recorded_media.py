"""Tests for receiver-safe recorded-media delivery."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

from custom_components.camera_optics.api.recorded_media import (
    _rewrite_manifest,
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
            "content_type": "application/x-mpegURL",
            "remote_playback_only": True,
            "transport": "hls",
            "url": recorded_media_path("camera.front", 100.25, 110.5, "index.m3u8"),
        },
        {
            "content_type": "video/mp4",
            "remote_playback_only": True,
            "transport": "file",
            "url": recorded_media_path("camera.front", 100.25, 110.5, "recording.mp4"),
        },
    ]


def test_hls_manifest_rewrites_every_receiver_request(monkeypatch) -> None:
    """Child playlists, init files, and segments receive independent signatures."""
    signed_paths: list[str] = []

    def sign_path(_hass, path: str, _expiration) -> str:
        signed_paths.append(path)
        separator = "&" if "?" in path else "?"
        return f"{path}{separator}authSig=test-{len(signed_paths)}"

    monkeypatch.setattr(
        "custom_components.camera_optics.api.recorded_media.async_sign_path",
        sign_path,
    )

    rewritten = _rewrite_manifest(
        SimpleNamespace(),
        (
            "#EXTM3U\nindex.m3u8?v=revision-1&blank=\n"
            '#EXT-X-MAP:URI="init-v1.mp4?v=revision-1"\n'
            "seg-1.m4s?v=revision-1&authSig=upstream\n"
        ),
        "camera.front",
        100,
        110,
    )

    assert (
        "/api/camera_optics/recorded-media/camera.front/100/110/"
        "index.m3u8?v=revision-1&blank=&authSig=test-1"
    ) in rewritten
    assert 'URI="/api/camera_optics/recorded-media/camera.front/100/110/' in rewritten
    assert "init-v1.mp4?v=revision-1&authSig=test-2" in rewritten
    assert "seg-1.m4s?v=revision-1&authSig=test-3" in rewritten
    assert signed_paths == [
        "/api/camera_optics/recorded-media/camera.front/100/110/"
        "index.m3u8?v=revision-1&blank=",
        "/api/camera_optics/recorded-media/camera.front/100/110/"
        "init-v1.mp4?v=revision-1",
        "/api/camera_optics/recorded-media/camera.front/100/110/seg-1.m4s?v=revision-1",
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
        "index.m3u8",
        (("v", "revision-1"),),
    )

    assert resource.url == (
        "https://frigate.local/vod/front%20door/start/100.25/end/110.5/"
        "index.m3u8?v=revision-1"
    )
    assert resource.headers == {"Authorization": "Bearer test"}
    assert resource.content_type == "application/vnd.apple.mpegurl"
    assert resource.verify_ssl is False
