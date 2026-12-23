"""Provider-neutral real-time activity update contract."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Literal, Protocol

from homeassistant.core import HomeAssistant

from .reviews import ReviewClassification, ReviewItem

ActivityUpdateKind = Literal["events", "reviews"]
ActivityUpdatePhase = Literal["end", "new", "update"]


@dataclass(frozen=True, slots=True)
class ActivityUpdateNotification:
    """One provider-normalized activity change."""

    camera_name: str
    topic: ActivityUpdateKind
    classification: ReviewClassification | None = None
    id: str | None = None
    phase: ActivityUpdatePhase | None = None
    review: ReviewItem | None = None
    runtime_changed: bool = False
    sensor: bool = False
    sensor_active_ids: tuple[str, ...] | None = None


ActivityUpdateCallback = Callable[[ActivityUpdateNotification], None]
ActivityUpdateUnsubscribe = Callable[[], None]
ActivitySensorBindings = dict[str, ReviewClassification]
ActivitySensorHoldSeconds = Mapping[ReviewClassification, int]
ACTIVITY_SENSOR_DEFAULT_HOLD_SECONDS = 10


class ActivitySensorProvider(Protocol):
    """Live activity from Home Assistant binary sensor state."""

    def async_subscribe_sensors(
        self,
        hass: HomeAssistant,
        camera_id: str,
        bindings: ActivitySensorBindings | None,
        can_read: Callable[[str], bool],
        receive: ActivityUpdateCallback,
        *,
        hold_seconds: ActivitySensorHoldSeconds | None = None,
    ) -> ActivityUpdateUnsubscribe:
        """Subscribe to authorized sensors, resolving automatic bindings if omitted."""


class ActivityUpdatesProvider(Protocol):
    """Optional provider capability for normalized real-time activity."""

    async def async_subscribe_activity_updates(
        self,
        hass: HomeAssistant,
        entity_id: str,
        kind: ActivityUpdateKind,
        callback: ActivityUpdateCallback,
    ) -> ActivityUpdateUnsubscribe:
        """Subscribe to normalized activity for one provider-owned camera."""
