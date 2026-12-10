import type { RecordingStagePlayback } from "../core/recording-history";

type PlaybackListener = (state: RecordingStagePlayback | undefined) => void;

/** Card-scoped recorded presentation intent; Camera retains its live ownership. */
export class CameraPlaybackContext {
  private readonly _positions = new Map<
    string,
    { readonly entityId: string; readonly timestamp: number }
  >();

  public rememberPosition(
    targetModuleId: string,
    entityId: string,
    timestamp: number,
  ): void {
    this._positions.set(targetModuleId, { entityId, timestamp });
  }

  public position(
    targetModuleId: string,
  ): { readonly entityId: string; readonly timestamp: number } | undefined {
    return this._positions.get(targetModuleId);
  }

  public clearPosition(targetModuleId: string): void {
    this._positions.delete(targetModuleId);
  }

  private readonly _registrations = new Map<
    string,
    { readonly owner: object; readonly listener: PlaybackListener }
  >();
  private readonly _playback = new Map<
    string,
    { readonly owner: object; readonly state: RecordingStagePlayback }
  >();

  public register(
    entityId: string,
    owner: object,
    listener: PlaybackListener,
  ): void {
    const previous = this._registrations.get(entityId);
    if (previous?.owner === owner && previous.listener === listener) return;
    previous?.listener(undefined);
    this._registrations.set(entityId, { owner, listener });
    listener(this._playback.get(entityId)?.state);
  }

  public clearRegistration(entityId: string, owner: object): void {
    const registration = this._registrations.get(entityId);
    if (registration?.owner !== owner) return;
    this._registrations.delete(entityId);
    registration.listener(undefined);
  }

  public present(
    entityId: string,
    owner: object,
    state: RecordingStagePlayback | undefined,
  ): void {
    const previous = this._playback.get(entityId);
    if (previous?.owner === owner && previous.state === state) return;
    if (state) this._playback.set(entityId, { owner, state });
    else {
      if (this._playback.get(entityId)?.owner !== owner) return;
      this._playback.delete(entityId);
    }
    this._registrations.get(entityId)?.listener(state);
  }

  public release(owner: object): void {
    for (const [entityId, playback] of this._playback) {
      if (playback.owner === owner) this.present(entityId, owner, undefined);
    }
  }
}
