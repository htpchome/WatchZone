"""Tests for the public backend provider-extension contract."""

from types import SimpleNamespace

import pytest

from custom_components.camera_optics.extensions import (
    EXTENSION_API_VERSION,
    ProviderExtension,
    ProviderRegistry,
    RecordingTimelineQuery,
    RecordingTimelineWindow,
)
from custom_components.camera_optics.features.live_connection import (
    LiveConnectionService,
)
from custom_components.camera_optics.providers.live_connection import (
    LiveSourceDescriptor,
    LiveSourceOption,
)


def test_provider_capabilities_are_resolved_and_cleanly_unregistered() -> None:
    """Eagerly registered capabilities resolve and cleanup removes every platform."""
    provider = SimpleNamespace()
    registry = ProviderRegistry()

    unregister = registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="external-provider",
            entity_platforms=frozenset({"external_camera", "external_doorbell"}),
            camera_runtime=provider,
            camera_runtime_poll_interval=2.0,
            recorded_media=provider,
        )
    )

    assert registry.camera_runtime("external_camera") is provider
    assert registry.camera_runtime("external_doorbell") is provider
    assert registry.camera_runtime_poll_interval("external_camera") == 2.0
    assert registry.recorded_media("external_camera") is provider

    unregister()
    unregister()
    assert registry.camera_runtime("external_camera") is None
    assert registry.camera_runtime("external_doorbell") is None
    assert registry.recorded_media("external_camera") is None


def test_timeline_provider_contract_is_public_and_versioned() -> None:
    """Companion providers consume normalized timeline models publicly."""
    assert EXTENSION_API_VERSION == 16
    query = RecordingTimelineQuery(1000, 5000, 10, 3000)
    assert query.preview_time == 3000
    window = RecordingTimelineWindow("unavailable", "unavailable", (), ())
    assert window.motion == ()
    assert window.previews == ()


def test_provider_registry_rejects_incompatible_or_conflicting_extensions() -> None:
    """An add-on cannot silently replace a core or newer contract."""
    registry = ProviderRegistry()
    registry.register(
        ProviderExtension(
            api_version=EXTENSION_API_VERSION,
            provider_id="first",
            entity_platforms=frozenset({"shared"}),
        )
    )

    for incompatible_version in (EXTENSION_API_VERSION - 1, EXTENSION_API_VERSION + 1):
        with pytest.raises(ValueError, match="Unsupported provider extension API"):
            registry.register(
                ProviderExtension(
                    api_version=incompatible_version,
                    provider_id="incompatible",
                    entity_platforms=frozenset({"incompatible"}),
                )
            )
    with pytest.raises(ValueError, match="Entity platform already registered"):
        registry.register(
            ProviderExtension(
                api_version=EXTENSION_API_VERSION,
                provider_id="second",
                entity_platforms=frozenset({"shared"}),
            )
        )


@pytest.mark.asyncio
async def test_live_connection_service_preserves_explicit_provider_choice() -> None:
    """An explicit connection never falls through to another provider."""

    class ConnectionProvider:
        def __init__(self, provider_id: str) -> None:
            self.provider_id = provider_id
            self.sources: list[str] = []
            self.talk: list[str] = []

        async def async_resolve_source(
            self, hass: object, entity_id: str, source_key: str | None = None
        ) -> LiveSourceDescriptor:
            del hass, source_key
            self.sources.append(entity_id)
            return LiveSourceDescriptor(
                id=f"{self.provider_id}:{entity_id}",
                type=self.provider_id,
            )

        async def async_list_sources(
            self, hass: object, entity_id: str
        ) -> tuple[LiveSourceOption, ...]:
            del hass, entity_id
            return ()

        async def async_talk_capability(self, hass: object, entity_id: str) -> bool:
            del hass
            self.talk.append(entity_id)
            return self.provider_id == "frigate_go2rtc"

    home_assistant = ConnectionProvider("home_assistant")
    frigate = ConnectionProvider("frigate_go2rtc")
    registry = ProviderRegistry()
    for provider in (home_assistant, frigate):
        registry.register(
            ProviderExtension(
                api_version=EXTENSION_API_VERSION,
                provider_id=provider.provider_id,
                entity_platforms=frozenset(),
                live_source=provider,
                talk_capability=provider,
            )
        )
    service = LiveConnectionService(object(), registry)  # type: ignore[arg-type]

    source = await service.async_resolve_source("home_assistant", "camera.front")
    supported = await service.async_talk_capability("home_assistant", "camera.front")

    assert source.type == "home_assistant"
    assert supported is False
    assert home_assistant.sources == ["camera.front"]
    assert home_assistant.talk == ["camera.front"]
    assert frigate.sources == []
    assert frigate.talk == []
