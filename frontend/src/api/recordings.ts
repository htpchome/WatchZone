import type { HomeAssistantApi } from "../core/home-assistant";
import type {
  RecordedMediaSource,
  RecordedMediaTransport,
} from "../core/recorded-media";

export interface RecordingHour {
  readonly camera: string;
  readonly download_url: string;
  readonly duration: number;
  readonly end_time: number;
  readonly id: string;
  readonly markers: readonly RecordingMarker[];
  readonly playback_only?: boolean;
  readonly playback_sources: readonly RecordedMediaSource[];
  readonly preferred_transport: RecordedMediaTransport;
  readonly revision: string;
  readonly selection_end_time: number;
  readonly selection_spans: readonly RecordingAvailabilitySpan[];
  readonly selection_start_time: number;
  readonly spans: readonly RecordingSpan[];
  readonly start_time: number;
  readonly timeline_end_time: number;
  readonly timeline_start_time: number;
  /** Frontend scope metadata added when grouped camera results are merged. */
  readonly source_entity_id?: string;
  readonly group_position?: "A" | "B";
}

export interface RecordingAvailabilitySpan {
  readonly end_time: number;
  readonly start_time: number;
}

export interface RecordingSpan {
  readonly end_time: number;
  readonly media_offset: number;
  readonly start_time: number;
}

export interface RecordingMarker {
  readonly classification: "alert" | "detection";
  readonly end_time: number;
  readonly id: string;
  readonly start_time: number;
  readonly thumbnail_url: string;
}

export interface RecordingWindow {
  readonly days: readonly string[];
  readonly hours: readonly RecordingHour[];
}

export interface RecordingWindowOptions {
  readonly selectedDate: string;
  readonly timezone: string;
}

export interface RecordingMotionSample {
  readonly start_time: number;
  readonly end_time: number;
  readonly level: number;
}

export interface RecordingPreview {
  readonly id: string;
  readonly kind: "video" | "image";
  readonly start_time: number;
  readonly end_time: number;
  readonly url: string;
  readonly content_type: "video/mp4" | "image/webp";
}

export interface RecordingTimelineWindow {
  readonly motion_status: "ready" | "unavailable" | "error";
  readonly preview_status: "ready" | "unavailable" | "error";
  readonly motion: readonly RecordingMotionSample[];
  readonly previews: readonly RecordingPreview[];
}

export interface RecordingTimelineOptions {
  readonly startTime: number;
  readonly endTime: number;
  readonly scaleSeconds: number;
  readonly previewTime?: number;
}

/** Fetch only metadata; preview media is fetched when its frame is needed. */
export async function listRecordingTimeline(
  api: HomeAssistantApi,
  entityId: string,
  options: RecordingTimelineOptions,
): Promise<RecordingTimelineWindow> {
  return api.callWS<RecordingTimelineWindow>({
    type: "camera_optics/recordings/timeline",
    entity_id: entityId,
    start_time: options.startTime,
    end_time: options.endTime,
    scale_seconds: options.scaleSeconds,
    preview_time: options.previewTime ?? options.endTime,
  });
}

export async function listRecordings(
  api: HomeAssistantApi,
  entityId: string,
  options: RecordingWindowOptions,
): Promise<RecordingWindow> {
  return api.callWS<RecordingWindow>({
    type: "camera_optics/recordings/list",
    entity_id: entityId,
    selected_date: options.selectedDate,
    timezone: options.timezone,
  });
}

export interface RecordingSegmentMedia {
  readonly filename: string;
  readonly path: string;
  readonly playback_sources: readonly RecordedMediaSource[];
  readonly preferred_transport: RecordedMediaTransport;
}

export async function resolveRecordingSegment(
  api: HomeAssistantApi,
  entityId: string,
  startTime: number,
  endTime: number,
): Promise<RecordingSegmentMedia> {
  return api.callWS<RecordingSegmentMedia>({
    type: "camera_optics/recordings/segment",
    entity_id: entityId,
    start_time: startTime,
    end_time: endTime,
  });
}
