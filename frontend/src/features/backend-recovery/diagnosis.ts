import { APP_NAME } from "../../core/constants";
import { getBackendBootstrapStatus } from "../../api/bootstrap-status";
import type { HomeAssistantApi } from "../../core/home-assistant";
import type { BackendAvailabilityIncident, BackendRecoveryKind } from "./index";

export function isBackendUnavailableError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as {
    readonly code?: unknown;
    readonly message?: unknown;
  };
  return (
    candidate.code === "unknown_command" ||
    (typeof candidate.message === "string" &&
      candidate.message.trim().toLocaleLowerCase() ===
        `${APP_NAME.toLocaleLowerCase()} is not configured`)
  );
}

/** Load and translate backend status only after a failure or explicit retry. */
export async function diagnoseBackend(
  api: HomeAssistantApi,
): Promise<BackendAvailabilityIncident | undefined> {
  const status = await getBackendBootstrapStatus(api);
  if (status.state === "ready") return undefined;
  const kind: BackendRecoveryKind =
    status.state === "incompatible_settings"
      ? "incompatible_settings"
      : status.state === "unavailable"
        ? "starting"
        : "load_failed";
  return {
    backendVersion: status.backend_version,
    checking: false,
    kind,
    ...(status.saved_settings_version === null
      ? {}
      : { savedSettingsVersion: status.saved_settings_version }),
    supportedSettingsVersion: status.supported_settings_version,
  };
}

const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000] as const;

/** One lazy, bounded recovery cycle for a shared authenticated HA connection. */
export class BackendRecovery {
  public pending?: Promise<boolean>;
  private _resolve?: (ready: boolean) => void;
  private _timer?: ReturnType<typeof setTimeout>;
  private _cancelProbe?: () => void;
  private _attempt = 0;
  private _generation = 0;
  private _disposed = false;
  private _incident?: BackendAvailabilityIncident;

  public constructor(
    private readonly _api: HomeAssistantApi,
    private readonly _publish: (
      incident: BackendAvailabilityIncident | undefined,
    ) => void,
    private readonly _active: () => boolean,
  ) {
    if (_active()) {
      _api.identity.addEventListener?.("ready", this._wake);
      _api.identity.addEventListener?.("disconnected", this._pause);
      document.addEventListener("visibilitychange", this._visibility);
      window.addEventListener("online", this._wake);
    }
  }
  public check(immediate = false): Promise<boolean> {
    if (this._disposed) return Promise.resolve(false);
    if (this.pending) {
      if (immediate && this._timer !== undefined) {
        clearTimeout(this._timer);
        void this._probe(this._generation);
      }
      return this.pending;
    }
    this._attempt = 0;
    const pending = (this.pending = new Promise<boolean>((resolve) => {
      this._resolve = resolve;
    }));
    void this._probe(++this._generation);
    return pending;
  }
  private async _probe(generation: number): Promise<void> {
    this._timer = undefined;
    if (this._disposed || generation !== this._generation) return;
    if (
      this._api.identity.connected === false ||
      document.visibilityState === "hidden"
    ) {
      this._finish(false);
      return;
    }
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const bounded = new Promise<never>((_, reject) => {
      this._cancelProbe = () =>
        reject(new Error("Backend readiness check interrupted"));
      timeout = setTimeout(this._cancelProbe, 10_000);
    });
    try {
      this._incident = await Promise.race([
        diagnoseBackend(this._api),
        bounded,
      ]);
    } catch {
      this._incident ??= { kind: "starting", checking: true };
    } finally {
      clearTimeout(timeout);
      this._cancelProbe = undefined;
    }
    if (this._disposed || generation !== this._generation) return;
    if (!this._incident) {
      this._finish(true);
      this._publish(undefined);
      return;
    }
    const delay = RETRY_DELAYS_MS[this._attempt++];
    if (
      this._active() &&
      delay !== undefined &&
      this._incident.kind !== "incompatible_settings"
    ) {
      this._publish(this._incident);
      this._timer = setTimeout(() => void this._probe(generation), delay);
    } else {
      const incident = {
        ...this._incident,
        kind:
          this._incident.kind === "starting"
            ? ("load_failed" as const)
            : this._incident.kind,
        checking: false,
      };
      this._finish(false);
      this._publish(incident);
    }
  }
  private _finish(ready: boolean): void {
    ++this._generation;
    clearTimeout(this._timer);
    this._timer = undefined;
    this._resolve?.(ready);
    this._resolve = undefined;
    this.pending = undefined;
  }
  private readonly _wake = (): void => {
    if (this._disposed || !this._active()) return;
    if (this._timer !== undefined) {
      clearTimeout(this._timer);
      void this._probe(this._generation);
    } else void this.check();
  };
  private readonly _pause = (): void => {
    this._cancelProbe?.();
    this._finish(false);
  };
  private readonly _visibility = (): void => {
    if (document.visibilityState === "hidden") this._pause();
    else this._wake();
  };
  public dispose(): void {
    this._disposed = true;
    this._pause();
    this._api.identity.removeEventListener?.("ready", this._wake);
    this._api.identity.removeEventListener?.("disconnected", this._pause);
    document.removeEventListener("visibilitychange", this._visibility);
    window.removeEventListener("online", this._wake);
  }
}
