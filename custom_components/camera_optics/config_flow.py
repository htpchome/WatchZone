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
    TextSelector,
    TextSelectorConfig,
)

from .const import (
    CONF_DIAGNOSTIC_LOGGING,
    CONF_WEBRTC_CANDIDATES,
    CONFIG_ENTRY_VERSION,
    DEFAULT_DIAGNOSTIC_LOGGING,
    DOMAIN,
    NAME,
)
from .features.administration import webrtc_candidates, with_webrtc_candidates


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
        """Configure diagnostic capture and optional WebRTC candidates."""
        errors: dict[str, str] = {}
        candidate_values = webrtc_candidates(self.config_entry)
        if user_input is not None:
            candidate_values = user_input.get(CONF_WEBRTC_CANDIDATES, candidate_values)
            try:
                options = with_webrtc_candidates(
                    {**self.config_entry.options, **user_input}, candidate_values
                )
            except ValueError:
                errors[CONF_WEBRTC_CANDIDATES] = "invalid_webrtc_candidates"
            else:
                return self.async_create_entry(title="", data=options)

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
                        CONF_WEBRTC_CANDIDATES,
                        default=candidate_values,
                    ): TextSelector(TextSelectorConfig(multiple=True)),
                }
            ),
        )
