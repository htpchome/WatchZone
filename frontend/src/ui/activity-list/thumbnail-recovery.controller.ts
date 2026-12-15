import type { ReactiveController, ReactiveControllerHost } from "lit";
import { decodeImage } from "../image-resource";

const RETRY_DELAYS_MS = [1000, 3000, 10_000, 30_000, 60_000];
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const MAX_CONCURRENT_REQUESTS = 2;

interface Recovery {
  readonly source: string;
  attempts: number;
  ready: boolean;
  timer?: ReturnType<typeof setTimeout>;
  request?: AbortController;
  url?: string;
}

/** Retries only failed thumbnails, without changing authenticated source URLs. */
export class ThumbnailRecoveryController implements ReactiveController {
  private _connected = false;
  private _running = 0;
  private readonly _images = new Map<string, Recovery>();

  public constructor(private readonly _host: ReactiveControllerHost) {
    _host.addController(this);
  }

  public hostConnected(): void {
    this._connected = true;
  }

  public hostDisconnected(): void {
    this._connected = false;
    this.retain(new Set());
  }

  public url(key: string): string | undefined {
    return this._images.get(key)?.url;
  }

  public failed(key: string, source: string): void {
    if (!this._connected) return;
    let image = this._images.get(key);
    if (!image) {
      image = { source, attempts: 0, ready: false };
      this._images.set(key, image);
    }
    if (image.url) URL.revokeObjectURL(image.url);
    image.url = undefined;
    this._schedule(image);
  }

  /** New provider metadata gets a fresh bounded attempt, even at the same URL. */
  public refresh(key: string, source: string): void {
    if (!this._connected) return;
    const previous = this._images.get(key);
    if (
      previous &&
      (previous.url ||
        previous.timer !== undefined ||
        previous.request ||
        previous.ready)
    )
      return;
    this._images.set(key, { source, attempts: 0, ready: true });
    this._pump();
  }

  public retain(keys: ReadonlySet<string>): void {
    for (const [key, image] of this._images) {
      if (keys.has(key)) continue;
      this._images.delete(key);
      clearTimeout(image.timer);
      image.request?.abort();
      if (image.url) URL.revokeObjectURL(image.url);
    }
  }

  private _schedule(image: Recovery): void {
    if (image.timer !== undefined || image.request || image.ready) return;
    const delay = RETRY_DELAYS_MS[image.attempts];
    if (delay === undefined) return;
    image.timer = setTimeout(() => {
      image.timer = undefined;
      image.ready = true;
      this._pump();
    }, delay);
  }

  private _pump(): void {
    if (!this._connected) return;
    for (const [key, image] of this._images) {
      if (this._running >= MAX_CONCURRENT_REQUESTS) return;
      if (!image.ready) continue;
      image.ready = false;
      image.attempts += 1;
      this._running += 1;
      void this._load(key, image);
    }
  }

  private async _load(key: string, image: Recovery): Promise<void> {
    const request = new AbortController();
    image.request = request;
    const timeout = setTimeout(() => request.abort(), REQUEST_TIMEOUT_MS);
    let candidate: string | undefined;
    try {
      // A failed decoder may have received a cacheable, partially written image.
      // Re-rendering the same URL alone can reuse those broken response bytes.
      const response = await fetch(image.source, {
        cache: "reload",
        signal: request.signal,
      });
      if (
        !response.ok ||
        Number(response.headers.get("Content-Length")) > MAX_IMAGE_BYTES
      )
        throw new Error("Thumbnail unavailable");
      const blob = await response.blob();
      if (blob.size > MAX_IMAGE_BYTES || request.signal.aborted) return;
      candidate = URL.createObjectURL(blob);
      await decodeImage(candidate, request.signal);
      if (request.signal.aborted || this._images.get(key) !== image) return;
      image.url = candidate;
      candidate = undefined;
      this._host.requestUpdate();
    } catch {
      // Missing or incomplete images recover silently behind the existing fallback.
    } finally {
      clearTimeout(timeout);
      if (candidate) URL.revokeObjectURL(candidate);
      image.request = undefined;
      this._running -= 1;
      if (this._images.get(key) === image && !image.url) this._schedule(image);
      this._pump();
    }
  }
}
