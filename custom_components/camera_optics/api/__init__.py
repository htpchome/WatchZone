"""CameraOptics Home Assistant API adapters."""

import logging

from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ..backend_log import sanitize_diagnostic_message
from ..const import DATA_RUNTIME, DOMAIN, NAME
from ..runtime import CameraOpticsRuntime

_LOGGER = logging.getLogger(__name__)


class ClientVisibleError(HomeAssistantError):
    """An API-boundary error whose message is safe to return to the client."""


def send_api_error(
    connection: ActiveConnection,
    message_id: int,
    code: str,
    public_message: str,
    error: Exception,
    *,
    operation: str,
) -> None:
    """Translate one feature failure into a stable client-safe response."""
    if isinstance(error, ClientVisibleError):
        connection.send_error(message_id, code, str(error))
        return
    _LOGGER.warning(
        "%s failed: %s", operation, sanitize_diagnostic_message(str(error))
    )
    connection.send_error(message_id, code, public_message)


def runtime_from_hass(hass: HomeAssistant) -> CameraOpticsRuntime:
    """Return the configured runtime or report a useful API failure."""
    runtime = hass.data.get(DOMAIN, {}).get(DATA_RUNTIME)
    if not isinstance(runtime, CameraOpticsRuntime):
        raise HomeAssistantError(f"{NAME} is not configured")
    return runtime
