import type { ActiveCameraSession } from "../core/camera-session";
import type { PTZ_TAG } from "../core/constants";
import type { CameraPlaybackContext } from "./camera-playback-context";

export type ActiveCameraSessionListener = (
  session: ActiveCameraSession | undefined,
) => void;

export interface CameraOverlayAction {
  readonly action: typeof PTZ_TAG;
  readonly active: boolean;
  readonly keepVisible: boolean;
  readonly icon: "ptz";
  readonly label: string;
  readonly entityId: string;
  readonly activate: () => void;
}

/** Card-scoped interaction contract shared by camera-capability modules. */
export class CameraSessionContext {
  private readonly _listeners = new Set<ActiveCameraSessionListener>();
  private readonly _overlayActions = new Map<object, CameraOverlayAction>();
  private readonly _overlayActionListeners = new Set<() => void>();
  private _owner?: object;
  private _session?: ActiveCameraSession;
  public recordingPlayback?: CameraPlaybackContext;

  public overlayActions(
    entityId: string | undefined,
  ): readonly CameraOverlayAction[] {
    return [...this._overlayActions.values()].filter(
      (action) => action.entityId === entityId,
    );
  }

  public setOverlayAction(
    owner: object,
    action: CameraOverlayAction | undefined,
  ): void {
    const previous = this._overlayActions.get(owner);
    if (
      previous === action ||
      (previous &&
        action &&
        previous.entityId === action.entityId &&
        previous.action === action.action &&
        previous.active === action.active &&
        previous.label === action.label &&
        previous.icon === action.icon &&
        previous.keepVisible === action.keepVisible &&
        previous.activate === action.activate)
    )
      return;
    if (action) this._overlayActions.set(owner, action);
    else if (!this._overlayActions.delete(owner)) return;
    for (const listener of this._overlayActionListeners) listener();
  }

  public subscribeOverlayActions(listener: () => void): () => void {
    this._overlayActionListeners.add(listener);
    return () => this._overlayActionListeners.delete(listener);
  }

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
