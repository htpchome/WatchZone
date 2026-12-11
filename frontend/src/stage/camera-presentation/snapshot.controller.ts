import type { ReactiveController, ReactiveControllerHost } from "lit";

const SNAPSHOT_REQUEST_TIMEOUT_MS = 15_000;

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
  ): void {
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
    if (visible && source && refresh) void this._refreshSnapshot(source);
    if (!visible) this._abortSnapshot();
  }

  public hostDisconnected(): void {
    queueMicrotask(() => {
      if (!this._host.isConnected) {
        this._visible = false;
        this._clearSnapshot();
      }
    });
  }

  private async _refreshSnapshot(source: string): Promise<void> {
    if (this._snapshotRequest) return;
    const request = new AbortController();
    this._snapshotRequest = request;
    this._snapshotTimeout = setTimeout(() => {
      this._snapshotFailed = true;
      this._host.requestUpdate();
      request.abort();
    }, SNAPSHOT_REQUEST_TIMEOUT_MS);
    let candidate: string | undefined;
    try {
      const response = await fetch(source, {
        cache: "no-store",
        signal: request.signal,
      });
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
      const decoded = new Image();
      const abortDecode = () => decoded.removeAttribute("src");
      request.signal.addEventListener("abort", abortDecode, { once: true });
      decoded.src = candidate;
      try {
        await decoded.decode();
        if (!decoded.naturalWidth || !decoded.naturalHeight)
          throw new Error("Snapshot unavailable");
      } finally {
        request.signal.removeEventListener("abort", abortDecode);
        decoded.removeAttribute("src");
      }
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
      }
    }
  }

  private _abortSnapshot(): void {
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
