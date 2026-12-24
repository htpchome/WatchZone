"""Tests for the CameraOptics config flow."""

import pytest
from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType, UnknownHandler
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.camera_optics.const import (
    CONF_DIAGNOSTIC_LOGGING,
    CONF_WEBRTC_CANDIDATES,
    CONF_WEBRTC_LAN_HOST,
    CONFIG_ENTRY_VERSION,
    DOMAIN,
    NAME,
)


async def test_user_flow_creates_single_entry(hass: HomeAssistant) -> None:
    """The user flow creates the mandatory application entry."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], user_input={}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == NAME
    assert result["data"] == {}
    entry = result["result"]
    assert entry.version == CONFIG_ENTRY_VERSION
    assert not entry.subentries


async def test_user_flow_rejects_second_entry(hass: HomeAssistant) -> None:
    """CameraOptics has one primary config entry."""
    MockConfigEntry(domain=DOMAIN, data={}).add_to_hass(hass)

    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "single_instance_allowed"


async def test_options_flow_enables_volatile_diagnostic_logging(
    hass: HomeAssistant,
) -> None:
    """Integration options expose one backend diagnostic logging switch."""
    entry = MockConfigEntry(domain=DOMAIN, data={}, options={"future_option": True})
    entry.add_to_hass(hass)

    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "init"

    result = await hass.config_entries.options.async_configure(
        result["flow_id"],
        user_input={CONF_DIAGNOSTIC_LOGGING: True},
    )

    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options == {
        "future_option": True,
        CONF_DIAGNOSTIC_LOGGING: True,
    }


async def test_preload_child_cannot_be_added(hass: HomeAssistant) -> None:
    """The old action cannot advertise or recreate a duplicate settings UI."""
    entry = MockConfigEntry(domain=DOMAIN, data={}, version=CONFIG_ENTRY_VERSION)
    entry.add_to_hass(hass)
    with pytest.raises(UnknownHandler, match="does not support subentry"):
        await hass.config_entries.subentries.async_init(
            (entry.entry_id, "camera_preload"),
            context={"source": config_entries.SOURCE_USER},
        )
    assert not entry.subentries


async def test_options_flow_rejects_invalid_candidates_and_migrates_the_old_host(
    hass: HomeAssistant,
) -> None:
    """Keep the saved list on errors and replace the legacy option on save."""
    entry = MockConfigEntry(
        domain=DOMAIN, data={}, options={CONF_WEBRTC_LAN_HOST: "192.168.50.10"}
    )
    entry.add_to_hass(hass)
    result = await hass.config_entries.options.async_init(entry.entry_id)

    result = await hass.config_entries.options.async_configure(
        result["flow_id"],
        user_input={CONF_WEBRTC_CANDIDATES: ["192.168.50.10", "192.168.50.10:18555"]},
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {CONF_WEBRTC_CANDIDATES: "invalid_webrtc_candidates"}
    assert entry.options[CONF_WEBRTC_LAN_HOST] == "192.168.50.10"
    result = await hass.config_entries.options.async_configure(
        result["flow_id"],
        user_input={
            CONF_WEBRTC_CANDIDATES: [
                " 192.168.50.10 ",
                "",
                "100.64.0.10",
                "192.168.50.10",
            ]
        },
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options[CONF_WEBRTC_CANDIDATES] == ["192.168.50.10", "100.64.0.10"]
    assert CONF_WEBRTC_LAN_HOST not in entry.options

    result = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], user_input={CONF_WEBRTC_CANDIDATES: []}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert CONF_WEBRTC_CANDIDATES not in entry.options
