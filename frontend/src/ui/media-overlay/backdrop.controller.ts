import { html } from "lit";

const FRAME_SIZE = 96;
const STILL_FRAME_SIZE = 24;
const SAMPLE_INTERVAL_MS = 1000 / 12;
const VIDEO_EVENTS = [
  "loadeddata",
  "playing",
  "pause",
  "ended",
  "resize",
  "emptied",
  "seeked",
  "timeupdate",
];
const IMAGE_EVENTS = ["load", "error"];
type BackdropSource = HTMLVideoElement | HTMLImageElement;

export const mediaBackdrop = html`<canvas
  class="media-backdrop"
  width="1"
  height="1"
  hidden
  aria-hidden="true"
></canvas>`;

/** Samples the existing media element for a decorative fill behind it. */
export class MediaBackdropController implements EventListenerObject {
  private _canvas?: HTMLCanvasElement;
  private _source?: BackdropSource;
  private _imageUrl?: string;
  private _active = false;
  private _still = false;
  private _observer?: IntersectionObserver;
  private _visible = false;
  private _frame?: number;
  private _lastSample = -Infinity;

  // Top-layer players can observe visibility within their own scrolling dialog.
  public constructor(
    private readonly _intersectionRoot?: () => Element | null,
  ) {}

  public attach(
    root?: ParentNode,
    source?: BackdropSource,
    active = true,
    still = false,
  ): void {
    const canvas = source
      ? (root?.querySelector<HTMLCanvasElement>(".media-backdrop") ?? undefined)
      : undefined;
    const imageUrl =
      source instanceof HTMLImageElement ? source.src : undefined;
    const sameSource =
      canvas === this._canvas &&
      source === this._source &&
      imageUrl === this._imageUrl;
    if (sameSource && active === this._active && still === this._still) return;
    this._stopFrame();
    this._observer?.disconnect();
    this._observer = undefined;
    this._visible = false;
    for (const event of this._video ? VIDEO_EVENTS : IMAGE_EVENTS)
      this._source?.removeEventListener(event, this);
    this._canvas?.ownerDocument.removeEventListener("visibilitychange", this);
    if (!sameSource || still !== this._still) {
      if (this._canvas) this._canvas.hidden = true;
      if (canvas) canvas.hidden = true;
      this._lastSample = -Infinity;
    }
    this._canvas = canvas;
    this._source = source;
    this._imageUrl = imageUrl;
    this._active = active;
    this._still = still;
    canvas?.toggleAttribute("data-still", still);
    if (
      !canvas ||
      !source ||
      !active ||
      typeof IntersectionObserver === "undefined"
    )
      return;

    for (const event of this._video ? VIDEO_EVENTS : IMAGE_EVENTS)
      source.addEventListener(event, this);
    canvas.ownerDocument.addEventListener("visibilitychange", this);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (this._observer !== observer) return;
        this._visible = Boolean(entry?.isIntersecting);
        this.refresh();
      },
      { root: this._intersectionRoot?.() },
    );
    this._observer = observer;
    observer.observe(canvas);
  }

  public handleEvent(event: Event): void {
    if (["emptied", "resize", "load", "error"].includes(event.type)) {
      if (this._canvas) this._canvas.hidden = true;
      this._lastSample = -Infinity;
    }
    const settledVideo = event.type === "seeked" || event.type === "pause";
    if (settledVideo) this._lastSample = -Infinity;
    const video = this._video;
    this.refresh(
      settledVideo ||
        (event.type === "timeupdate" && !video?.requestVideoFrameCallback),
    );
  }

  private get _video(): HTMLVideoElement | undefined {
    return this._source instanceof HTMLVideoElement ? this._source : undefined;
  }

  private refresh(sample = false): void {
    const { _canvas: canvas, _source: source } = this;
    if (!canvas || !source || !this._visible || canvas.ownerDocument.hidden) {
      this._stopFrame();
      return;
    }
    const video = this._video;
    const image = source instanceof HTMLImageElement ? source : undefined;
    if (
      (video && video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) ||
      (image && (!image.complete || image.currentSrc !== this._imageUrl))
    ) {
      this._stopFrame();
      return;
    }
    const width = video?.videoWidth ?? image?.naturalWidth ?? 0;
    const height = video?.videoHeight ?? image?.naturalHeight ?? 0;
    if (!width || !height || (!this._still && width * 9 === height * 16)) {
      canvas.hidden = true;
      this._stopFrame();
      return;
    }
    if (canvas.hidden || (sample && !this._still)) {
      this._paint(canvas, source, width, height);
    }
    if (this._still || !video || video.paused || video.ended) this._stopFrame();
    else if (this._frame === undefined) {
      this._frame = video.requestVideoFrameCallback?.(() => {
        this._frame = undefined;
        this.refresh(true);
      });
    }
  }

  private _paint(
    canvas: HTMLCanvasElement,
    source: BackdropSource,
    sourceWidth: number,
    sourceHeight: number,
  ): void {
    const now = performance.now();
    if (now - this._lastSample < SAMPLE_INTERVAL_MS) return;
    this._lastSample = now;
    const frameSize = this._still ? STILL_FRAME_SIZE : FRAME_SIZE;
    const scale = frameSize / Math.max(sourceWidth, sourceHeight);
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const drawing = canvas.getContext("2d");
    if (!drawing) return;
    try {
      drawing.drawImage(source, 0, 0, width, height);
      if (this._still) {
        drawing.save();
        drawing.globalAlpha = 0.32;
        drawing.fillRect(0, 0, width, height);
        drawing.restore();
      }
      canvas.hidden = false;
    } catch {
      // The foreground can still play when the browser cannot sample a frame.
    }
  }

  private _stopFrame(): void {
    if (this._frame !== undefined) {
      this._video?.cancelVideoFrameCallback?.(this._frame);
      this._frame = undefined;
    }
  }
}
