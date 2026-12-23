import {
  APP_ID,
  RECORDED_MEDIA_DIMENSIONS_EVENT,
  RECORDED_MEDIA_EXPORT_EVENT,
  RECORDED_MEDIA_NOTICE_EVENT,
  RECORDED_MEDIA_OPEN_EVENT,
} from "./constants";

export const RECORDED_MEDIA_PROGRESS_EVENT = `${APP_ID}-recorded-media-progress`;

export type RecordedMediaTransport = "file" | "hls";

export type RecordingQuality = "low" | "high";

export interface RecordedMediaSource {
  readonly archive_entity_id?: string;
  readonly archive_clip_id?: string;
  readonly quality?: RecordingQuality;
  readonly content_type: string;
  readonly remote_playback_only?: boolean;
  readonly transport: RecordedMediaTransport;
  readonly url: string;
}

export interface RecordedMediaDownload {
  readonly filename: string;
  readonly path: string;
}

export interface RecordedMediaMetadata {
  readonly camera: string;
  readonly classification?: "alert" | "detection";
  readonly duration?: number;
  readonly endTime?: number | null;
  readonly objects: readonly string[];
  readonly score?: number;
  readonly startTime: number;
  readonly zones: readonly string[];
}

export interface RecordedMediaVariant {
  readonly download?: RecordedMediaDownload;
  readonly id: string;
  readonly kind: "snapshot" | "video";
  readonly posterUrl?: string;
  readonly preferredTransport: RecordedMediaTransport;
  readonly sources: readonly RecordedMediaSource[];
}

export interface RecordedMediaActions {
  readonly exportReview?: () => void;
  readonly viewReview?: () => void;
  readonly variants?: Partial<
    Record<RecordedMediaVariant["kind"], RecordedMediaVariant>
  >;
}

export interface RecordedMediaDayHistory {
  readonly roundedCorners?: boolean;
  readonly shadows?: boolean;
  readonly entityId: string;
  readonly cameraLabel: string;
  readonly selectedDate: string;
  readonly view: "details" | "events";
  readonly selectedItemId?: string;
}

export interface RecordedMediaRequest {
  readonly playerOverride?: "bottom_drawer";
  readonly fallbackImageUrls?: readonly string[];
  readonly history?: RecordedMediaDayHistory;
  readonly initialTimestamp?: number;
  readonly onProgress?: (progress: RecordedMediaProgress) => void;
  readonly actions?: RecordedMediaActions;
  readonly id: string;
  readonly kind: "snapshot" | "video";
  readonly metadata?: RecordedMediaMetadata;
  readonly networkIsolation?: true;
  readonly presentation: "event" | "export" | "recording" | "review";
  readonly posterUrl?: string;
  readonly preferredTransport: RecordedMediaTransport;
  readonly sources: readonly RecordedMediaSource[];
  readonly title: string;
  readonly timeline?: RecordingTimeline;
}

export interface RecordedMediaProgress {
  readonly requestId: string;
  readonly entityId: string;
  readonly timestamp: number;
  readonly paused: boolean;
  readonly ready: boolean;
}

export function recordedMediaVariantRequest(
  request: RecordedMediaRequest,
  kind: RecordedMediaVariant["kind"],
): RecordedMediaRequest | undefined {
  const variant = request.actions?.variants?.[kind];
  if (!variant) return undefined;
  return {
    ...request,
    actions: request.actions,
    id: variant.id,
    kind: variant.kind,
    posterUrl: variant.posterUrl,
    preferredTransport: variant.preferredTransport,
    sources: variant.sources,
  };
}

export interface RecordingTimelineSpan {
  readonly endTime: number;
  readonly mediaOffset: number;
  readonly startTime: number;
}

export interface RecordingTimelineAvailabilitySpan {
  readonly endTime: number;
  readonly startTime: number;
}

export interface RecordingTimelineMarker {
  readonly classification: "alert" | "detection";
  readonly endTime: number;
  readonly id: string;
  readonly startTime: number;
  readonly thumbnailUrl: string;
}

export interface RecordingTimeline {
  readonly availableEndTime: number;
  readonly availableStartTime: number;
  readonly camera: string;
  readonly endTime: number;
  readonly entityId: string;
  readonly markers: readonly RecordingTimelineMarker[];
  readonly selectionEndTime: number;
  readonly selectionSpans: readonly RecordingTimelineAvailabilitySpan[];
  readonly selectionStartTime: number;
  readonly spans: readonly RecordingTimelineSpan[];
  readonly startTime: number;
}

export interface RecordedMediaInitialGeometry {
  readonly height: number;
  readonly width: number;
}

export interface RecordedMediaDimensions {
  readonly height: number;
  readonly width: number;
}

export interface RecordedMediaExportIntent {
  readonly camera: string;
  readonly endTime: number;
  readonly entityId: string;
  readonly name: string;
  readonly sourceId: string;
  readonly startTime: number;
}

export interface RecordedMediaNotice {
  readonly message: string;
  readonly severity: "error" | "success";
}

export function openRecordedMedia(
  target: EventTarget,
  request: RecordedMediaRequest,
): void {
  target.dispatchEvent(
    new CustomEvent<RecordedMediaRequest>(RECORDED_MEDIA_OPEN_EVENT, {
      bubbles: true,
      composed: true,
      detail: request,
    }),
  );
}

declare global {
  interface HTMLElementEventMap {
    [RECORDED_MEDIA_DIMENSIONS_EVENT]: CustomEvent<RecordedMediaDimensions>;
    [RECORDED_MEDIA_EXPORT_EVENT]: CustomEvent<RecordedMediaExportIntent>;
    [RECORDED_MEDIA_NOTICE_EVENT]: CustomEvent<RecordedMediaNotice>;
    [RECORDED_MEDIA_OPEN_EVENT]: CustomEvent<RecordedMediaRequest>;
  }
}

/** Card-owned geometry for a recorded presentation covering its live Camera. */
export interface RecordedMediaCameraAnchor extends HTMLElement {
  getActiveCameraStageRect(): DOMRectReadOnly | undefined;
  getActiveCameraStageAppearance?(): {
    readonly rounded?: boolean;
    readonly shadow?: "medium" | "none" | "small";
  };
  setActiveCameraStageSize(size: {
    readonly heightRatio: number;
    readonly resized: boolean;
  }): void;
}

/** Card-owned column boundary for a drawer beside the Activity panel. */
export interface RecordedMediaDrawerAnchor extends HTMLElement {
  getRecordedMediaDrawerAnchor?(): HTMLElement | null;
}
