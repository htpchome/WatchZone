import type { ReactiveController, ReactiveControllerHost } from "lit";

import {
  setCameraSuspended,
  setCameraRecording,
  subscribeCameraRuntime,
  type CameraRuntimeSnapshot,
} from "../../api/camera-runtime";
import type {
  HomeAssistantApi,
  HomeAssistantConnection,
  HomeAssistantConnectionEventListener,
} from "../../core/home-assistant";

const CAMERA_RUNTIME_RESUBSCRIBE_DELAYS_MS = [
  250, 500, 1000, 2000, 4000, 8000, 16000,
] as const;

interface OwnedRecording {
  readonly api: HomeAssistantApi;
  readonly entityId: string;
  readonly recordingId: string;
}

interface RecordingCommand {
  readonly api: HomeAssistantApi;
  readonly entityId: string;
  readonly recording: boolean;
  releaseRequested: boolean;
}

export class CameraRuntimeController implements ReactiveController {
  private _api?: HomeAssistantApi;
  private _connected = false;
  private _entityId?: string;
  private _generation = 0;
  private _pending = false;
  private _recordingCommand?: RecordingCommand;
  private _ownedRecording?: OwnedRecording;
  private _retryAttempt = 0;
  private _retryTimer?: ReturnType<typeof setTimeout>;
  private _snapshot?: CameraRuntimeSnapshot;
  private _unsubscribe?: () => void;
  private _observedConnection?: HomeAssistantConnection;

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _onRecordingCleanupError?: (error: unknown) => void,
  ) {
    _host.addController(this);
  }

  public get pending(): boolean {
    return this._pending;
  }

  public get recordingPending(): boolean {
    return this._recordingCommand !== undefined;
  }

  public get snapshot(): CameraRuntimeSnapshot | undefined {
    return this._snapshot;
  }

  public configure(
    api: HomeAssistantApi | undefined,
    entityId: string | undefined,
  ): void {
    if (this._api?.identity === api?.identity && this._entityId === entityId)
      return;
    this._releaseRecording();
    this._unobserveConnection();
    this._clearRetry();
    this._api = api;
    this._entityId = entityId;
    this._snapshot = undefined;
    this._pending = false;
    this._observeConnection();
    this._resubscribe(true);
  }

  public async setSuspended(
    suspended: boolean,
    resumeAfterSeconds?: number,
  ): Promise<void> {
    if (!this._api || !this._entityId || this._pending) return;
    this._pending = true;
    this._host.requestUpdate();
    const generation = this._generation;
    try {
      const snapshot = await setCameraSuspended(
        this._api,
        this._entityId,
        suspended,
        resumeAfterSeconds,
      );
      if (generation === this._generation) this._snapshot = snapshot;
    } finally {
      if (generation === this._generation) {
        this._pending = false;
        this._host.requestUpdate();
      }
    }
  }

  public async setRecording(recording: boolean): Promise<void> {
    if (!this._api || !this._entityId || this._recordingCommand) return;
    const command: RecordingCommand = {
      api: this._api,
      entityId: this._entityId,
      recording,
      releaseRequested: false,
    };
    const owned = this._ownedRecording;
    this._recordingCommand = command;
    this._host.requestUpdate();
    const generation = this._generation;
    try {
      const snapshot = await setCameraRecording(
        command.api,
        command.entityId,
        recording,
      );
      if (recording && snapshot.recording_id) {
        const started: OwnedRecording = {
          api: command.api,
          entityId: command.entityId,
          recordingId: snapshot.recording_id,
        };
        if (command.releaseRequested) void this._stopOwnedRecording(started);
        else this._ownedRecording = started;
      } else if (!recording && this._ownedRecording === owned) {
        this._ownedRecording = undefined;
      }
      if (generation === this._generation) this._snapshot = snapshot;
    } catch (error) {
      if (!recording && command.releaseRequested && owned) {
        void this._stopOwnedRecording(owned);
      }
      throw error;
    } finally {
      if (this._recordingCommand === command) {
        this._recordingCommand = undefined;
        this._host.requestUpdate();
      }
    }
  }

  private _releaseRecording(): void {
    const command = this._recordingCommand;
    if (command) {
      command.releaseRequested = true;
      this._recordingCommand = undefined;
    }
    const owned = this._ownedRecording;
    this._ownedRecording = undefined;
    // An explicit stop already in flight owns this release until it settles.
    if (owned && (!command || command.recording)) {
      void this._stopOwnedRecording(owned);
    }
  }

  private async _stopOwnedRecording(owned: OwnedRecording): Promise<void> {
    try {
      await setCameraRecording(
        owned.api,
        owned.entityId,
        false,
        owned.recordingId,
      );
    } catch (error) {
      this._onRecordingCleanupError?.(error);
    }
  }

  public hostConnected(): void {
    this._connected = true;
    this._observeConnection();
    this._resubscribe(true);
  }

  public hostDisconnected(): void {
    this._connected = false;
    this._unobserveConnection();
    this._clearRetry();
    this._generation += 1;
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    queueMicrotask(() => {
      if (!this._connected) this._releaseRecording();
    });
  }

  private readonly _handleConnectionDisconnected: HomeAssistantConnectionEventListener =
    () => {
      this._clearRetry();
      this._generation += 1;
      this._unsubscribe = undefined;
      if (this._pending) {
        this._pending = false;
        this._host.requestUpdate();
      }
    };

  private readonly _handleConnectionReady: HomeAssistantConnectionEventListener =
    () => {
      this._resubscribe(true);
    };

  private _observeConnection(): void {
    const connection = this._api?.identity;
    if (
      !this._connected ||
      !connection ||
      this._observedConnection === connection ||
      !connection.addEventListener ||
      !connection.removeEventListener
    ) {
      return;
    }
    this._unobserveConnection();
    connection.addEventListener(
      "disconnected",
      this._handleConnectionDisconnected,
    );
    connection.addEventListener("ready", this._handleConnectionReady);
    this._observedConnection = connection;
  }

  private _unobserveConnection(): void {
    const connection = this._observedConnection;
    if (!connection) return;
    connection.removeEventListener?.(
      "disconnected",
      this._handleConnectionDisconnected,
    );
    connection.removeEventListener?.("ready", this._handleConnectionReady);
    this._observedConnection = undefined;
  }

  private _clearRetry(resetAttempt = true): void {
    if (this._retryTimer !== undefined) {
      clearTimeout(this._retryTimer);
      this._retryTimer = undefined;
    }
    if (resetAttempt) this._retryAttempt = 0;
  }

  private _scheduleRetry(): void {
    if (
      !this._connected ||
      !this._api ||
      !this._entityId ||
      this._retryTimer !== undefined
    ) {
      return;
    }
    const delay = CAMERA_RUNTIME_RESUBSCRIBE_DELAYS_MS[this._retryAttempt];
    if (delay === undefined) return;
    this._retryAttempt += 1;
    this._retryTimer = setTimeout(() => {
      this._retryTimer = undefined;
      this._resubscribe(false);
    }, delay);
  }

  private _resubscribe(resetRetry = false): void {
    if (resetRetry) this._clearRetry();
    const generation = ++this._generation;
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    if (!this._connected || !this._api || !this._entityId) return;
    const entityId = this._entityId;
    let subscription: Promise<() => void>;
    try {
      subscription = subscribeCameraRuntime(this._api, entityId, (snapshot) => {
        if (generation !== this._generation || snapshot.entity_id !== entityId)
          return;
        this._clearRetry();
        this._snapshot = snapshot;
        this._host.requestUpdate();
      });
    } catch {
      if (generation === this._generation) this._scheduleRetry();
      return;
    }
    void Promise.resolve(subscription)
      .then((unsubscribe) => {
        if (typeof unsubscribe !== "function") return;
        if (generation !== this._generation) unsubscribe();
        else this._unsubscribe = unsubscribe;
      })
      .catch(() => {
        if (generation === this._generation) this._scheduleRetry();
      });
  }
}
