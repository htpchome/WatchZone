"""Tests for provider-normalized real-time activity subscriptions."""

from __future__ import annotations

import json
from asyncio import Event, wait_for
from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
)
from custom_components.camera_optics.features.activity_updates import (
    ActivityUpdatesService,
)
from custom_components.camera_optics.providers.activity_updates import (
    ActivityUpdateCallback,
    ActivityUpdateKind,
    ActivityUpdateNotification,
    ActivityUpdateUnsubscribe,
)
from custom_components.camera_optics.providers.frigate.activity_updates import (
    FrigateActivityUpdatesProvider,
)
from custom_components.camera_optics.providers.frigate.source import (
    FrigateActivityIdentity,
    async_resolve_activity_identity,
)
from custom_components.camera_optics.providers.reviews import (
    ReviewItem,
    ReviewsProvider,
)


class FakeActivityUpdatesProvider:
    """Publish normalized updates through the provider capability."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, ActivityUpdateKind]] = []
        self.callback: ActivityUpdateCallback | None = None
        self.unsubscribe = Mock()

    async def async_subscribe_activity_updates(
        self,
        hass: HomeAssistant,
        entity_id: str,
        kind: ActivityUpdateKind,
        callback: ActivityUpdateCallback,
    ) -> ActivityUpdateUnsubscribe:
        del hass
        self.calls.append((entity_id, kind))
        self.callback = callback
        return self.unsubscribe


@pytest.mark.parametrize("stale_registry_entry", [False, True])
async def test_missing_camera_waits_and_subscribes_when_it_appears(
    hass: HomeAssistant, stale_registry_entry: bool
) -> None:
    """A missing camera can return without recreating its card subscription."""
    entity_id = "camera.front"
    entities = er.async_get(hass)
    if stale_registry_entry:
        entities.async_get_or_create(
            "camera", "frigate", "front", suggested_object_id="front"
        )
    provider = FakeActivityUpdatesProvider()
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate",
            entity_platforms=frozenset({"frigate"}),
            activity_updates=provider,
        )
    )
    service = ActivityUpdatesService(hass, providers)
    receive = Mock()
    receive_second = Mock()
    discarded = Mock()
    unsubscribe = await service.async_subscribe(entity_id, "reviews", receive)
    unsubscribe_second = await service.async_subscribe(
        entity_id, "reviews", receive_second
    )
    release_discarded = await service.async_subscribe(entity_id, "reviews", discarded)
    release_discarded()
    unrelated = entities.async_get_or_create("camera", "frigate", "side")
    release_unrelated = await service.async_subscribe(
        unrelated.entity_id, "reviews", Mock()
    )
    release_unrelated()
    hass.states.async_set(unrelated.entity_id, "idle")
    await hass.async_block_till_done()
    assert provider.calls == []

    entity = entities.async_get_or_create(
        "camera", "frigate", "front", suggested_object_id="front"
    )
    assert entity.entity_id == entity_id
    hass.states.async_set(entity_id, "idle")
    await hass.async_block_till_done()

    assert provider.calls == [(entity_id, "reviews")]
    assert provider.callback is not None
    notification = ActivityUpdateNotification(camera_name="front", topic="reviews")
    provider.callback(notification)
    receive.assert_called_once_with(notification)
    receive_second.assert_called_once_with(notification)
    discarded.assert_not_called()
    unsubscribe()
    unsubscribe_second()
    await service.async_close()
    provider.unsubscribe.assert_called_once()


async def test_returning_camera_recovers_from_a_temporary_provider_failure(
    hass: HomeAssistant, caplog: pytest.LogCaptureFixture
) -> None:
    """A failed first attempt after the camera appears is retried centrally."""
    entity = er.async_get(hass).async_get_or_create("camera", "frigate", "front")
    recovered = Event()
    release_provider = Mock()

    async def connect(
        *_args: object,
    ) -> ActivityUpdateUnsubscribe:
        if provider.async_subscribe_activity_updates.await_count == 1:
            raise HomeAssistantError("Provider connection is initializing")
        recovered.set()
        return release_provider

    provider = Mock()
    provider.async_subscribe_activity_updates = AsyncMock(side_effect=connect)
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate",
            entity_platforms=frozenset({"frigate"}),
            activity_updates=provider,
        )
    )
    service = ActivityUpdatesService(hass, providers)
    release = await service.async_subscribe(entity.entity_id, "reviews", Mock())
    with patch(
        "custom_components.camera_optics.features.activity_updates._RECOVERY_RETRY_SECONDS",
        0,
    ):
        hass.states.async_set(entity.entity_id, "idle")
        await wait_for(recovered.wait(), timeout=2)

    assert provider.async_subscribe_activity_updates.await_count == 2
    assert (
        caplog.text.count(f"Resume activity updates [reviews] ({entity.entity_id})")
        == 1
    )
    release()
    await service.async_close()
    release_provider.assert_called_once()


async def test_service_subscribes_through_entity_platform(
    hass: HomeAssistant,
) -> None:
    """The feature resolves providers without exposing their identity."""
    entity = er.async_get(hass).async_get_or_create(
        "camera", "frigate", "front", suggested_object_id="front"
    )
    hass.states.async_set(entity.entity_id, "streaming")
    provider = FakeActivityUpdatesProvider()
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate",
            entity_platforms=frozenset({"frigate"}),
            activity_updates=provider,
        )
    )
    callback = Mock()
    service = ActivityUpdatesService(hass, providers)

    unsubscribe = await service.async_subscribe(entity.entity_id, "reviews", callback)

    assert callable(unsubscribe)
    assert provider.calls == [(entity.entity_id, "reviews")]
    assert provider.callback is not None
    notification = ActivityUpdateNotification(
        camera_name="front",
        topic="reviews",
        classification="alert",
        id="review-1",
        phase="new",
    )
    provider.callback(notification)
    callback.assert_called_once_with(notification)
    unsubscribe()
    await service.async_close()
    provider.unsubscribe.assert_called_once_with()


async def test_service_replays_active_review_across_dashboard_replacement(
    hass: HomeAssistant,
) -> None:
    """A replacement card reuses one retained provider activity channel."""
    entity = er.async_get(hass).async_get_or_create(
        "camera", "frigate", "front", suggested_object_id="front"
    )
    hass.states.async_set(entity.entity_id, "streaming")
    provider = FakeActivityUpdatesProvider()
    providers = ProviderRegistry()
    providers.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="frigate",
            entity_platforms=frozenset({"frigate"}),
            activity_updates=provider,
        )
    )
    service = ActivityUpdatesService(hass, providers)
    first_callback = Mock()
    first_release = await service.async_subscribe(
        entity.entity_id, "reviews", first_callback
    )
    notification = ActivityUpdateNotification(
        camera_name="front",
        topic="reviews",
        classification="alert",
        id="review-1",
        phase="new",
    )
    assert provider.callback is not None
    provider.callback(notification)
    first_release()

    replacement_callback = Mock()
    replacement_release = await service.async_subscribe(
        entity.entity_id, "reviews", replacement_callback
    )
    await hass.async_block_till_done()

    assert provider.calls == [(entity.entity_id, "reviews")]
    replacement_callback.assert_called_once_with(notification)
    replacement_release()

    provider.callback(
        ActivityUpdateNotification(
            camera_name="front",
            topic="reviews",
            classification="alert",
            id="review-1",
            phase="end",
        )
    )
    after_end_callback = Mock()
    after_end_release = await service.async_subscribe(
        entity.entity_id, "reviews", after_end_callback
    )
    await hass.async_block_till_done()
    after_end_callback.assert_not_called()
    after_end_release()
    await service.async_close()
    provider.unsubscribe.assert_called_once_with()


def _active_review() -> ReviewItem:
    return ReviewItem(
        id="instance:review-1",
        camera="front",
        classification="alert",
        labels=("person",),
        sub_labels=(),
        start_time=100,
        end_time=None,
        media_start_time=100,
        media_end_time=110,
        related_event_ids=(),
        reviewed=False,
        analysis_title=None,
        analysis_description=None,
        analysis_score=None,
        score=None,
        analysis_concerns=(),
        preview_url=None,
        thumbnail_url=None,
        snapshot_url=None,
        clip_url=None,
        download_url=None,
        playback_sources=(),
        preferred_transport="hls",
        zones=(),
        revision="active",
    )


@pytest.mark.parametrize("state", ["ended", "active", "missing", "unavailable"])
async def test_retained_replay_checks_authoritative_summary(
    hass: HomeAssistant, state: str
) -> None:
    """A missed end cannot replay forever; missing data cannot end real alerts."""
    entity = er.async_get(hass).async_get_or_create("camera", "example", "front")
    hass.states.async_set(entity.entity_id, "streaming")
    activity = FakeActivityUpdatesProvider()
    reviews = Mock(spec=ReviewsProvider)
    item = _active_review()
    ended = replace(item, end_time=110, revision="ended")
    reviews.async_list_reviews = AsyncMock(
        return_value=[ended]
        if state == "ended"
        else [item]
        if state == "active"
        else []
    )
    if state == "unavailable":
        reviews.async_list_reviews.side_effect = HomeAssistantError("Offline")
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="example",
            entity_platforms=frozenset({"example"}),
            activity_updates=activity,
            reviews=reviews,
        )
    )
    service = ActivityUpdatesService(hass, registry)
    existing = Mock()
    await service.async_subscribe(entity.entity_id, "reviews", existing)
    notification = ActivityUpdateNotification(
        camera_name="front",
        topic="reviews",
        id="review-1",
        phase="new",
        classification="alert",
        review=item,
    )
    assert activity.callback is not None
    activity.callback(notification)
    replacement = Mock()
    await service.async_subscribe(entity.entity_id, "reviews", replacement)
    replacement.assert_not_called()
    await hass.async_block_till_done()

    query = reviews.async_list_reviews.await_args.args[2]
    assert query.after == 99
    assert query.limit == 500
    assert query.bypass_cache
    assert not query.enrich
    if state == "ended":
        end_notification = replace(notification, phase="end", review=ended)
        replacement.assert_called_once_with(end_notification)
        existing.assert_called_with(end_notification)
        third = Mock()
        await service.async_subscribe(entity.entity_id, "reviews", third)
        await hass.async_block_till_done()
        third.assert_not_called()
        reviews.async_list_reviews.assert_awaited_once()
    else:
        replacement.assert_called_once_with(notification)
        existing.assert_called_once_with(notification)
    await service.async_close()


async def test_replay_reconciliation_coalesces_and_preserves_newer_updates(
    hass: HomeAssistant,
) -> None:
    """A stale HTTP response cannot clear a newer MQTT notification."""
    entity = er.async_get(hass).async_get_or_create("camera", "example", "front")
    hass.states.async_set(entity.entity_id, "streaming")
    activity = FakeActivityUpdatesProvider()
    reviews = Mock(spec=ReviewsProvider)
    started, complete = Event(), Event()
    item = _active_review()

    async def fetch(*args: object) -> list[ReviewItem]:
        started.set()
        await complete.wait()
        return [replace(item, end_time=110)]

    reviews.async_list_reviews = AsyncMock(side_effect=fetch)
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="example",
            entity_platforms=frozenset({"example"}),
            activity_updates=activity,
            reviews=reviews,
        )
    )
    service = ActivityUpdatesService(hass, registry)
    await service.async_subscribe(entity.entity_id, "reviews", Mock())
    notification = ActivityUpdateNotification(
        camera_name="front",
        topic="reviews",
        id="review-1",
        phase="new",
        classification="alert",
        review=item,
    )
    assert activity.callback is not None
    activity.callback(notification)
    first, second = Mock(), Mock()
    release = await service.async_subscribe(entity.entity_id, "reviews", first)
    await started.wait()
    await service.async_subscribe(entity.entity_id, "reviews", second)
    release()
    newer = replace(
        notification, phase="update", review=replace(item, revision="newer")
    )
    activity.callback(newer)
    first.reset_mock()
    second.reset_mock()
    complete.set()
    await hass.async_block_till_done()

    reviews.async_list_reviews.assert_awaited_once()
    first.assert_not_called()
    second.assert_called_once_with(newer)
    await service.async_close()


async def test_frigate_provider_normalizes_review_change_feed(
    hass: HomeAssistant,
) -> None:
    """Raw Frigate review payloads do not cross the provider boundary."""
    source = FrigateActivityIdentity(
        camera_name="driveway",
        frigate_instance_id="frigate-west",
        topic_prefix="west-frigate",
    )
    subscribe = AsyncMock(return_value=lambda: None)
    updates: list[ActivityUpdateNotification] = []
    with (
        patch(
            "custom_components.camera_optics.providers.frigate.activity_updates.async_resolve_activity_identity",
            AsyncMock(return_value=source),
        ),
        patch(
            "custom_components.camera_optics.providers.frigate.activity_updates.mqtt.async_subscribe",
            subscribe,
        ),
    ):
        await FrigateActivityUpdatesProvider().async_subscribe_activity_updates(
            hass, "camera.driveway", "reviews", updates.append
        )

    subscribe.assert_awaited_once()
    assert subscribe.await_args.args[1] == "west-frigate/reviews"
    receive = subscribe.await_args.args[2]
    receive(
        SimpleNamespace(
            payload=json.dumps(
                {
                    "type": "new",
                    "after": {
                        "camera": "front",
                        "id": "other-review",
                        "severity": "alert",
                        "start_time": 90,
                    },
                }
            )
        )
    )
    receive(
        SimpleNamespace(
            payload=json.dumps(
                {
                    "type": "new",
                    "after": {
                        "camera": "driveway",
                        "data": {
                            "detections": ["event-1"],
                            "metadata": {
                                "confidence": 98,
                                "other_concerns": ["Gate left open"],
                                "scene": "A resident approaches the car.",
                                "title": "Resident approaching car",
                            },
                            "objects": ["person"],
                            "sub_labels": ["Resident"],
                            "zones": ["driveway"],
                        },
                        "id": "review-1",
                        "severity": "detection",
                        "start_time": 100,
                    },
                }
            )
        )
    )

    assert len(updates) == 1
    update = updates[0]
    assert update == ActivityUpdateNotification(
        camera_name="driveway",
        topic="reviews",
        classification="detection",
        id="review-1",
        phase="new",
        review=update.review,
    )
    assert update.review is not None
    assert update.review.id == "frigate-west:review-1"
    assert update.review.labels == ("person",)
    assert update.review.sub_labels == ("Resident",)
    assert update.review.zones == ("driveway",)
    assert update.review.related_event_ids == ("frigate-west:event-1",)
    assert update.review.analysis_score == 0.98
    assert update.review.analysis_title == "Resident approaching car"


async def test_frigate_provider_treats_end_time_as_authoritative(
    hass: HomeAssistant,
) -> None:
    """An end timestamp wins over a stale provider phase."""
    source = FrigateActivityIdentity("front", "frigate-main", "frigate")
    subscribe = AsyncMock(return_value=lambda: None)
    updates: list[ActivityUpdateNotification] = []
    with (
        patch(
            "custom_components.camera_optics.providers.frigate.activity_updates.async_resolve_activity_identity",
            AsyncMock(return_value=source),
        ),
        patch(
            "custom_components.camera_optics.providers.frigate.activity_updates.mqtt.async_subscribe",
            subscribe,
        ),
    ):
        await FrigateActivityUpdatesProvider().async_subscribe_activity_updates(
            hass, "camera.front", "reviews", updates.append
        )
    receive = subscribe.await_args.args[2]
    receive(
        SimpleNamespace(
            payload=json.dumps(
                {
                    "type": "update",
                    "after": {
                        "camera": "front",
                        "end_time": 101,
                        "id": "review-1",
                        "severity": "alert",
                        "start_time": 100,
                    },
                }
            )
        )
    )

    assert updates[0].phase == "end"
    assert updates[0].review is not None
    assert updates[0].review.end_time == 101


async def test_frigate_provider_normalizes_event_invalidation_and_cleanup(
    hass: HomeAssistant,
) -> None:
    """Event subscribers receive provider-neutral invalidations and cleanup."""
    source = FrigateActivityIdentity("front", "frigate-main", "frigate")
    unsubscribe = Mock()
    subscribe = AsyncMock(return_value=unsubscribe)
    updates: list[ActivityUpdateNotification] = []
    with (
        patch(
            "custom_components.camera_optics.providers.frigate.activity_updates.async_resolve_activity_identity",
            AsyncMock(return_value=source),
        ),
        patch(
            "custom_components.camera_optics.providers.frigate.activity_updates.mqtt.async_subscribe",
            subscribe,
        ),
    ):
        release = (
            await FrigateActivityUpdatesProvider().async_subscribe_activity_updates(
                hass, "camera.front", "events", updates.append
            )
        )
    receive = subscribe.await_args.args[2]
    receive(
        SimpleNamespace(
            payload=json.dumps(
                {
                    "type": "new",
                    "after": {"camera": "front", "id": "event-1"},
                }
            )
        )
    )

    assert updates == [
        ActivityUpdateNotification(
            camera_name="front", topic="events", id="event-1", phase="new"
        )
    ]
    release()
    unsubscribe.assert_called_once_with()


async def test_frigate_activity_identity_does_not_require_live_stream(
    hass: HomeAssistant,
) -> None:
    """Activity subscriptions remain independent from live transport readiness."""
    config_entry = MockConfigEntry(domain="frigate", data={}, entry_id="frigate-entry")
    config_entry.add_to_hass(hass)
    entity = er.async_get(hass).async_get_or_create(
        "camera",
        "frigate",
        "front",
        suggested_object_id="front",
        config_entry=config_entry,
    )
    hass.states.async_set(
        entity.entity_id,
        "streaming",
        {"camera_name": "front", "client_id": "frigate-main"},
    )
    hass.data["frigate"] = {
        "frigate-entry": {"config": {"mqtt": {"topic_prefix": "north-frigate"}}}
    }

    assert await async_resolve_activity_identity(
        hass, entity.entity_id
    ) == FrigateActivityIdentity(
        camera_name="front",
        frigate_instance_id="frigate-main",
        topic_prefix="north-frigate",
    )
