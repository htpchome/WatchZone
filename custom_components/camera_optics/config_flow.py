"""Config flow for CameraOptics."""

from ipaddress import IPv4Address
from typing import Any, override

import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
from homeassistant.helpers.selector import (
    BooleanSelector,
    TextSelector,
)

from .const import (
    CONF_DIAGNOSTIC_LOGGING,
    CONF_WEBRTC_LAN_HOST,
    CONFIG_ENTRY_VERSION,
    DEFAULT_DIAGNOSTIC_LOGGING,
    DOMAIN,
    NAME,
)


class CameraOpticsConfigFlow(ConfigFlow, domain=DOMAIN):
    """Create the single CameraOptics application entry."""

    VERSION = CONFIG_ENTRY_VERSION

    @staticmethod
    @callback
    @override
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Return the integration-wide runtime options flow."""
        return CameraOpticsOptionsFlow()

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Handle setup started from Devices & services."""
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")

        if user_input is not None:
            return self.async_create_entry(
                title=NAME,
                data={},
            )

        return self.async_show_form(step_id="user", data_schema=vol.Schema({}))


class CameraOpticsOptionsFlow(OptionsFlow):
    """Configure integration-wide options."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Configure diagnostic capture and the optional WebRTC LAN endpoint."""
        errors: dict[str, str] = {}
        if user_input is not None:
            lan_host = user_input.get(CONF_WEBRTC_LAN_HOST, "").strip()
            if lan_host:
                try:
                    address = IPv4Address(lan_host)
                    if (
                        address.is_loopback
                        or address.is_unspecified
                        or address.is_multicast
                    ):
                        raise ValueError
                    lan_host = str(address)
                except ValueError:
                    errors[CONF_WEBRTC_LAN_HOST] = "invalid_webrtc_lan_host"
            if not errors:
                options = {**self.config_entry.options, **user_input}
                if lan_host:
                    options[CONF_WEBRTC_LAN_HOST] = lan_host
                else:
                    options.pop(CONF_WEBRTC_LAN_HOST, None)
                return self.async_create_entry(
                    title="",
                    data=options,
                )

        values = self.config_entry.options if user_input is None else user_input
        return self.async_show_form(
            step_id="init",
            errors=errors,
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_DIAGNOSTIC_LOGGING,
                        default=values.get(
                            CONF_DIAGNOSTIC_LOGGING,
                            DEFAULT_DIAGNOSTIC_LOGGING,
                        ),
                    ): BooleanSelector(),
                    vol.Optional(
                        CONF_WEBRTC_LAN_HOST,
                        default=values.get(CONF_WEBRTC_LAN_HOST, ""),
                    ): TextSelector(),
                }
            ),
        )
