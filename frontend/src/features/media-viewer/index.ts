import type { RecordedMediaPlayerType } from "../../core/config";

export { RecordedVideoViewer } from "./recorded-video-viewer";

/** The timeline presentation is loaded only by an explicit recording action. */
export async function loadRecordingHistoryPresentation(): Promise<void> {
  await import("./recording-history");
}

/** Warms only the configured modal shells; media engines remain demand-loaded. */
export async function preloadRecordedMediaPresentationShells(
  playerType: RecordedMediaPlayerType,
): Promise<void> {
  if (playerType === "bottom_drawer") {
    await import("./bottom-drawer");
    return;
  }
  if (playerType === "video_overlay") {
    await import("./video-overlay");
    return;
  }
  await Promise.all([
    import("./event-media-dialog"),
    import("./export-media-dialog"),
    import("./recording-media-dialog"),
    import("./review-media-dialog"),
  ]);
}

export type { RecordingStage } from "./recording-stage/recording-stage";

/** Finite media is loaded only when Camera receives recorded presentation intent. */
export async function loadRecordingStagePresentation(): Promise<void> {
  await import("./recording-stage/recording-stage");
}

/** Loads the shared simple recording activity list without a Timeline presentation. */
export async function loadRecordingDayListPresentation(): Promise<void> {
  await import("./recording-history/day-list");
}

export type { RecordingDayList } from "./recording-history/day-list";
