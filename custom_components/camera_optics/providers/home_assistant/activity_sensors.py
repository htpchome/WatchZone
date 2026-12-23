"""Use Home Assistant binary sensor state for live camera activity."""

from asyncio import TimerHandle
from collections.abc import Callable

from homeassistant.const import ATTR_DEVICE_CLASS, STATE_OFF, STATE_ON
from homeassistant.core import (
    Event,
    EventStateChangedData,
    HomeAssistant,
    State,
    callback,
)
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event
from homeassistant.util.dt import utcnow

from ..activity_updates import (
    ACTIVITY_SENSOR_DEFAULT_HOLD_SECONDS,
    ActivitySensorBindings,
    ActivitySensorHoldSeconds,
    ActivityUpdateCallback,
    ActivityUpdateNotification,
    ActivityUpdateUnsubscribe,
)

_MAX_CONTINUOUS_ACTIVITY_SECONDS = 60
_ALERT_KEYS = frozenset(
    {"person", "human_shape_detection", "cry", "baby_crying", "visitor", "doorbell"}
)
_ACTIVITY_DEVICE_CLASSES = frozenset({"motion", "occupancy", "sound", "tamper"})
_DETECTION_KEYS = frozenset(
    {
        "motion",
        "face",
        "vehicle",
        "non-motor_vehicle",
        "bicycle",
        "pet",
        "animal",
        "package",
        "tamper",
        "forgotten_item",
        "taken_item",
        "crossline_person",
        "crossline_vehicle",
        "crossline_dog_cat",
        "intrusion_person",
        "intrusion_vehicle",
        "intrusion_dog_cat",
        "linger_person",
        "linger_vehicle",
        "linger_dog_cat",
    }
)


def _automatic_bindings(hass: HomeAssistant, camera_id: str) -> ActivitySensorBindings:
    registry = er.async_get(hass)
    camera = registry.async_get(camera_id)
    if camera is None or not camera.device_id:
        return {}

    bindings: ActivitySensorBindings = {}
    for sensor in er.async_entries_for_device(registry, camera.device_id):
        if (
            sensor.domain != "binary_sensor"
            or sensor.disabled
            or sensor.platform != camera.platform
            or sensor.config_entry_id != camera.config_entry_id
        ):
            continue
        state = hass.states.get(sensor.entity_id)
        if sensor.translation_key in _ALERT_KEYS:
            bindings[sensor.entity_id] = "alert"
        elif sensor.translation_key in _DETECTION_KEYS or (
            (
                state
                and state.attributes.get(ATTR_DEVICE_CLASS) in _ACTIVITY_DEVICE_CLASSES
            )
            or sensor.original_device_class in _ACTIVITY_DEVICE_CLASSES
        ):
            bindings[sensor.entity_id] = "detection"
    return bindings


@callback
def async_subscribe_sensors(
    hass: HomeAssistant,
    camera_id: str,
    bindings: ActivitySensorBindings | None,
    can_read: Callable[[str], bool],
    receive: ActivityUpdateCallback,
    *,
    hold_seconds: ActivitySensorHoldSeconds | None = None,
) -> ActivityUpdateUnsubscribe:
    """Observe configured sensors by entity ID, without polling the device."""
    if bindings is None:
        bindings = _automatic_bindings(hass, camera_id)
        hold_seconds = None
    clear_holds = hold_seconds or {}
    authorized = {
        entity_id: severity
        for entity_id, severity in bindings.items()
        if can_read(entity_id)
    }
    active: dict[str, str] = {}
    pending_ends: dict[str, TimerHandle] = {}

    def cancel_end(entity_id: str) -> None:
        if (timer := pending_ends.pop(entity_id, None)) is not None:
            timer.cancel()

    def end(entity_id: str) -> None:
        cancel_end(entity_id)
        if (signal_id := active.pop(entity_id, None)) is not None:
            receive(
                ActivityUpdateNotification(
                    camera_id, "reviews", id=signal_id, phase="end", sensor=True
                )
            )

    def update(entity_id: str, state: State | None) -> None:
        if state is None or not can_read(entity_id):
            end(entity_id)
            return

        if state.state == STATE_OFF:
            if entity_id in active:
                cancel_end(entity_id)
                pending_ends[entity_id] = hass.loop.call_later(
                    clear_holds.get(
                        authorized[entity_id], ACTIVITY_SENSOR_DEFAULT_HOLD_SECONDS
                    ),
                    end,
                    entity_id,
                )
            return
        if state.state != STATE_ON:
            end(entity_id)
            return

        elapsed = max(0.0, (utcnow() - state.last_changed).total_seconds())
        remaining = _MAX_CONTINUOUS_ACTIVITY_SECONDS - elapsed
        if remaining <= 0:
            end(entity_id)
            return

        cancel_end(entity_id)
        pending_ends[entity_id] = hass.loop.call_later(remaining, end, entity_id)
        if entity_id in active:
            return
        signal_id = f"{entity_id}:{state.last_changed.isoformat()}"
        active[entity_id] = signal_id
        receive(
            ActivityUpdateNotification(
                camera_id,
                "reviews",
                classification=authorized[entity_id],
                id=signal_id,
                phase="new",
                sensor=True,
            )
        )

    @callback
    def changed(event: Event[EventStateChangedData]) -> None:
        entity_id = event.data["entity_id"]
        old_state = event.data["old_state"]
        new_state = event.data["new_state"]
        if old_state is None or new_state is None or old_state.state != new_state.state:
            update(entity_id, new_state)
        elif not can_read(entity_id):
            end(entity_id)

    @callback
    def initialize() -> None:
        for entity_id in authorized:
            update(entity_id, hass.states.get(entity_id))
        receive(
            ActivityUpdateNotification(
                camera_id,
                "reviews",
                sensor_active_ids=tuple(active.values()),
            )
        )

    unlisten = (
        async_track_state_change_event(hass, authorized, changed)
        if authorized
        else None
    )
    # Replay after the WebSocket command has acknowledged the subscription.
    replay = hass.loop.call_soon(initialize)

    @callback
    def release() -> None:
        replay.cancel()
        if unlisten is not None:
            unlisten()
        for timer in pending_ends.values():
            timer.cancel()
        pending_ends.clear()

    return release
