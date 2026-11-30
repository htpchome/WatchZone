import type { RecordedMediaPlayerType } from "../../core/config";

export { RecordedVideoViewer } from "./recorded-video-viewer";

/** Warms only the configured modal shells; media engines remain demand-loaded. */
export async function preloadRecordedMediaPresentationShells(
  playerType: RecordedMediaPlayerType,
): Promise<void> {
  if (playerType === "bottom_drawer") {
    await import("./bottom-drawer");
    return;
  }
  await Promise.all([
    import("./event-media-dialog"),
    import("./export-media-dialog"),
    import("./recording-media-dialog"),
    import("./review-media-dialog"),
  ]);
}
