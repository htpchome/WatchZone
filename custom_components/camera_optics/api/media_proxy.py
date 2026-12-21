"""Shared authenticated HTTP streaming for provider media resources."""

from __future__ import annotations

import logging

from aiohttp import ClientError, ClientTimeout, web
from aiohttp.helpers import content_disposition_header
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.http import KEY_HASS
from yarl import URL

_LOGGER = logging.getLogger(__name__)

_MEDIA_TIMEOUT = ClientTimeout(total=None, sock_connect=15, sock_read=60)
_MAX_MEDIA_TEXT_BYTES = 512 * 1024
_FORWARDED_HEADERS = {
    "accept-ranges",
    "cache-control",
    "content-length",
    "content-range",
    "etag",
    "last-modified",
}


async def proxy_media_resource(
    request: web.Request,
    *,
    url: str,
    headers: dict[str, str],
    content_type: str,
    filename: str,
    verify_ssl: bool | None = None,
    private_cache: bool = False,
) -> web.StreamResponse:
    """Stream one authenticated upstream resource with byte-range support."""
    upstream = None
    try:
        request_headers = dict(headers)
        if range_header := request.headers.get("Range"):
            request_headers["Range"] = range_header
        upstream = await async_get_clientsession(request.app[KEY_HASS]).get(
            url,
            headers=request_headers,
            ssl=True if verify_ssl is None else verify_ssl,
            timeout=_MEDIA_TIMEOUT,
        )
        upstream.raise_for_status()
    except (ClientError, TimeoutError) as err:
        status = upstream.status if upstream is not None else None
        if upstream is not None:
            upstream.release()
        if private_cache and status in (404, 410):
            raise web.HTTPNotFound() from err
        _LOGGER.warning(
            "Provider media request failed%s for %s: %s",
            f" with HTTP {status}" if status is not None else "",
            URL(url).path,
            err,
        )
        raise web.HTTPBadGateway() from err

    response_headers = {
        key: value
        for key, value in upstream.headers.items()
        if key.lower() in _FORWARDED_HEADERS
        and not (private_cache and key.lower() == "cache-control")
    }
    if private_cache:
        response_headers["Cache-Control"] = "private, max-age=60"
    if request.query.get("download") == "true":
        response_headers["Content-Disposition"] = content_disposition_header(
            "attachment", filename=filename
        )
    response = web.StreamResponse(status=upstream.status, headers=response_headers)
    response.content_type = content_type
    await response.prepare(request)
    try:
        async for chunk in upstream.content.iter_chunked(64 * 1024):
            await response.write(chunk)
    finally:
        upstream.release()
    await response.write_eof()
    return response


async def fetch_media_text(
    request: web.Request,
    *,
    url: str,
    headers: dict[str, str],
    verify_ssl: bool,
) -> str:
    """Fetch one small authenticated text resource from its provider."""
    upstream = None
    try:
        upstream = await async_get_clientsession(request.app[KEY_HASS]).get(
            url,
            headers=headers,
            ssl=verify_ssl,
            timeout=_MEDIA_TIMEOUT,
        )
        upstream.raise_for_status()
        if (declared_length := upstream.headers.get("Content-Length")) is not None:
            try:
                if int(declared_length) > _MAX_MEDIA_TEXT_BYTES:
                    raise web.HTTPBadGateway()
            except ValueError as err:
                raise web.HTTPBadGateway() from err

        payload = bytearray()
        async for chunk in upstream.content.iter_chunked(64 * 1024):
            if len(payload) + len(chunk) > _MAX_MEDIA_TEXT_BYTES:
                raise web.HTTPBadGateway()
            payload.extend(chunk)
        return payload.decode(upstream.charset or "utf-8")
    except (ClientError, TimeoutError, UnicodeError) as err:
        raise web.HTTPBadGateway() from err
    finally:
        if upstream is not None:
            upstream.release()
