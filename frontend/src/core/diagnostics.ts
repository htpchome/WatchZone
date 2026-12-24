import type { WebRtcAttemptSummary } from "./webrtc-attempt-diagnostics";
import { CLIENT_PROFILE } from "./client-profile";
import { APP_ID, INTEGRATION_ID } from "./constants";
import type {
  HomeAssistantApi,
  HomeAssistantConnection,
} from "./home-assistant";
import type { MediaConnectionErrorCode } from "./media-connection-error";

const DIAGNOSTICS_RUNTIME_KEY = `${APP_ID}:diagnostics`;

// Classification only; the user-agent string is never uploaded or retained.
const DIAGNOSTIC_BROWSER = /Firefox\//iu.test(navigator.userAgent)
  ? "firefox"
  : /Edg\//iu.test(navigator.userAgent)
    ? "edge"
    : /Chrom(?:e|ium)\//iu.test(navigator.userAgent)
      ? "chromium"
      : /Safari\//iu.test(navigator.userAgent)
        ? "safari"
        : "other";

export type DiagnosticEventCode =
  | "capture_started"
  | "live_connecting"
  | "live_connected"
  | "live_playing"
  | "live_failed"
  | "live_parked"
  | "live_closed"
  | "live_retry"
  | "live_webrtc_attempt"
  | "talk_webrtc_attempt"
  | "recorded_loading"
  | "recorded_ready"
  | "recorded_source_failed"
  | "recorded_failed"
  | "recorded_seeked"
  | "recorded_buffering"
  | "recorded_resumed";
export interface DiagnosticEvent {
  readonly event: DiagnosticEventCode;
  readonly entity_id?: string;
  readonly media?: "event" | "export" | "recording" | "review";
  readonly transport?:
    "file" | "hls" | "hls_mse" | "hls_native" | "mse" | "webrtc";
  readonly reason?:
    | MediaConnectionErrorCode
    | "transport_failed"
    | "network_error"
    | "decode_error"
    | "media"
    | "home_assistant";
  readonly elapsed_ms?: number;
  readonly attempt?: number;
  readonly webrtc?: WebRtcAttemptSummary;
}
interface CapturePolicy {
  readonly enabled: boolean;
  readonly generation: string;
}

/** One policy subscription and bounded opt-in upload queue per HA connection. */
export class ClientDiagnostics {
  private _enabled = false;
  private _generation = "";
  private _queue?: DiagnosticEvent[];
  private _timer?: ReturnType<typeof setTimeout>;
  private _unsubscribe?: () => void;
  private _disposed = false;
  private _sending = false;
  private readonly _clientId = crypto
    .getRandomValues(new Uint32Array(1))[0]!
    .toString(16)
    .padStart(8, "0");
  private readonly _disconnected = () => this._disable();

  public constructor(private _api: HomeAssistantApi) {
    _api.identity.addEventListener?.("disconnected", this._disconnected);
    void this._subscribe();
  }

  public updateApi(api: HomeAssistantApi): void {
    if (api.identity === this._api.identity) this._api = api;
  }

  public record(event: DiagnosticEvent): void {
    if (!this._enabled || !this._queue || this._disposed) return;
    if (this._queue.length === 40) this._queue.shift();
    // Copy only allowlisted primitives, never caller-owned objects or errors.
    this._queue.push({
      event: event.event,
      ...(event.entity_id ? { entity_id: event.entity_id } : {}),
      ...(event.media ? { media: event.media } : {}),
      ...(event.transport ? { transport: event.transport } : {}),
      ...(event.reason ? { reason: event.reason } : {}),
      ...(event.elapsed_ms !== undefined
        ? {
            elapsed_ms: Math.min(
              3600000,
              Math.max(0, Math.round(event.elapsed_ms)),
            ),
          }
        : {}),
      ...(event.attempt !== undefined ? { attempt: event.attempt } : {}),
      ...(event.webrtc
        ? {
            webrtc: {
              path: event.webrtc.path,
              phase: event.webrtc.phase,
              candidate_types: [...event.webrtc.candidate_types],
              candidate_protocols: [...event.webrtc.candidate_protocols],
              candidate_addresses: [...event.webrtc.candidate_addresses],
              ice_state: event.webrtc.ice_state,
              peer_state: event.webrtc.peer_state,
            },
          }
        : {}),
    });
    this._schedule();
  }

  public dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this._disable();
    this._unsubscribe?.();
    this._api.identity.removeEventListener?.(
      "disconnected",
      this._disconnected,
    );
  }

  private async _subscribe(): Promise<void> {
    try {
      const unsubscribe = await this._api.subscribeMessage<CapturePolicy>(
        (policy) => {
          if (this._disposed) return;
          this._disable();
          if (
            policy?.enabled !== true ||
            typeof policy.generation !== "string" ||
            !/^[a-f0-9]{32}$/u.test(policy.generation)
          )
            return;
          this._enabled = true;
          this._generation = policy.generation;
          this._queue = [];
          this.record({ event: "capture_started" });
        },
        { type: `${INTEGRATION_ID}/diagnostics/subscribe` },
      );
      if (this._disposed) unsubscribe?.();
      else this._unsubscribe = unsubscribe;
    } catch {
      // Diagnostics never changes playback or produces a recursive error log.
      this._disable();
    }
  }

  private _disable(): void {
    this._enabled = false;
    this._queue = undefined;
    clearTimeout(this._timer);
    this._timer = undefined;
  }

  private _schedule(): void {
    if (this._timer !== undefined || this._sending || !this._queue?.length)
      return;
    this._timer = setTimeout(() => {
      this._timer = undefined;
      void this._flush();
    }, 500);
  }

  private async _flush(): Promise<void> {
    if (!this._enabled || !this._queue?.length || this._disposed) return;
    const events = this._queue.splice(0, 20);
    this._sending = true;
    try {
      await this._api.callWS({
        type: `${INTEGRATION_ID}/diagnostics/record`,
        capture_generation: this._generation,
        client_id: this._clientId,
        client: CLIENT_PROFILE.application,
        os: CLIENT_PROFILE.operatingSystem,
        browser: DIAGNOSTIC_BROWSER,
        events,
      });
    } catch {
      // Drop a failed batch; replaying old activity would misrepresent recovery.
    } finally {
      this._sending = false;
      this._schedule();
    }
  }
}

interface DiagnosticRuntime {
  readonly clients: Map<HomeAssistantConnection, ClientDiagnostics>;
}
function runtime(): DiagnosticRuntime {
  const owner = globalThis as unknown as Record<string, unknown>;
  let value = owner[DIAGNOSTICS_RUNTIME_KEY] as DiagnosticRuntime | undefined;
  if (!value) {
    value = { clients: new Map() };
    owner[DIAGNOSTICS_RUNTIME_KEY] = value;
    const clients = value.clients;
    window.addEventListener("pagehide", () => {
      for (const client of clients.values()) client.dispose();
      clients.clear();
    });
  }
  return value;
}

/** This module is imported only by lazy media owners, never the eager card. */
export function recordDiagnostic(
  api: HomeAssistantApi | undefined,
  event?: DiagnosticEvent,
): void {
  if (!api?.identity || typeof api.subscribeMessage !== "function") return;
  const clients = runtime().clients;
  let client = clients.get(api.identity);
  if (!client) {
    if (clients.size >= 4) {
      const oldest = clients.keys().next().value!;
      clients.get(oldest)?.dispose();
      clients.delete(oldest);
    }
    client = new ClientDiagnostics(api);
    clients.set(api.identity, client);
  }
  client.updateApi(api);
  if (event) client.record(event);
}
