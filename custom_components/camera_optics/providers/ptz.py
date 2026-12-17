"""Provider-neutral PTZ capability contract."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol

from homeassistant.core import Context, HomeAssistant

type PtzDirection = Literal[
    "down", "left", "right", "up", "zoom_in", "zoom_out", "focus_in", "focus_out"
]


@dataclass(frozen=True, slots=True)
class PtzCapabilities:
    """Normalized camera PTZ commands. A zoom command does not prove an optical lens."""

    pan: bool = False
    tilt: bool = False
    zoom: bool = False
    focus: bool = False
    presets: tuple[str, ...] = ()

    @property
    def directional(self) -> bool:
        """Return whether the initial directional presentation is usable."""
        return self.pan or self.tilt

    def supports(self, direction: PtzDirection) -> bool:
        """Check the capability for a movement direction."""
        match direction:
            case "focus_in" | "focus_out":
                return self.focus
            case "zoom_in" | "zoom_out":
                return self.zoom
            case "left" | "right":
                return self.pan
            case "up" | "down":
                return self.tilt


class PtzProvider(Protocol):
    """One provider's normalized PTZ operations."""

    async def async_capabilities(
        self, hass: HomeAssistant, entity_id: str
    ) -> PtzCapabilities:
        """Return truthful capabilities for one camera."""

    async def async_start(
        self,
        hass: HomeAssistant,
        entity_id: str,
        direction: PtzDirection,
        context: Context,
    ) -> None:
        """Start or perform one directional movement."""

    async def async_stop(
        self, hass: HomeAssistant, entity_id: str, context: Context
    ) -> None:
        """Stop movement when the selected HA surface supports it."""

    async def async_recall_preset(
        self,
        hass: HomeAssistant,
        entity_id: str,
        preset: str,
        context: Context,
    ) -> None:
        """Recall one provider-reported preset without owning a stop lifecycle."""
