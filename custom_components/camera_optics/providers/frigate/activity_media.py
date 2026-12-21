"""Resolve authenticated Frigate review and event assets."""

from collections import OrderedDict
from collections.abc import Mapping
from time import monotonic

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from ..media import RecordedMediaResource
from .http import async_request_json, build_url
from .source import async_resolve_source

_REVIEW_ASSETS = {"review-thumbnail.webp", "review-preview.gif"}
_EVENT_IMAGES = {
    "event-thumbnail.jpg": "thumbnail.jpg",
    "event-snapshot.jpg": "snapshot.jpg",
    "event-annotated.jpg": "snapshot.jpg",
}


class FrigateActivityMediaProvider:
    """Resolve assets only after matching the item's owning camera."""

    def __init__(self) -> None:
        self._ownership: OrderedDict[tuple[str, str, str, str], float] = OrderedDict()

    async def async_resolve_activity_media(
        self, hass: HomeAssistant, entity_id: str, item_id: str, asset: str
    ) -> RecordedMediaResource:
        source = await async_resolve_source(hass, entity_id)
        kind = "review" if asset in _REVIEW_ASSETS else "events"
        identity = (source.config_entry.entry_id, source.camera_name, kind, item_id)
        now = monotonic()
        if self._ownership.get(identity, 0) <= now:
            item = await async_request_json(
                hass, source, "GET", f"api/{kind}/{item_id}"
            )
            if (
                not isinstance(item, Mapping)
                or item.get("camera") != source.camera_name
            ):
                raise HomeAssistantError("Activity does not belong to this camera")
            self._ownership[identity] = now + 300
            self._ownership.move_to_end(identity)
            if len(self._ownership) > 1024:
                self._ownership.popitem(last=False)

        params = {}
        if asset == "review-thumbnail.webp":
            path = f"clips/review/thumb-{source.camera_name}-{item_id}.webp"
            content_type = "image/webp"
        elif asset == "review-preview.gif":
            path = f"api/review/{item_id}/preview"
            content_type = "image/gif"
        elif asset in _EVENT_IMAGES:
            path = f"api/events/{item_id}/{_EVENT_IMAGES[asset]}"
            content_type = "image/jpeg"
            if asset == "event-annotated.jpg":
                params = {"bbox": "1", "crop": "0"}
        elif asset == "event.mp4":
            path = f"api/events/{item_id}/clip.mp4"
            content_type = "video/mp4"
        else:
            path = f"vod/event/{item_id}/{asset}"
            content_type = {
                "m3u8": "application/vnd.apple.mpegurl",
                "ts": "video/mp2t",
            }.get(asset.rsplit(".", 1)[-1], "video/mp4")
        return RecordedMediaResource(
            url=str(build_url(source.base_url, path).with_query(params)),
            headers=await source.client.get_auth_headers(),
            content_type=content_type,
            filename=asset,
            verify_ssl=source.client.validate_ssl,
        )


activity_media = FrigateActivityMediaProvider()
