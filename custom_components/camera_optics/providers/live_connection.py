"""Provider contracts for explicit live-connection capabilities."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Protocol

from homeassistant.core import HomeAssistant

if TYPE_CHECKING:
    from homeassistant.components.camera import Camera


@dataclass(frozen=True, slots=True)
class LiveSourceDescriptor:
    """Provider-neutral browser source identity."""

    id: str
    type: str
    frigate_instance_id: str | None = None
    stream_name: str | None = None
    source_key: str | None = None


@dataclass(frozen=True, slots=True)
class LiveSourceOption:
    """One user-selectable live-only source."""

    key: str
    label: str


class LiveSourceProvider(Protocol):
    """Resolve one explicitly selected live connection."""

    async def async_resolve_source(
        self, hass: HomeAssistant, entity_id: str, source_key: str | None = None
    ) -> LiveSourceDescriptor:
        """Return a normalized source descriptor."""

    async def async_list_sources(
        self, hass: HomeAssistant, entity_id: str
    ) -> tuple[LiveSourceOption, ...]:
        """Return live-only sources associated with the camera."""


class LiveHlsProvider(Protocol):
    """Prepare an authenticated HLS endpoint for a live connection."""

    async def async_prepare_hls(
        self, hass: HomeAssistant, entity_id: str, source_key: str | None = None
    ) -> str:
        """Return an authenticated endpoint URL."""


LiveAvailabilityCallback = Callable[[bool], None]
LiveAvailabilityUnsubscribe = Callable[[], None]


class LiveAvailabilityProvider(Protocol):
    """Publish provider availability changes for recovery wake-up."""

    async def async_subscribe_availability(
        self,
        hass: HomeAssistant,
        entity_id: str,
        callback: LiveAvailabilityCallback,
    ) -> LiveAvailabilityUnsubscribe:
        """Subscribe to normalized online and offline transitions."""


class TalkCapabilityProvider(Protocol):
    """Discover truthful two-way-audio support for a live connection."""

    async def async_talk_capability(self, hass: HomeAssistant, entity_id: str) -> bool:
        """Return whether this connection supports talk."""


class EntityHlsRelayProvider(Protocol):
    """Optional shared backend HLS input for a native camera entity."""

    def relay_source(self, camera: Camera) -> str | None:
        """Resolve a server-local input without camera I/O."""

    async def async_prepare_relay(self, camera: Camera) -> None:
        """Prepare the input before Home Assistant starts its HLS worker."""
