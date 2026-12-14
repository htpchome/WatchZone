"""Provider-resolved review query service."""

from __future__ import annotations

from dataclasses import replace

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from ..extensions import ProviderRegistry
from ..providers.reviews import ReviewItem, ReviewQuery, ReviewTrackingDetails


class ReviewsService:
    """Resolve review data without exposing provider details to the frontend."""

    def __init__(self, hass: HomeAssistant, providers: ProviderRegistry) -> None:
        self._hass = hass
        self._providers = providers

    async def async_list_dates(self, entity_id: str, timezone: str) -> tuple[str, ...]:
        """Return available review dates through the camera's provider."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.reviews(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Review dates are unavailable for this camera")
        return await provider.async_list_review_dates(self._hass, entity_id, timezone)

    async def async_get(self, entity_id: str, review_id: str) -> ReviewItem | None:
        """Return one review through the camera's owning provider."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.reviews(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Reviews are unavailable for this camera")
        return await provider.async_get_review(self._hass, entity_id, review_id)

    async def async_list(self, entity_id: str, query: ReviewQuery) -> list[ReviewItem]:
        """Return one authoritative review window for a Home Assistant camera."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.reviews(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Reviews are unavailable for this camera")
        items = await provider.async_list_reviews(self._hass, entity_id, query)
        if query.classification is None:
            return items
        # Optional provider query fields are additive. Older extensions may not
        # filter natively, so refill the bounded window before applying its limit.
        matching = {
            item.id: item
            for item in items
            if item.classification == query.classification
        }
        current = query
        for _ in range(10):
            if len(matching) >= query.limit or len(items) < current.limit:
                return sorted(
                    matching.values(), key=lambda item: item.start_time, reverse=True
                )[: query.limit]
            before = min(item.start_time for item in items)
            if before <= query.after:
                return sorted(
                    matching.values(), key=lambda item: item.start_time, reverse=True
                )[: query.limit]
            if before >= current.before:
                raise HomeAssistantError(
                    "The review provider did not advance its filtered window"
                )
            current = replace(query, before=before, limit=max(query.limit, 100))
            items = await provider.async_list_reviews(self._hass, entity_id, current)
            matching.update(
                (item.id, item)
                for item in items
                if item.classification == query.classification
            )
        if len(matching) >= query.limit or len(items) < current.limit:
            return sorted(
                matching.values(), key=lambda item: item.start_time, reverse=True
            )[: query.limit]
        raise HomeAssistantError(
            "The review provider did not complete its filtered window"
        )

    async def async_set_reviewed(
        self, entity_id: str, review_id: str, reviewed: bool
    ) -> None:
        """Set one review's state through its owning provider."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.reviews(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Reviews are unavailable for this camera")
        await provider.async_set_reviewed(self._hass, entity_id, review_id, reviewed)

    async def async_get_tracking_details(
        self, entity_id: str, review_id: str
    ) -> ReviewTrackingDetails:
        """Return tracking details through the camera's reviews provider."""
        entry = er.async_get(self._hass).async_get(entity_id)
        provider = self._providers.reviews(entry.platform) if entry else None
        if provider is None:
            raise HomeAssistantError("Review tracking details are unavailable")
        return await provider.async_get_tracking_details(
            self._hass, entity_id, review_id
        )

    async def async_close(self) -> None:
        """Release service resources."""
