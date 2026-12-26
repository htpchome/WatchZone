"""Live WebRTC signaling use case."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.util.ulid import ulid
from webrtc_models import RTCIceCandidateInit

from ..const import NAME
from ..extensions import ProviderRegistry, get_provider_registry
from ..providers.live import (
    LiveSignalingSession,
    ProviderPreparationError,
    SendLiveSignalingEvent,
)

if TYPE_CHECKING:
    from homeassistant.components.camera import Camera


type PrepareRelaySignaling = Callable[
    [Camera, SendLiveSignalingEvent, bool], Awaitable[LiveSignalingSession | None]
]

_MAX_SESSIONS_PER_CONNECTION = 48
_MAX_SESSIONS = 256
_MAX_PENDING_CANDIDATES = 64
_PROVIDER_OPERATION_TIMEOUT = 45


class HomeAssistantLiveSignalingSession:
    """Delegate signaling to the selected Home Assistant camera implementation."""

    signaling_path = "home_assistant:standard"

    def __init__(
        self,
        camera: Camera,
        session_id: str,
        send_event: SendLiveSignalingEvent,
    ) -> None:
        self._camera = camera
        self._session_id = session_id
        self._send_event = send_event

    async def async_start(self, offer: str) -> None:
        """Pass the offer through Home Assistant's public camera contract."""
        await self._camera.async_handle_async_webrtc_offer(
            offer,
            self._session_id,
            lambda message: self._send_event(message.as_dict()),
        )

    async def async_add_candidate(self, candidate: RTCIceCandidateInit) -> None:
        """Forward one browser ICE candidate through Home Assistant."""
        await self._camera.async_on_webrtc_candidate(self._session_id, candidate)

    async def async_close(self) -> None:
        """Close the Home Assistant camera session."""
        self._camera.close_webrtc_session(self._session_id)


@dataclass(slots=True)
class _OwnedSession:
    owner_id: str
    entity_id: str
    purpose: str
    session: LiveSignalingSession
    pending_candidates: int = 0
    starting: asyncio.Task[object] | None = None


@dataclass(frozen=True, slots=True)
class CreatedLiveSignalingSession:
    """Public result of provider resolution for one signaling session."""

    session_id: str
    signaling_path: str
    fallback_reason: str | None


class LiveSignalingService:
    """Own active signaling sessions and select provider capabilities."""

    def __init__(
        self,
        hass: HomeAssistant,
        providers: ProviderRegistry | None = None,
        *,
        prepare_relay_signaling: PrepareRelaySignaling | None = None,
    ) -> None:
        self._hass = hass
        self._prepare_relay_signaling = prepare_relay_signaling
        self._providers = providers or get_provider_registry(hass)
        self._sessions: dict[str, _OwnedSession] = {}
        self._closing_sessions: dict[tuple[str, str, str], asyncio.Task[None]] = {}
        # Keep preparation and provider shutdown inside the same capacity limit.
        self._reservations: dict[str, str] = {}
        self._preparing: set[asyncio.Task[object]] = set()
        self._closed = False

    async def async_create(
        self,
        owner_id: str,
        entity_id: str,
        send_event: SendLiveSignalingEvent,
        *,
        connection_provider_id: str,
        force_standard: bool = False,
        purpose: str = "live",
        source_key: str | None = None,
        verify_capability: Callable[[], Awaitable[None]] | None = None,
    ) -> CreatedLiveSignalingSession:
        """Create one signaling session without starting negotiation.

        A registered connection may permit entity-owner acceleration. That
        changes only signaling; connection identity and standard fallback stay
        owned by the selected connection.
        """
        if (
            self._closed
            or len(self._reservations) >= _MAX_SESSIONS
            or (
                sum(owner == owner_id for owner in self._reservations.values())
                >= _MAX_SESSIONS_PER_CONNECTION
            )
        ):
            raise HomeAssistantError("WebRTC signaling is unavailable or at capacity")
        session_id = ulid()
        self._reservations[session_id] = owner_id
        task = asyncio.current_task()
        assert task is not None
        self._preparing.add(task)
        try:
            async with asyncio.timeout(_PROVIDER_OPERATION_TIMEOUT):
                await self._async_wait_for_closing(owner_id, entity_id, purpose)
                if verify_capability is not None:
                    await verify_capability()
                session, fallback_reason = await self._async_prepare(
                    session_id,
                    entity_id,
                    send_event,
                    connection_provider_id,
                    force_standard,
                    purpose,
                    source_key,
                )
            self._sessions[session_id] = _OwnedSession(
                owner_id, entity_id, purpose, session
            )
            return CreatedLiveSignalingSession(
                session_id, session.signaling_path, fallback_reason
            )
        except TimeoutError:
            raise HomeAssistantError("WebRTC signaling preparation timed out") from None
        finally:
            self._preparing.discard(task)
            if session_id not in self._sessions:
                self._reservations.pop(session_id, None)

    async def _async_prepare(
        self,
        session_id: str,
        entity_id: str,
        send_event: SendLiveSignalingEvent,
        connection_provider_id: str,
        force_standard: bool,
        purpose: str,
        source_key: str | None,
    ) -> tuple[LiveSignalingSession, str | None]:
        from homeassistant.components.camera.const import StreamType
        from homeassistant.components.camera.helper import get_camera_from_entity_id

        camera = get_camera_from_entity_id(self._hass, entity_id)
        accelerated = self._providers.entity_signaling_acceleration(
            connection_provider_id
        )
        if accelerated and StreamType.WEB_RTC not in (
            camera.camera_capabilities.frontend_stream_types
        ):
            raise HomeAssistantError("Camera does not support WebRTC")

        session: LiveSignalingSession | None = None
        fallback_reason: str | None = "standard_requested"
        if not accelerated:
            session = await self._async_prepare_explicit_provider_session(
                connection_provider_id,
                camera,
                entity_id,
                send_event,
                purpose,
                source_key,
            )
            fallback_reason = None
        elif not force_standard:
            session, fallback_reason = await self._async_prepare_provider_session(
                camera, entity_id, send_event, purpose
            )
        if (
            session is None
            and accelerated
            and self._prepare_relay_signaling is not None
        ):
            session = await self._prepare_relay_signaling(
                camera, send_event, purpose in ("talk", "talk_probe")
            )
            if session is not None:
                fallback_reason = None
        if session is None:
            session = HomeAssistantLiveSignalingSession(camera, session_id, send_event)
        return session, fallback_reason

    async def _async_prepare_explicit_provider_session(
        self,
        provider_id: str,
        camera: Camera,
        entity_id: str,
        send_event: SendLiveSignalingEvent,
        purpose: str,
        source_key: str | None = None,
    ) -> LiveSignalingSession:
        """Prepare an explicitly selected provider without cross-provider fallback."""
        provider = (
            self._providers.talk_signaling_provider(provider_id)
            if purpose.startswith("talk")
            else self._providers.live_signaling_provider(provider_id)
        )
        if provider is None:
            raise HomeAssistantError("Selected connection provider is unavailable")
        try:
            return await provider.async_prepare_session(
                self._hass,
                camera,
                entity_id,
                send_event,
                source_key if not purpose.startswith("talk") else None,
            )
        except ProviderPreparationError as err:
            raise HomeAssistantError(
                "Selected connection provider is unavailable"
            ) from err

    async def async_start(self, session_id: str, offer: str) -> None:
        """Start a created signaling session."""
        owned = self._sessions[session_id]
        owned.starting = asyncio.current_task()
        try:
            await owned.session.async_start(offer)
        finally:
            owned.starting = None

    async def async_add_candidate(
        self,
        owner_id: str,
        entity_id: str,
        session_id: str,
        candidate: RTCIceCandidateInit,
    ) -> None:
        """Forward a candidate only to its owning user's session."""
        owned = self._sessions.get(session_id)
        if owned is None or owned.owner_id != owner_id or owned.entity_id != entity_id:
            raise HomeAssistantError("WebRTC session not found")
        if owned.pending_candidates >= _MAX_PENDING_CANDIDATES:
            raise HomeAssistantError("Too many pending WebRTC candidates")
        owned.pending_candidates += 1
        try:
            async with asyncio.timeout(_PROVIDER_OPERATION_TIMEOUT):
                await owned.session.async_add_candidate(candidate)
        except TimeoutError:
            raise HomeAssistantError("WebRTC candidate timed out") from None
        finally:
            owned.pending_candidates -= 1

    def close(self, session_id: str) -> None:
        """Schedule complete cleanup for one signaling session."""
        if owned := self._sessions.pop(session_id, None):
            key = (owned.owner_id, owned.entity_id, owned.purpose)
            previous = self._closing_sessions.get(key)
            starting = owned.starting
            if starting is not None and starting is not asyncio.current_task():
                starting.cancel()
            else:
                starting = None

            async def close_in_order() -> None:
                try:
                    if previous is not None:
                        await asyncio.gather(previous, return_exceptions=True)
                    if starting is not None:
                        await asyncio.gather(starting, return_exceptions=True)
                    await owned.session.async_close()
                finally:
                    self._reservations.pop(session_id, None)

            task = self._hass.async_create_task(
                close_in_order(),
                f"{NAME} WebRTC signaling cleanup",
            )
            self._closing_sessions[key] = task

            def forget_closing(completed: asyncio.Task[None]) -> None:
                self._forget_closing(key, completed)

            task.add_done_callback(forget_closing)

    async def async_close(self) -> None:
        """Close every session during integration unload."""
        self._closed = True
        preparing = tuple(self._preparing)
        for task in preparing:
            task.cancel()
        await asyncio.gather(*preparing, return_exceptions=True)
        for session_id in tuple(self._sessions):
            self.close(session_id)
        await asyncio.gather(*self._closing_sessions.values(), return_exceptions=True)

    async def _async_wait_for_closing(
        self, owner_id: str, entity_id: str, purpose: str = "live"
    ) -> None:
        """Serialize replacement signaling behind complete prior cleanup."""
        if closing := self._closing_sessions.get((owner_id, entity_id, purpose)):
            await asyncio.gather(asyncio.shield(closing), return_exceptions=True)

    def _forget_closing(
        self, key: tuple[str, str, str], completed: asyncio.Task[None]
    ) -> None:
        """Remove only the cleanup generation that actually completed."""
        if self._closing_sessions.get(key) is completed:
            self._closing_sessions.pop(key, None)

    async def _async_prepare_provider_session(
        self,
        camera: Camera,
        entity_id: str,
        send_event: SendLiveSignalingEvent,
        purpose: str = "live",
    ) -> tuple[LiveSignalingSession | None, str | None]:
        """Load and prepare an eligible concrete provider only on demand."""
        registry_entry = er.async_get(self._hass).async_get(entity_id)
        if registry_entry is None:
            return None, "entity_registry_entry_missing"
        try:
            provider = (
                self._providers.talk_signaling(registry_entry.platform)
                if purpose == "talk"
                else self._providers.live_signaling(registry_entry.platform)
            )
            if provider is None:
                return None, "provider_adapter_unavailable"
            return await provider.async_prepare_session(
                self._hass, camera, entity_id, send_event, None
            ), None
        except ProviderPreparationError as err:
            return None, err.code
        except Exception:
            return None, "provider_adapter_failed"
