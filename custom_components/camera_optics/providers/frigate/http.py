"""Authenticated Frigate HTTP boundary shared by provider capabilities."""

from __future__ import annotations

from typing import Protocol

from aiohttp import ClientError, ClientResponse, ClientSession, ClientTimeout
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from yarl import URL

from ..frigate_integration import FrigateClient


class FrigateRequestSource(Protocol):
    """Authenticated instance identity required for a provider HTTP request."""

    @property
    def base_url(self) -> str: ...

    @property
    def client(self) -> FrigateClient: ...


_REQUEST_TIMEOUT = ClientTimeout(total=15)


async def async_request(
    hass: HomeAssistant,
    source: FrigateRequestSource,
    method: str,
    path: str,
    *,
    json_body: object | None = None,
    params: dict[str, str] | list[tuple[str, str]] | None = None,
    accepted_errors: set[int] | None = None,
    bypass_cache: bool = False,
) -> ClientResponse:
    """Perform one authenticated Frigate request with bounded I/O."""
    session: ClientSession = async_get_clientsession(hass)
    headers = await source.client.get_auth_headers()
    if bypass_cache:
        headers = {**headers, "X-Cache-Bypass": "1"}
    response: ClientResponse | None = None
    try:
        response = await session.request(
            method,
            build_url(source.base_url, path),
            headers=headers,
            json=json_body,
            params=params,
            ssl=source.client.validate_ssl,
            timeout=_REQUEST_TIMEOUT,
        )
        if response.status not in (accepted_errors or set()):
            response.raise_for_status()
        return response
    except (ClientError, TimeoutError) as err:
        if response is not None:
            response.release()
        raise HomeAssistantError("Unable to access Frigate") from err


async def async_request_json(
    hass: HomeAssistant,
    source: FrigateRequestSource,
    method: str,
    path: str,
    *,
    json_body: object | None = None,
    params: dict[str, str] | list[tuple[str, str]] | None = None,
    bypass_cache: bool = False,
) -> object:
    """Perform one Frigate request and consume a JSON response."""
    response = await async_request(
        hass,
        source,
        method,
        path,
        json_body=json_body,
        params=params,
        bypass_cache=bypass_cache,
    )
    return await async_consume_json(response)


async def async_consume_json(response: ClientResponse) -> object:
    """Consume and release one JSON response."""
    try:
        return await response.json()
    except (ClientError, ValueError) as err:
        raise HomeAssistantError("Frigate returned invalid data") from err
    finally:
        response.release()


def build_url(base_url: str, path: str) -> URL:
    """Join a Frigate-relative path to its configured base URL."""
    url = URL(base_url)
    for segment in path.split("/"):
        url = url / segment
    return url
