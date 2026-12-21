const FRAME_SIZE = 96;
const SAMPLE_INTERVAL_MS = 1000 / 12;
const MEDIA_EVENTS = [
  "loadeddata",
  "playing",
  "pause",
  "ended",
  "resize",
  "emptied",
  "timeupdate",
];

/** Paints a low-resolution ambient layer from the selected live video. */
export class LiveVideoBackdropController implements EventListenerObject {
  private _canvas?: HTMLCanvasElement;
  private _video?: HTMLVideoElement;
  private _active = false;
  private _observer?: IntersectionObserver;
  private _visible = false;
  private _frame?: number;
  private _lastSample = -Infinity;

  public attach(
    canvas: HTMLCanvasElement | undefined,
    video: HTMLVideoElement | undefined,
    active: boolean,
  ): void {
    const sameSource = canvas === this._canvas && video === this._video;
    if (sameSource && active === this._active) return;
    this._stopFrame();
    this._observer?.disconnect();
    this._observer = undefined;
    this._visible = false;
    for (const event of MEDIA_EVENTS)
      this._video?.removeEventListener(event, this);
    if (!sameSource) {
      if (this._canvas) this._canvas.hidden = true;
      if (canvas) canvas.hidden = true;
      this._lastSample = -Infinity;
    }
    this._canvas = canvas;
    this._video = video;
    this._active = active;
    if (
      !canvas ||
      !video ||
      !active ||
      typeof IntersectionObserver === "undefined"
    )
      return;

    for (const event of MEDIA_EVENTS) video.addEventListener(event, this);
    const observer = new IntersectionObserver(([entry]) => {
      if (this._observer !== observer) return;
      this._visible = Boolean(entry?.isIntersecting);
      this.refresh();
    });
    this._observer = observer;
    observer.observe(canvas);
  }

  public handleEvent(event: Event): void {
    if (event.type === "emptied" || event.type === "resize") {
      if (this._canvas) this._canvas.hidden = true;
      this._lastSample = -Infinity;
    }
    const video = this._video;
    this.refresh(
      event.type === "timeupdate" && !video?.requestVideoFrameCallback,
    );
  }

  public refresh(sample = false): void {
    const { _canvas: canvas, _video: video } = this;
    if (
      !canvas ||
      !video ||
      !this._visible ||
      canvas.ownerDocument.hidden ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
    ) {
      this._stopFrame();
      return;
    }
    const { videoWidth, videoHeight } = video;
    if (!videoWidth || !videoHeight || videoWidth * 9 === videoHeight * 16) {
      canvas.hidden = true;
      this._stopFrame();
      return;
    }
    if (sample || canvas.hidden) {
      this._paint(canvas, video, performance.now());
    }
    if (video.paused || video.ended) this._stopFrame();
    else if (this._frame === undefined) {
      this._frame = video.requestVideoFrameCallback?.(() => {
        this._frame = undefined;
        this.refresh(true);
      });
    }
  }

  private _paint(
    canvas: HTMLCanvasElement,
    video: HTMLVideoElement,
    now: number,
  ): void {
    if (now - this._lastSample < SAMPLE_INTERVAL_MS) return;
    this._lastSample = now;
    const scale = FRAME_SIZE / Math.max(video.videoWidth, video.videoHeight);
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const drawing = canvas.getContext("2d");
    if (!drawing) return;
    try {
      drawing.drawImage(video, 0, 0, width, height);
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
