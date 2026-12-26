"""Runtime state for a configured CameraOptics entry."""

import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from .backend_log import BackendDiagnosticLog
from .features.activity_updates import ActivityUpdatesService
from .features.camera_groups import CameraGroupsService
from .features.camera_runtime import CameraRuntimeService
from .features.camera_snapshots import CameraSnapshots
from .features.cases import CasesService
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

_LOGGER = logging.getLogger(__name__)


@dataclass(slots=True)
class CameraOpticsRuntime:
    """Runtime state owned by one CameraOptics config entry."""

    entry_id: str
    backend_log: BackendDiagnosticLog
    activity_updates: ActivityUpdatesService
    camera_runtime: CameraRuntimeService
    camera_snapshots: CameraSnapshots
    cases: CasesService
    camera_groups: CameraGroupsService
    hls_prewarm: HlsPrewarmService
    close_live_relay: Callable[[], Awaitable[None]]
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
        fatal_error: BaseException | None = None
        services = (
            ("activity updates", self.activity_updates.async_close),
            ("camera runtime", self.camera_runtime.async_close),
            ("camera snapshots", self.camera_snapshots.async_close),
            ("cases", self.cases.async_close),
            ("HLS pre-warming", self.hls_prewarm.async_close),
            ("live signaling", self.live_signaling.async_close),
            ("camera live relay", self.close_live_relay),
            ("PTZ", self.ptz.async_close),
            ("recordings", self.recordings.async_close),
            ("recorded media", self.recorded_media.async_close),
            ("events", self.events.async_close),
            ("exports", self.exports.async_close),
            ("reviews", self.reviews.async_close),
        )

        try:
            for service_name, async_close in services:
                try:
                    await async_close()
                except Exception as err:
                    _LOGGER.error(
                        "Unable to close %s service (%s)",
                        service_name,
                        type(err).__name__,
                    )
                except BaseException as err:
                    fatal_error = fatal_error or err
        finally:
            self.backend_log.close()

        if fatal_error is not None:
            raise fatal_error
