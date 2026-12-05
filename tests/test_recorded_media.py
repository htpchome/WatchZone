"""Tests for receiver-safe recorded-media delivery."""

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiohttp import web
from aiohttp.test_utils import make_mocked_request
from homeassistant.components.http.const import KEY_HASS_USER
from homeassistant.core import HomeAssistant
from homeassistant.helpers.http import KEY_HASS
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)

from custom_components.camera_optics.api.media_proxy import (
    _MAX_MEDIA_TEXT_BYTES,
    fetch_media_text,
)
from custom_components.camera_optics.api.recorded_media import (
    RecordedMediaView,
    _rewrite_manifest,
    add_remote_playback_source,
    recorded_media_path,
)
from custom_components.camera_optics.providers.frigate.recorded_media import (
    FrigateRecordedMediaProvider,
)


def _media_request(hass: HomeAssistant) -> web.Request:
    app = web.Application()
    app[KEY_HASS] = hass
    return make_mocked_request("GET", "/recorded-media", app=app)


def test_remote_playback_source_is_explicit_and_frontend_signable() -> None:
    """Receiver delivery is separate from ordinary browser source selection."""
    payload: dict[str, object] = {"playback_sources": []}

    add_remote_playback_source(payload, "camera.front", 100.25, 110.5)

    assert payload["playback_sources"] == [
        {
            "content_type": "application/x-mpegURL",
            "repackaging_only": True,
            "transport": "hls",
            "url": recorded_media_path(
                "camera.front", 100.25, 110.5, "repackaged.m3u8"
            ),
        },
        {
            "content_type": "application/x-mpegURL",
            "remote_playback_only": True,
            "transport": "hls",
            "url": recorded_media_path("camera.front", 100.25, 110.5, "master.m3u8"),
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
        return f"{path}?authSig=test-{len(signed_paths)}"

    monkeypatch.setattr(
        "custom_components.camera_optics.api.recorded_media.async_sign_path",
        sign_path,
    )

    rewritten = _rewrite_manifest(
        SimpleNamespace(),
        '#EXTM3U\nindex.m3u8\n#EXT-X-MAP:URI="init-v1.mp4"\nseg-1.m4s\n',
        "camera.front",
        100,
        110,
    )

    assert (
        "/api/camera_optics/recorded-media/camera.front/100/110/index.m3u8?authSig=test-1"
    ) in rewritten
    assert 'URI="/api/camera_optics/recorded-media/camera.front/100/110/' in rewritten
    assert "init-v1.mp4?authSig=test-2" in rewritten
    assert "seg-1.m4s?authSig=test-3" in rewritten
    assert signed_paths == [
        "/api/camera_optics/recorded-media/camera.front/100/110/index.m3u8",
        "/api/camera_optics/recorded-media/camera.front/100/110/init-v1.mp4",
        "/api/camera_optics/recorded-media/camera.front/100/110/seg-1.m4s",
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
        SimpleNamespace(), "camera.front", 100.25, 110.5, "master.m3u8"
    )

    assert resource.url == (
        "https://frigate.local/vod/front%20door/start/100.25/end/110.5/master.m3u8"
    )
    assert resource.headers == {"Authorization": "Bearer test"}
    assert resource.content_type == "application/vnd.apple.mpegurl"
    assert resource.verify_ssl is False


async def test_manifest_fetch_preserves_small_utf8_text(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
) -> None:
    """Normal provider manifests remain unchanged within the explicit ceiling."""
    url = "https://provider.test/index.m3u8"
    manifest = "#EXTM3U\nsegment.ts\n"
    aioclient_mock.get(url, text=manifest)

    result = await fetch_media_text(
        _media_request(hass),
        url=url,
        headers={"Authorization": "Bearer provider-secret"},
        verify_ssl=True,
    )

    assert result == manifest


@pytest.mark.parametrize("declared_length", [True, False])
async def test_manifest_fetch_rejects_declared_and_chunked_oversize_responses(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    declared_length: bool,
) -> None:
    """A provider cannot bypass the manifest ceiling by omitting its size."""
    url = "https://provider.test/oversize.m3u8"
    payload = b"x" * (_MAX_MEDIA_TEXT_BYTES + 1)
    headers = {"Content-Length": str(len(payload))} if declared_length else None
    aioclient_mock.get(url, content=payload, headers=headers)

    with pytest.raises(web.HTTPBadGateway):
        await fetch_media_text(
            _media_request(hass),
            url=url,
            headers={},
            verify_ssl=True,
        )


@pytest.mark.parametrize(
    "asset", ["repackaged.m3u8", "pack-0123456789abcdef-0-media.m4s"]
)
async def test_packaging_resources_require_camera_read_permission(hass, asset) -> None:
    request = _media_request(hass)
    request[KEY_HASS_USER] = SimpleNamespace(
        permissions=SimpleNamespace(check_entity=lambda *_args: False)
    )
    with pytest.raises(web.HTTPForbidden):
        await RecordedMediaView().get(request, "camera.front", "100", "120", asset)


async def test_packaging_manifest_is_signed_without_processing_media(
    hass, monkeypatch
) -> None:
    request = _media_request(hass)
    request[KEY_HASS_USER] = SimpleNamespace(
        permissions=SimpleNamespace(check_entity=lambda *_args: True)
    )
    packaging = SimpleNamespace(
        async_manifest=AsyncMock(
            return_value=(
                '#EXTM3U\n#EXT-X-MAP:URI="pack-0123456789abcdef-0-init.mp4"\n'
                "#EXTINF:10,\npack-0123456789abcdef-0-media.m4s\n#EXT-X-ENDLIST\n"
            )
        )
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.api.recorded_media.runtime_from_hass",
        lambda _hass: SimpleNamespace(
            recorded_media=SimpleNamespace(packaging=packaging)
        ),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.api.recorded_media.async_sign_path",
        lambda _hass, path, _expiration: path + "?authSig=child",
    )
    response = await RecordedMediaView().get(
        request, "camera.front", "100", "120", "repackaged.m3u8"
    )
    assert isinstance(response, web.Response)
    assert response.text.count("?authSig=child") == 2
    assert "#EXTINF:10," in response.text
    packaging.async_manifest.assert_awaited_once_with(("camera.front", 100.0, 120.0))
