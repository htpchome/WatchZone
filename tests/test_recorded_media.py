"""Tests for receiver-safe recorded-media delivery."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from aiohttp import ClientError, web
from aiohttp.test_utils import make_mocked_request
from homeassistant.components.http.const import KEY_HASS_USER
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.http import KEY_HASS
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)

from custom_components.camera_optics.api.media_proxy import (
    _MAX_MEDIA_TEXT_BYTES,
    fetch_media_text,
    proxy_media_resource,
)
from custom_components.camera_optics.api.recorded_media import (
    ActivityMediaView,
    _rewrite_manifest,
    add_remote_playback_source,
    recorded_media_path,
)
from custom_components.camera_optics.providers.frigate.activity_media import (
    FrigateActivityMediaProvider,
)
from custom_components.camera_optics.providers.frigate.recorded_media import (
    FrigateRecordedMediaProvider,
)
from custom_components.camera_optics.providers.media import ActivityMediaDownload


def _media_request(hass: HomeAssistant) -> web.Request:
    app = web.Application()
    app[KEY_HASS] = hass
    return make_mocked_request("GET", "/recorded-media", app=app)


@pytest.mark.parametrize(
    ("private_cache", "cache_control"),
    [(False, "private, no-store"), (True, "private, max-age=60")],
)
async def test_media_proxy_sets_cache_policy_and_preserves_ranges(
    hass, monkeypatch, private_cache, cache_control
) -> None:
    async def chunks(_size):
        yield b"clip bytes"

    upstream = Mock(
        status=206,
        headers={"Cache-Control": "public", "Content-Range": "bytes 0-9/20"},
        content=SimpleNamespace(iter_chunked=chunks),
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.api.media_proxy.async_get_clientsession",
        lambda hass: SimpleNamespace(get=AsyncMock(return_value=upstream)),
    )
    response = await proxy_media_resource(
        _media_request(hass),
        url="https://provider.test/clip",
        headers={},
        content_type="video/mp4",
        filename="clip.mp4",
        private_cache=private_cache,
    )
    assert response.status == 206
    assert response.headers["Cache-Control"] == cache_control
    assert response.headers["Content-Range"] == "bytes 0-9/20"
    upstream.release.assert_called_once()


async def test_media_proxy_failure_logs_only_upstream_status(
    monkeypatch, caplog
) -> None:
    url = "https://provider.test/private-path?token=private-token"
    upstream = Mock(status=403)
    upstream.raise_for_status.side_effect = ClientError(f"Denied at {url}")
    monkeypatch.setattr(
        "custom_components.camera_optics.api.media_proxy.async_get_clientsession",
        lambda hass: SimpleNamespace(get=AsyncMock(return_value=upstream)),
    )

    with pytest.raises(web.HTTPBadGateway) as err:
        await proxy_media_resource(
            _media_request(SimpleNamespace()),
            url=url,
            headers={},
            content_type="video/mp4",
            filename="clip.mp4",
        )

    assert "Provider media request failed with HTTP 403" in caplog.text
    assert "private-path" not in caplog.text
    assert "private-token" not in caplog.text
    assert err.value.__suppress_context__
    upstream.release.assert_called_once()


async def test_activity_download_checks_permissions_and_closes_stream(
    hass, monkeypatch
) -> None:
    async def chunks():
        yield b"clip bytes"

    release = Mock()
    resolve = AsyncMock(
        return_value=ActivityMediaDownload(
            chunks(), 10, "video/mp4", "review.mp4", release
        )
    )
    monkeypatch.setattr(
        "custom_components.camera_optics.api.recorded_media.runtime_from_hass",
        lambda hass: SimpleNamespace(
            recorded_media=SimpleNamespace(async_resolve_activity=resolve)
        ),
    )
    request = _media_request(hass)
    view = ActivityMediaView()
    asset = ("camera.baby", "review-1", "review-clip.mp4")
    with pytest.raises(web.HTTPForbidden):
        await view.get(request, *asset)
    resolve.assert_not_awaited()

    request[KEY_HASS_USER] = SimpleNamespace(
        permissions=SimpleNamespace(check_entity=lambda entity, policy: True)
    )
    response = await view.get(request, *asset)
    assert (
        response.headers["Content-Disposition"] == 'attachment; filename="review.mp4"'
    )
    assert response.headers["Content-Length"] == "10"
    assert response.headers["Cache-Control"] == "private, no-store"
    request._payload_writer.write.assert_called_once_with(b"clip bytes")
    release.assert_called_once_with()


async def test_activity_media_checks_native_item_camera(monkeypatch) -> None:
    """A Home Assistant camera's media path cannot fetch another camera's item."""
    module = "custom_components.camera_optics.providers.frigate.activity_media"
    source = SimpleNamespace(
        base_url="https://frigate.local",
        camera_name="front",
        config_entry=SimpleNamespace(entry_id="frigate"),
        client=SimpleNamespace(
            get_auth_headers=AsyncMock(return_value={"Authorization": "Bearer test"}),
            validate_ssl=True,
        ),
    )
    monkeypatch.setattr(
        f"{module}.async_resolve_source", AsyncMock(return_value=source)
    )
    lookup = AsyncMock(side_effect=[{"camera": "back"}, {"camera": "front"}])
    monkeypatch.setattr(f"{module}.async_request_json", lookup)
    provider = FrigateActivityMediaProvider()
    hass = SimpleNamespace()

    with pytest.raises(HomeAssistantError, match="does not belong"):
        await provider.async_resolve_activity_media(
            hass, "camera.front", "event-1", "event-snapshot.jpg"
        )
    snapshot = await provider.async_resolve_activity_media(
        hass, "camera.front", "event-2", "event-annotated.jpg"
    )
    clip = await provider.async_resolve_activity_media(
        hass, "camera.front", "event-2", "master.m3u8"
    )
    assert (
        snapshot.url
        == "https://frigate.local/api/events/event-2/snapshot.jpg?bbox=1&crop=0"
    )
    assert clip.url == "https://frigate.local/vod/event/event-2/master.m3u8"
    assert lookup.await_count == 2


def test_remote_playback_source_is_explicit_and_frontend_signable() -> None:
    """Receiver delivery is separate from ordinary browser source selection."""
    payload: dict[str, object] = {"playback_sources": []}

    add_remote_playback_source(payload, "camera.front", 100.25, 110.5)

    assert payload["playback_sources"] == [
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
