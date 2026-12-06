import type { RecordingPreview } from "../../../api/recordings";
import type { HomeAssistantApi } from "../../../core/home-assistant";

const MAX_PREVIEW_BYTES = 16 * 1024 * 1024;

/** One bounded preview decoder. Superseded frames can never repaint the canvas. */
export class RecordingPreviewDecoder {
  private _generation = 0;
  private _abort?: AbortController;
  private _video?: HTMLVideoElement;
  private _videoPath?: string;
  private _videoUrl?: string;
  private _pending?: { preview: RecordingPreview; timestamp: number };
  private _running?: Promise<void>;
  private _asset?: {
    path: string;
    value: Promise<string>;
    abort: AbortController;
    url?: string;
  };
  private readonly _signed = new Map<
    string,
    { expires: number; value: Promise<string> }
  >();

  public constructor(
    private readonly _api: () => HomeAssistantApi | undefined,
    private readonly _canvas: () => HTMLCanvasElement | undefined,
    private readonly _changed: (state: {
      loading: boolean;
      timestamp?: number;
      failed?: boolean;
    }) => void,
  ) {}

  public show(preview: RecordingPreview, timestamp: number): Promise<void> {
    this._pending = { preview, timestamp };
    this._changed({ loading: true });
    this._running ??= this._drain().finally(() => {
      this._running = undefined;
    });
    return this._running;
  }

  private async _drain(): Promise<void> {
    while (this._pending) {
      const { preview, timestamp } = this._pending;
      this._pending = undefined;
      await this._show(preview, timestamp);
    }
  }

  private async _show(
    preview: RecordingPreview,
    timestamp: number,
  ): Promise<void> {
    const abort = new AbortController();
    this._abort = abort;
    const generation = this._generation;
    try {
      const signed = await this._url(preview.url);
      const url =
        preview.kind === "video"
          ? await this._videoAsset(preview.url, signed)
          : signed;
      if (abort.signal.aborted) return;
      let source: CanvasImageSource;
      let actualTime: number;
      if (preview.kind === "image") {
        const image = new Image();
        image.crossOrigin = "anonymous";
        const ready = waitFor(image, "load", abort.signal);
        image.src = url;
        await ready;
        source = image;
        actualTime = preview.start_time;
      } else {
        const video = (this._video ??= document.createElement("video"));
        video.muted = true;
        video.playsInline = true;
        video.preload = "metadata";
        video.crossOrigin = "anonymous";
        if (this._videoPath !== preview.url || this._videoUrl !== url) {
          this._videoPath = preview.url;
          this._videoUrl = url;
          const ready = waitFor(video, "loadedmetadata", abort.signal);
          video.src = url;
          video.load();
          await ready;
        } else if (video.readyState < 1) {
          await waitFor(video, "loadedmetadata", abort.signal);
        }
        const offset = Math.max(
          0,
          Math.min(
            ((timestamp - preview.start_time) /
              (preview.end_time - preview.start_time)) *
              video.duration,
            Math.max(0, video.duration - 0.05),
          ),
        );
        if (
          Math.abs(video.currentTime - offset) > 0.01 ||
          video.readyState < 2
        ) {
          const ready = waitFor(video, "seeked", abort.signal);
          video.currentTime = offset;
          await ready;
        }
        source = video;
        actualTime =
          preview.start_time +
          (video.currentTime / video.duration) *
            (preview.end_time - preview.start_time);
      }
      if (generation !== this._generation || abort.signal.aborted) return;
      const canvas = this._canvas();
      if (!canvas) return;
      const width =
        source instanceof HTMLVideoElement
          ? source.videoWidth
          : (source as HTMLImageElement).naturalWidth;
      const height =
        source instanceof HTMLVideoElement
          ? source.videoHeight
          : (source as HTMLImageElement).naturalHeight;
      if (width <= 0 || height <= 0)
        throw new Error("Preview has no decoded frame");
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Preview canvas unavailable");
      canvas.width = width;
      canvas.height = height;
      context.drawImage(source, 0, 0, width, height);
      this._changed({
        loading: this._pending !== undefined,
        timestamp: actualTime,
      });
    } catch {
      if (generation === this._generation && !abort.signal.aborted)
        this._changed({
          loading: this._pending !== undefined,
          failed: this._pending === undefined,
        });
    }
  }

  public cancel(): void {
    this._generation += 1;
    this._pending = undefined;
    this._abort?.abort();
    this._abort = undefined;
    this._video?.pause();
  }

  public disconnect(): void {
    this.cancel();
    this._video?.removeAttribute("src");
    this._video?.load();
    this._video = undefined;
    this._videoPath = undefined;
    this._videoUrl = undefined;
    this._releaseAsset();
    this._signed.clear();
  }

  private _releaseAsset(): void {
    this._asset?.abort.abort();
    if (this._asset?.url) URL.revokeObjectURL(this._asset.url);
    this._asset = undefined;
  }

  /** Decode a bounded, completed preview locally: native seeks never cancel HA range requests. */
  private _videoAsset(path: string, signedUrl: string): Promise<string> {
    if (this._asset?.path === path) return this._asset.value;
    this._releaseAsset();
    const abort = new AbortController();
    const asset = {
      path,
      abort,
      value: Promise.resolve(""),
      url: undefined as string | undefined,
    };
    this._asset = asset;
    asset.value = (async () => {
      const timeout = window.setTimeout(() => abort.abort(), 10_000);
      try {
        const response = await fetch(signedUrl, { signal: abort.signal });
        if (!response.ok || !response.body)
          throw new Error("Preview unavailable");
        const reader = response.body.getReader();
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        let size = 0;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_PREVIEW_BYTES)
              throw new Error("Preview exceeds memory limit");
            chunks.push(new Uint8Array(value));
          }
        } finally {
          await reader.cancel();
        }
        if (abort.signal.aborted) throw new Error("Preview superseded");
        asset.url = URL.createObjectURL(
          new Blob(chunks, { type: "video/mp4" }),
        );
        return asset.url;
      } catch (error) {
        if (this._asset === asset) this._releaseAsset();
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    })();
    return asset.value;
  }

  private async _url(path: string): Promise<string> {
    const api = this._api();
    if (!api) throw new Error("Preview API unavailable");
    const cached = this._signed.get(path);
    if (cached && cached.expires > Date.now()) return cached.value;
    const value = api
      .callWS<{ path?: string }>({ type: "auth/sign_path", path, expires: 300 })
      .then((signed) => api.resolveUrl(signed.path ?? path));
    this._signed.set(path, { expires: Date.now() + 240_000, value });
    if (this._signed.size > 16)
      this._signed.delete(this._signed.keys().next().value!);
    try {
      return await value;
    } catch (error) {
      this._signed.delete(path);
      throw error;
    }
  }
}

function waitFor(
  target: EventTarget,
  event: string,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timer);
      target.removeEventListener(event, ready);
      target.removeEventListener("error", failed);
      signal.removeEventListener("abort", canceled);
      if (error) reject(error);
      else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(new Error("Preview unavailable"));
    const canceled = () => {
      finish(new Error("Preview superseded"));
      if (target instanceof HTMLImageElement) target.removeAttribute("src");
    };
    const timer = window.setTimeout(failed, 10_000);
    target.addEventListener(event, ready, { once: true });
    target.addEventListener("error", failed, { once: true });
    signal.addEventListener("abort", canceled, { once: true });
    if (signal.aborted) canceled();
  });
}
