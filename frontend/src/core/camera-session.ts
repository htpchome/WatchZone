import type { LiveConnectionType } from "./config";

export interface RetainedCameraAudio {
  readonly stream: MediaStream;
  release(): void;
}

/** Narrow camera capability surface shared with non-Stage document features. */
export interface ActiveCameraSession {
  readonly available: boolean;
  readonly companionFullscreen?: boolean;
  readonly connection: LiveConnectionType;
  readonly entityId: string;
  readonly incomingStream?: MediaStream;
  readonly label?: string;
  readonly lightEntityIds?: readonly string[];
  readonly muted: boolean;
  readonly overlayVisible: boolean;
  readonly recordedPlayback?: boolean;
  /** Stable identity for the presentation that owns overlay interaction. */
  readonly overlayOwner?: object;
  /** Geometry of the active Camera surface for attached capability drawers. */
  getViewportRect?(): DOMRectReadOnly;
  holdOverlay(): () => void;
  retainIncomingAudio?(): RetainedCameraAudio | undefined;
  revealOverlay(): void;
  setMuted(muted: boolean): void;
  setTalkAudioActive(active: boolean): void;
  zoomDisplay?(direction: "in" | "out"): void;
}
