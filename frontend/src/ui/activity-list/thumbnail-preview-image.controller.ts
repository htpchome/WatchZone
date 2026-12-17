import type { ReactiveController, ReactiveControllerHost } from "lit";

const MAX_PREVIEW_BYTES = 16 * 1024 * 1024;

/** Gives each activation a fresh decoder while retaining only one encoded image. */
export class ThumbnailPreviewImageController implements ReactiveController {
  public url?: string;
  private _source?: string;
  private _pending = false;
  private _cached?: {
    source: string;
    bytes: Uint8Array<ArrayBuffer>;
    type: string;
  };
  private _request?: AbortController;

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _getSource: () => string | undefined,
    private readonly _failed: () => void,
  ) {
    _host.addController(this);
  }

  public hostUpdate(): void {
    const source = this._getSource();
    if (source === this._source) return;
    this._releaseImage();
    this._source = source;
    this._pending = Boolean(source);
  }

  public hostUpdated(): void {
    const source = this._source;
    if (!this._pending || !source || this._request) return;
    this._pending = false;
    if (this._cached?.source === source) {
      this._present(this._cached.bytes, this._cached.type);
      return;
    }
    this._cached = undefined;
    const request = new AbortController();
    this._request = request;
    void this._load(source, request);
  }

  public hostDisconnected(): void {
    this._request?.abort();
    this._request = undefined;
    this._releaseImage();
    this._source = undefined;
    this._pending = false;
    this._cached = undefined;
  }

  private async _load(source: string, request: AbortController): Promise<void> {
    const timeout = setTimeout(() => request.abort(), 15_000);
    try {
      const response = await fetch(source, { signal: request.signal });
      if (!response.ok || !response.body)
        throw new Error("Preview unavailable");
      const reader = response.body.getReader();
      const parts: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_PREVIEW_BYTES) {
            await reader.cancel();
            throw new Error("Preview too large");
          }
          parts.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      if (this._request !== request) return;
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const part of parts) {
        bytes.set(part, offset);
        offset += part.byteLength;
      }
      const type = response.headers.get("Content-Type") ?? "image/webp";
      this._cached = { source, bytes, type };
      if (this._source === source) {
        this._pending = false;
        this._present(bytes, type);
      }
    } catch {
      if (this._request === request && this._source === source) {
        this._pending = false;
        this._failed();
      }
    } finally {
      clearTimeout(timeout);
      if (this._request === request) {
        this._request = undefined;
        // Keep only the latest hover intent while one request is in flight.
        if (this._pending) this._host.requestUpdate();
      }
    }
  }

  private _present(bytes: Uint8Array<ArrayBuffer>, type: string): void {
    this.url = URL.createObjectURL(new Blob([bytes], { type }));
    this._host.requestUpdate();
  }

  private _releaseImage(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
  }
}
