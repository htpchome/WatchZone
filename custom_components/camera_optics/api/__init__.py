"""CameraOptics Home Assistant API adapters."""

import logging
from typing import Any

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
    entity_id: str | None = None,
) -> None:
    """Translate one feature failure into a stable client-safe response."""
    if isinstance(error, ClientVisibleError):
        connection.send_error(message_id, code, str(error))
        return
    context = f" ({entity_id})" if entity_id else ""
    _LOGGER.warning(
        "%s%s failed: %s", operation, context, sanitize_diagnostic_message(str(error))
    )
    connection.send_error(message_id, code, public_message)


def runtime_from_hass(hass: HomeAssistant) -> CameraOpticsRuntime:
    """Return the configured runtime or report a useful API failure."""
    runtime = hass.data.get(DOMAIN, {}).get(DATA_RUNTIME)
    if not isinstance(runtime, CameraOpticsRuntime):
        raise HomeAssistantError(f"{NAME} is not configured")
    return runtime


def record_api_success(hass: HomeAssistant, msg: dict[str, Any]) -> None:
    """Record successful operations without inspecting or retaining their payloads."""
    runtime = hass.data.get(DOMAIN, {}).get(DATA_RUNTIME)
    if not isinstance(runtime, CameraOpticsRuntime) or not runtime.backend_log.enabled:
        return
    operation = msg["type"].removeprefix(f"{DOMAIN}/")
    camera = msg.get("entity_id")
    context = f" · {camera}" if isinstance(camera, str) else ""
    runtime.backend_log.record(
        logging.INFO,
        f"backend.{operation.split('/')[0]}",
        operation.replace("/", "_"),
        f"Completed {operation.replace('/', ' / ')}{context}",
    )
