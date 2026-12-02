import type { LiveConnectionType } from "../core/config";

export interface RetainedCameraAudio {
  readonly stream: MediaStream;
  release(): void;
}

export interface ActiveCameraControls {
  readonly airPlaySupported: boolean;
  readonly castSupported: boolean;
  readonly fullscreenActive: boolean;
  readonly fullscreenSupported: boolean;
  readonly pictureInPictureActive: boolean;
  readonly pictureInPictureSupported: boolean;
  readonly snapshotAvailable: boolean;
  readonly snapshotPending: boolean;
  readonly suspendPending: boolean;
  readonly suspendSupported: boolean;
  readonly suspended: boolean;
  /** Effective slider value: zero while muted, otherwise the user volume. */
  readonly volume: number;
  promptCast(): Promise<void>;
  setSuspended(suspended: boolean, resumeAfterSeconds?: number): Promise<void>;
  setVolume(volume: number): void;
  showAirPlayPicker(): void;
  takeSnapshot(): Promise<void>;
  toggleFullscreen(): Promise<void>;
  togglePictureInPicture(): Promise<void>;
}

export interface ActiveCameraSession {
  readonly available: boolean;
  readonly connection: LiveConnectionType;
  readonly controls?: ActiveCameraControls;
  readonly entityId: string;
  readonly incomingStream?: MediaStream;
  readonly label?: string;
  readonly lightEntityIds?: readonly string[];
  readonly muted: boolean;
  readonly overlayVisible: boolean;
  /** Stable identity for the presentation that owns overlay interaction. */
  readonly overlayOwner?: object;
  holdOverlay(): () => void;
  retainIncomingAudio?(): RetainedCameraAudio | undefined;
  revealOverlay(): void;
  setMuted(muted: boolean): void;
  setTalkAudioActive(active: boolean): void;
  zoomDisplay?(direction: "in" | "out"): void;
}

export type ActiveCameraSessionListener = (
  session: ActiveCameraSession | undefined,
) => void;

/** Card-scoped interaction contract shared by camera-capability modules. */
export class CameraSessionContext {
  private readonly _listeners = new Set<ActiveCameraSessionListener>();
  private _owner?: object;
  private _session?: ActiveCameraSession;

  public get session(): ActiveCameraSession | undefined {
    return this._session;
  }

  public publish(owner: object, session: ActiveCameraSession): void {
    this._owner = owner;
    this._session = session;
    for (const listener of this._listeners) listener(session);
  }

  public clear(owner: object): void {
    if (this._owner !== owner) return;
    this._owner = undefined;
    this._session = undefined;
    for (const listener of this._listeners) listener(undefined);
  }

  public subscribe(listener: ActiveCameraSessionListener): () => void {
    this._listeners.add(listener);
    listener(this._session);
    return () => this._listeners.delete(listener);
  }
}
