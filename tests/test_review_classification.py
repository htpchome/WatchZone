"""Filtered review windows remain complete for additive provider contracts."""

from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.reviews import ReviewsService
from custom_components.camera_optics.providers.frigate.reviews import _normalize_review
from custom_components.camera_optics.providers.frigate.source import FrigateSource
from custom_components.camera_optics.providers.reviews import ReviewQuery


@pytest.mark.parametrize("advancing", [True, False])
async def test_filtered_window_refills_external_provider_without_new_methods(
    hass: HomeAssistant, advancing: bool
) -> None:
    """Older providers can ignore classification without silently losing alerts."""
    source = cast(
        FrigateSource, SimpleNamespace(camera_name="front", frigate_instance_id="main")
    )
    rows = [
        _normalize_review(
            {
                "id": str(index),
                "camera": "front",
                "start_time": 1000 - index,
                "end_time": 1001 - index,
                "severity": "detection"
                if index < (30 if advancing else 150)
                else "alert",
                "data": {},
            },
            source,
            2000,
            {},
            {},
            entity_id="camera.front",
        )
        for index in range(40 if advancing else 150)
    ]

    async def list_reviews(hass: Any, entity_id: str, query: ReviewQuery) -> list[Any]:
        del hass, entity_id
        return [
            row
            for row in rows
            if row is not None and (not advancing or row.start_time < query.before)
        ][: query.limit]

    provider = AsyncMock()
    provider.async_list_reviews.side_effect = list_reviews
    er.async_get(hass).async_get_or_create(
        "camera", "external", "front", suggested_object_id="front"
    )
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="external",
            entity_platforms=frozenset({"external"}),
            reviews=provider,
        )
    )
    service = ReviewsService(hass, registry)
    if advancing:
        result = await service.async_list(
            "camera.front",
            ReviewQuery(after=0, before=2000, limit=5, classification="alert"),
        )
        assert len(result) == 5
        assert all(row.classification == "alert" for row in result)
        assert provider.async_list_reviews.call_count == 2
    else:
        with pytest.raises(HomeAssistantError, match="did not advance"):
            await service.async_list(
                "camera.front",
                ReviewQuery(after=0, before=2000, limit=5, classification="alert"),
            )
