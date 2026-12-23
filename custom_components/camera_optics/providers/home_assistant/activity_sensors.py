"""Use Home Assistant binary sensor state for live camera activity."""

from collections.abc import Callable

from homeassistant.const import ATTR_DEVICE_CLASS, STATE_ON
from homeassistant.core import (
    Event,
    EventStateChangedData,
    HomeAssistant,
    State,
    callback,
)
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event

from ..activity_updates import (
    ActivitySensorBindings,
    ActivityUpdateCallback,
    ActivityUpdateNotification,
    ActivityUpdateUnsubscribe,
)

_ALERT_KEYS = frozenset({"person", "human_shape_detection", "cry", "baby_crying"})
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
        "visitor",
        "doorbell",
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
) -> ActivityUpdateUnsubscribe:
    """Observe configured sensors by entity ID, without polling the device."""
    if bindings is None:
        bindings = _automatic_bindings(hass, camera_id)
    authorized = {
        entity_id: severity
        for entity_id, severity in bindings.items()
        if can_read(entity_id)
    }
    active: dict[str, str] = {}

    def update(entity_id: str, state: State | None) -> None:
        previous = active.get(entity_id)
        current = (
            f"{entity_id}:{state.last_changed.isoformat()}"
            if state is not None and state.state == STATE_ON and can_read(entity_id)
            else None
        )
        if previous == current:
            return
        if previous is not None:
            active.pop(entity_id)
            receive(
                ActivityUpdateNotification(
                    camera_id,
                    "reviews",
                    id=previous,
                    phase="end",
                    sensor=True,
                )
            )
        if current is not None:
            active[entity_id] = current
            receive(
                ActivityUpdateNotification(
                    camera_id,
                    "reviews",
                    classification=authorized[entity_id],
                    id=current,
                    phase="new",
                    sensor=True,
                )
            )

    @callback
    def changed(event: Event[EventStateChangedData]) -> None:
        update(event.data["entity_id"], event.data["new_state"])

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

    return release
