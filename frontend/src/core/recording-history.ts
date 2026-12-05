import { APP_ID } from "./constants";
import type { RecordingHour } from "../api/recordings";

export const RECORDING_HISTORY_TAG = `${APP_ID}-recording-history`;
export const RECORDING_HISTORY_CLOSE_EVENT = `${APP_ID}-recording-history-close`;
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

/** Presentation ownership only; the Camera owner retains transport and audio. */
export interface LivePresentationLease {
  readonly active: boolean;
  readonly ready: Promise<boolean>;
  transition(to: "source" | "target"): Promise<boolean>;
  release(): Promise<boolean>;
}

export interface RecordingHistoryLivePort {
  attach(host: HTMLElement): LivePresentationLease | undefined;
  subscribe?(listener: () => void): () => void;
}

export interface RecordingHistoryRequest {
  /** Public card boundary supplied by Stage composition, independent of viewport. */
  readonly anchor: HTMLElement;
  readonly binding: RecordingHistoryBinding;
  readonly initialTimestamp?: number;
  readonly initialView: Exclude<RecordingView, "hourly">;
  readonly livePort?: RecordingHistoryLivePort;
  readonly onPosition?: (entityId: string, timestamp: number) => void;
}

export type RecordingNavigationIntent =
  | { readonly kind: "view"; readonly view: RecordingView }
  | { readonly kind: "day"; readonly direction: -1 | 1 };
