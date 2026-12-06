import { APP_ID } from "./constants";
import type { RecordingHour, RecordingPreview } from "../api/recordings";
import type { RecordedMediaRequest } from "./recorded-media";
import type { ReviewItem } from "../api/reviews";

export const RECORDING_HISTORY_LIST_TAG = `${APP_ID}-recording-history-list`;
export const RECORDING_HISTORY_TAG = `${APP_ID}-recording-history`;
export const RECORDING_NAVIGATION_TAG = `${APP_ID}-recording-navigation`;
export const RECORDING_NAVIGATION_EVENT = `${APP_ID}-recording-navigation`;

export type RecordingView = "hourly" | "timeline" | "details" | "events";

/** The existing recording-day owner supplies this live, camera-scoped snapshot. */
export interface RecordingHistorySnapshot {
  readonly entityId: string;
  readonly cameraLabel: string;
  readonly selectedDate: string;
  readonly availableDates: readonly string[];
  readonly hours: readonly RecordingHour[];
  readonly loading: boolean;
}

export interface RecordingHistoryBinding {
  snapshot(): RecordingHistorySnapshot;
  subscribe(listener: () => void): () => void;
  selectDate(date: string): void;
}

/** Finite media presented inside Camera's existing stage; undefined returns Live. */
export interface RecordingStagePlayback {
  readonly request?: RecordedMediaRequest;
  readonly timestamp: number;
  readonly scrubbing: boolean;
  readonly preview?: RecordingPreview;
  readonly pending?: boolean;
  readonly onPreviewError?: () => void;
}

export interface RecordingHistoryRequest {
  readonly binding: RecordingHistoryBinding;
  readonly initialTimestamp?: number;
  readonly initialView: Exclude<RecordingView, "hourly">;
  readonly onPlayback: (state: RecordingStagePlayback | undefined) => void;
  readonly onPosition?: (entityId: string, timestamp: number) => void;
  readonly onReviews?: (reviews: readonly ReviewItem[]) => void;
}

export type RecordingNavigationIntent =
  | { readonly kind: "view"; readonly view: RecordingView }
  | { readonly kind: "day"; readonly direction: -1 | 1 };
