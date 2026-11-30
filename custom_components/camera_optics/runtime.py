"""Runtime state for a configured CameraOptics entry."""

from dataclasses import dataclass

from .backend_log import BackendDiagnosticLog
from .features.activity_updates import ActivityUpdatesService
from .features.camera_runtime import CameraRuntimeService
from .features.events import EventsService
from .features.exports import ExportsService
from .features.hls_prewarm import HlsPrewarmService
from .features.layouts import StageDesignStore
from .features.live import LiveSignalingService
from .features.live_connection import LiveConnectionService
from .features.ptz import PtzService
from .features.recorded_media import RecordedMediaService
from .features.recordings import RecordingsService
from .features.reviews import ReviewsService
from .features.system_info import SystemInfoService


@dataclass(slots=True)
class CameraOpticsRuntime:
    """Runtime state owned by one CameraOptics config entry."""

    entry_id: str
    backend_log: BackendDiagnosticLog
    activity_updates: ActivityUpdatesService
    camera_runtime: CameraRuntimeService
    hls_prewarm: HlsPrewarmService
    live_signaling: LiveSignalingService
    live_connection: LiveConnectionService
    stage_designs: StageDesignStore
    ptz: PtzService
    recordings: RecordingsService
    recorded_media: RecordedMediaService
    events: EventsService
    exports: ExportsService
    reviews: ReviewsService
    system_info: SystemInfoService

    async def async_close(self) -> None:
        """Release integration-owned runtime resources."""
        try:
            await self.activity_updates.async_close()
            await self.camera_runtime.async_close()
            await self.hls_prewarm.async_close()
            await self.live_signaling.async_close()
            await self.ptz.async_close()
            await self.recordings.async_close()
            await self.recorded_media.async_close()
            await self.events.async_close()
            await self.exports.async_close()
            await self.reviews.async_close()
        finally:
            self.backend_log.close()
