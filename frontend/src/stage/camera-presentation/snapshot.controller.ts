import type { ReactiveController, ReactiveControllerHost } from "lit";
import { APP_ID } from "../../core/constants";
import type { HomeAssistant } from "../../core/home-assistant";
import { decodeImage } from "../../ui/image-resource";

const SNAPSHOT_REQUEST_TIMEOUT_MS = 15_000;
const HA_CAMERA_STREAM_FEATURE = 2;

interface SnapshotRefresh {
  readonly intervalMs: number;
  readonly hass?: HomeAssistant;
}

async function fetchSnapshot(
  source: string,
  signal: AbortSignal,
  refresh: SnapshotRefresh | undefined,
): Promise<Response> {
  const options: RequestInit = { cache: "no-store", signal };
  if (!refresh) return fetch(source, options);
  const url = new URL(source, document.baseURI);
  const hass = refresh.hass;
  // The native camera proxy authenticates by token and ignores extra query
  // parameters. Give it a distinct cache key even behind a service worker.
  if (
    url.origin === location.origin &&
    url.pathname.startsWith("/api/camera_proxy/") &&
    !url.searchParams.has("authSig")
  ) {
    const token = url.searchParams.get("token");
    url.searchParams.set(`_${APP_ID}_snapshot`, String(Date.now()));
    // Keep HA's camera-scoped query token when supplied. A browser's camera
    // proxy interception may require a URL credential before forwarding.
    if (token && token !== "undefined" && token !== "null") {
      const response = await fetch(url.href, options);
      if (
        !hass?.fetchWithAuth ||
        (response.status !== 401 && response.status !== 403)
      ) {
        return response;
      }
      signal.throwIfAborted();
    }
    if (hass?.fetchWithAuth) {
      url.searchParams.delete("token");
      return hass.fetchWithAuth(url.pathname + url.search, options);
    }
  }
  return fetch(source, options);
}

export function isSnapshotCamera(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  connection: string | undefined,
): boolean {
  const features =
    entityId && hass?.states[entityId]?.attributes.supported_features;
  return (
    connection === "home_assistant" &&
    typeof features === "number" &&
    (features & HA_CAMERA_STREAM_FEATURE) === 0
  );
}

/** One bounded, decoded still-image resource per camera presentation. */
export class CameraSnapshotController implements ReactiveController {
  private _poster?: string;
  private _retiredPoster?: string;
  private _snapshotFailed = false;
  private _snapshotRequest?: AbortController;
  private _snapshotTimeout?: ReturnType<typeof setTimeout>;
  private _snapshotSource?: string;
  private _snapshotIdentity?: string;
  private _visible = false;
  private _revision?: number;
  private _refresh?: SnapshotRefresh;
  private _repeat?: ReturnType<typeof setInterval>;
  private _refreshDue = false;
  private _intersection?: IntersectionObserver;
  private _inView = true;

  public constructor(
    private readonly _host: HTMLElement & ReactiveControllerHost,
    private readonly _committed?: () => Promise<unknown>,
  ) {
    _host.addController(this);
  }

  public get poster(): string | undefined {
    return this._poster;
  }
  public get failed(): boolean {
    return this._snapshotFailed;
  }

  public configure(
    identity: string | undefined,
    source: string | undefined,
    visible: boolean,
    revision: number,
    refreshOptions?: SnapshotRefresh,
  ): void {
    const previousInterval = this._refresh?.intervalMs;
    this._refresh = refreshOptions;
    if (!source && identity && refreshOptions?.hass?.fetchWithAuth) {
      source = refreshOptions.hass.hassUrl(
        `/api/camera_proxy/${encodeURIComponent(identity)}`,
      );
    }
    const sourceChanged =
      this._snapshotIdentity !== identity || this._snapshotSource !== source;
    const refresh =
      sourceChanged ||
      (!this._visible && visible) ||
      this._revision !== revision;
    if (sourceChanged) {
      if (this._snapshotIdentity !== identity) this._clearSnapshot();
      else this._abortSnapshot();
      this._snapshotIdentity = identity;
      this._snapshotSource = source;
    }
    this._visible = visible;
    this._revision = revision;
    const repeating =
      refreshOptions !== undefined &&
      visible &&
      Boolean(source) &&
      this._host.isConnected;
    if (repeating && this._repeat === undefined) {
      if (typeof IntersectionObserver !== "undefined") {
        this._inView = false;
        this._intersection = new IntersectionObserver(([entry]) => {
          this._inView = entry?.isIntersecting === true;
          this._refreshVisibleSnapshot();
        });
        this._intersection.observe(this._host);
      }
      document.addEventListener(
        "visibilitychange",
        this._refreshVisibleSnapshot,
      );
    } else if (!repeating) {
      this._stopRepeating();
    }
    if (
      repeating &&
      (this._repeat === undefined ||
        previousInterval !== refreshOptions.intervalMs)
    ) {
      clearInterval(this._repeat);
      this._repeat = setInterval(() => {
        if (this._snapshotRequest) this._refreshDue = true;
        else this._refreshVisibleSnapshot();
      }, refreshOptions.intervalMs);
    }
    if (visible && source && refresh) {
      if (refreshOptions) this._refreshVisibleSnapshot();
      else void this._refreshSnapshot(source);
    }
    if (!visible) this._abortSnapshot();
  }

  public hostConnected(): void {
    this._host.requestUpdate();
  }

  public hostDisconnected(): void {
    this._stopRepeating();
    queueMicrotask(() => {
      if (!this._host.isConnected) {
        this._visible = false;
        this._clearSnapshot();
      }
    });
  }

  private readonly _refreshVisibleSnapshot = (): void => {
    if (
      this._host.isConnected &&
      this._visible &&
      this._inView &&
      document.visibilityState === "visible"
    ) {
      if (this._snapshotSource)
        void this._refreshSnapshot(this._snapshotSource);
    } else {
      this._abortSnapshot();
    }
  };

  private _stopRepeating(): void {
    if (this._repeat === undefined) return;
    clearInterval(this._repeat);
    this._repeat = undefined;
    this._intersection?.disconnect();
    this._intersection = undefined;
    this._inView = true;
    document.removeEventListener(
      "visibilitychange",
      this._refreshVisibleSnapshot,
    );
  }

  private async _refreshSnapshot(source: string): Promise<void> {
    if (this._snapshotRequest) return;
    const request = new AbortController();
    this._snapshotRequest = request;
    this._snapshotTimeout = setTimeout(() => {
      const refreshDue = this._refreshDue;
      this._abortSnapshot();
      this._snapshotFailed = true;
      this._host.requestUpdate();
      // A stalled frame can consume one or more scheduled refreshes. Run a
      // missed refresh as soon as its predecessor is cancelled.
      if (refreshDue) this._refreshVisibleSnapshot();
    }, SNAPSHOT_REQUEST_TIMEOUT_MS);
    let candidate: string | undefined;
    try {
      const response = await fetchSnapshot(
        source,
        request.signal,
        this._refresh,
      );
      if (request.signal.aborted) return;
      if (!response.ok) throw new Error("Snapshot unavailable");
      const blob = await response.blob();
      if (
        request.signal.aborted ||
        !this._host.isConnected ||
        this._snapshotSource !== source
      )
        return;
      // A rapid visibility/source change can cancel a previous request while
      // its committed image is still reaching the child. Finish that handoff
      // before allocating another candidate URL.
      await this._retirePosterAfterCommit();
      if (
        request.signal.aborted ||
        !this._host.isConnected ||
        this._snapshotSource !== source
      )
        return;
      candidate = URL.createObjectURL(blob);
      await decodeImage(candidate, request.signal);
      if (
        request.signal.aborted ||
        !this._host.isConnected ||
        this._snapshotSource !== source
      )
        return;
      this._revokeRetiredPoster();
      this._retiredPoster = this._poster;
      this._poster = candidate;
      candidate = undefined;
      this._snapshotFailed = false;
      this._host.requestUpdate();
      // Keep the currently painted URL alive until the child has committed the
      // decoded replacement. Source/credential refresh never clears a good still.
      await this._retirePosterAfterCommit();
    } catch {
      if (!request.signal.aborted && this._host.isConnected) {
        this._snapshotFailed = true;
        this._host.requestUpdate();
      }
    } finally {
      if (candidate) URL.revokeObjectURL(candidate);
      if (this._snapshotRequest === request) {
        clearTimeout(this._snapshotTimeout);
        this._snapshotTimeout = undefined;
        this._snapshotRequest = undefined;
        this._refreshDue = false;
      }
    }
  }

  private _abortSnapshot(): void {
    this._refreshDue = false;
    clearTimeout(this._snapshotTimeout);
    this._snapshotTimeout = undefined;
    this._snapshotRequest?.abort();
    this._snapshotRequest = undefined;
  }

  private async _retirePosterAfterCommit(): Promise<void> {
    const retired = this._retiredPoster;
    if (!retired) return;
    await this._host.updateComplete;
    await this._committed?.();
    if (this._retiredPoster === retired) this._revokeRetiredPoster();
  }

  private _revokeRetiredPoster(): void {
    if (this._retiredPoster) URL.revokeObjectURL(this._retiredPoster);
    this._retiredPoster = undefined;
  }

  private _clearSnapshot(): void {
    this._abortSnapshot();
    this._revokeRetiredPoster();
    if (this._poster) URL.revokeObjectURL(this._poster);
    this._poster = undefined;
    this._snapshotFailed = false;
  }
}
