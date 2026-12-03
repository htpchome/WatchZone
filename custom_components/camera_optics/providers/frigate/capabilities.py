"""Frigate connection capability registrations."""

from __future__ import annotations

from homeassistant.core import HomeAssistant

from ..frigate_integration import async_two_way_audio_capability


class FrigateTalkCapabilityProvider:
    """Discover talk support for an explicitly selected Frigate connection."""

    async def async_talk_capability(self, hass: HomeAssistant, entity_id: str) -> bool:
        return await async_two_way_audio_capability(hass, entity_id) is True


talk_capability = FrigateTalkCapabilityProvider()
