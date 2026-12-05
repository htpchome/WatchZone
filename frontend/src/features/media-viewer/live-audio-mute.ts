import { getMediaSessionManager } from "../../core/media-session-manager";

/** Temporary recorded-view safety; explicit camera mute preference stays intact. */
export function muteLiveForRecordedPlayback(owner: object): () => void {
  const manager = getMediaSessionManager();
  manager.acquireForcedMute(owner);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    manager.releaseForcedMute(owner);
  };
}
