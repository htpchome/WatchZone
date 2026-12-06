"""Config flow for CameraOptics."""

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
)

from .const import (
    CONF_DIAGNOSTIC_LOGGING,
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
    """Configure bounded integration-wide diagnostics."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Configure volatile backend diagnostic capture."""
        if user_input is not None:
            return self.async_create_entry(
                title="",
                data={**self.config_entry.options, **user_input},
            )

        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_DIAGNOSTIC_LOGGING,
                        default=self.config_entry.options.get(
                            CONF_DIAGNOSTIC_LOGGING,
                            DEFAULT_DIAGNOSTIC_LOGGING,
                        ),
                    ): BooleanSelector()
                }
            ),
        )
