import type { ReactiveController, ReactiveControllerHost } from "lit";
import { RECORDING_NAVIGATION_TAG } from "../../../core/recording-history";

import { MediaStageResizeController } from "../../../ui/media-overlay/stage-resize.controller";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
} from "../../../ui/motion";

interface HistoryShellOptions {
  readonly anchor: () => HTMLElement | undefined;
  readonly heightLabel: (percentage: number) => string;
}

/** Owns card-local sheet geometry, entrance/exit and the stable media allocation. */
export class RecordingHistoryShellController implements ReactiveController {
  public readonly resize: MediaStageResizeController;
  private readonly _headerMotion = new OwnedMotion();
  private readonly _panelMotion = new OwnedMotion();
  private _anchor?: HTMLElement;
  private _observer?: ResizeObserver;
  private _frame?: number;
  private _presentation?: "popover" | "dialog";
  private _generation = 0;
  private _closing = false;
  private _revealPromise?: Promise<boolean>;
  private _defaultMediaRatio = 9 / 16;

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _options: HistoryShellOptions,
  ) {
    _host.addController(this);
    const defaultRatio = () => this._defaultMediaRatio;
    this.resize = new MediaStageResizeController(_host, {
      get defaultHeightRatio() {
        return defaultRatio();
      },
      maximumHeightRatio: () => this._maximumMediaHeightRatio(),
      onSizeChange: () => {
        this._syncMediaViewport();
        this._host.requestUpdate();
      },
      presentationAspectRatioProperty: "--wzc-history-media-aspect-ratio",
      resizedClass: "stage-resized",
    });
  }

  public update(): void {
    this.resize.observe(
      this._query<HTMLElement>(".media"),
      this._query<HTMLButtonElement>(".media-resize-handle"),
    );
    if (this._presentation) this._syncMediaViewport();
  }

  /** Paint the card cover before another owner promotes its live presentation. */
  public prepare(): void {
    const anchor = this._options.anchor();
    const dialog = this._query<HTMLDialogElement>("dialog");
    if (!anchor || !dialog || this._closing) return;
    if (this._presentation) {
      if (anchor !== this._anchor) this._observe(anchor);
      return;
    }
    this.resize.setActive(true);
    this._observe(anchor);
    this._syncGeometry();
    const width = anchor.getBoundingClientRect().width;
    for (const selector of ["header", ".history-panel"]) {
      const surface = this._query<HTMLElement>(selector);
      if (surface) surface.style.transform = `translateX(${width}px)`;
    }
    if (typeof dialog.showPopover === "function") {
      dialog.showPopover();
      this._presentation = "popover";
    } else {
      dialog.show();
      this._presentation = "dialog";
    }
    this._syncGeometry();
    dialog.focus({ preventScroll: true });
    this._generation += 1;
    this._scheduleGeometry();
  }

  /** Media has a separate identity/geometry owner; only navigation chrome slides. */
  public reveal(): Promise<boolean> {
    this._revealPromise ??= this._animateChrome(false);
    return this._revealPromise;
  }

  public reset(): void {
    this._generation += 1;
    this._headerMotion.cancel();
    this._panelMotion.cancel();
    this._closing = false;
    this._revealPromise = undefined;
    this._hide();
    this._unobserve();
    this.resize.reset();
  }

  public async close(): Promise<boolean> {
    if (this._closing) return false;
    this._closing = true;
    this.resize.setActive(false);
    this._generation += 1;
    return this._animateChrome(true);
  }

  /** Remove the cover only after the media owner has finished its return. */
  public finishClose(): void {
    this._hide();
    this._unobserve();
    this._closing = false;
    this._revealPromise = undefined;
  }

  private async _animateChrome(closing: boolean): Promise<boolean> {
    const generation = this._generation;
    const width =
      this._query<HTMLDialogElement>("dialog")?.getBoundingClientRect().width ??
      0;
    const destination = `translateX(${closing ? width : 0}px)`;
    const surfaces = [
      [this._query<HTMLElement>("header"), this._headerMotion],
      [this._query<HTMLElement>(".history-panel"), this._panelMotion],
    ] as const;
    await Promise.all(
      surfaces.map(async ([surface, motion]) => {
        if (!surface || !this._presentation) return;
        const animation = motion.start(
          surface,
          {
            transform: [getComputedStyle(surface).transform, destination],
          },
          {
            duration: closing ? motionDurations.settle : motionDurations.layout,
            ease: closing ? motionEasings.standard : motionEasings.out,
          },
        );
        await animation.then(
          () => undefined,
          () => undefined,
        );
        if (generation !== this._generation) return;
        motion.cancel();
        surface.style.transform = destination;
      }),
    );
    return generation === this._generation;
  }

  public hostDisconnected(): void {
    this._generation += 1;
    this._headerMotion.cancel();
    this._panelMotion.cancel();
    this._hide();
    this._unobserve();
    this._closing = false;
    this._revealPromise = undefined;
  }

  private _query<T extends Element>(selector: string): T | undefined {
    return this._host.shadowRoot?.querySelector<T>(selector) ?? undefined;
  }

  private _observe(anchor: HTMLElement): void {
    this._unobserve();
    this._anchor = anchor;
    if (typeof ResizeObserver !== "undefined") {
      this._observer = new ResizeObserver(this._scheduleGeometry);
      this._observer.observe(anchor);
      for (const element of [
        this._query("header"),
        this._query(RECORDING_NAVIGATION_TAG),
      ]) {
        if (element) this._observer.observe(element);
      }
    }
    window.addEventListener("resize", this._scheduleGeometry);
    document.addEventListener("scroll", this._scheduleGeometry, true);
    window.visualViewport?.addEventListener("resize", this._scheduleGeometry);
    window.visualViewport?.addEventListener("scroll", this._scheduleGeometry);
  }

  private _unobserve(): void {
    this._observer?.disconnect();
    this._observer = undefined;
    this._anchor = undefined;
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
    window.removeEventListener("resize", this._scheduleGeometry);
    document.removeEventListener("scroll", this._scheduleGeometry, true);
    window.visualViewport?.removeEventListener(
      "resize",
      this._scheduleGeometry,
    );
    window.visualViewport?.removeEventListener(
      "scroll",
      this._scheduleGeometry,
    );
  }

  private readonly _scheduleGeometry = (): void => {
    this._frame ??= requestAnimationFrame(() => {
      this._frame = undefined;
      this._syncGeometry();
    });
  };

  private _syncGeometry(): void {
    const anchor = this._anchor;
    const dialog = this._query<HTMLDialogElement>("dialog");
    const media = this._query<HTMLElement>(".media");
    if (!anchor || !dialog || !media) return;
    const bounds = anchor.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    dialog.style.left = `${bounds.left}px`;
    dialog.style.top = `${bounds.top}px`;
    dialog.style.inlineSize = `${bounds.width}px`;
    dialog.style.blockSize = `${bounds.height}px`;
    const maximum = this._maximumMediaHeight();
    const width = media.getBoundingClientRect().width || bounds.width;
    this._defaultMediaRatio =
      Math.max(
        1,
        Math.min((width * 9) / 16 + 44, bounds.height * 0.45, maximum),
      ) / width;
    media.style.setProperty("--wzc-history-media-width", `${width}px`);
    media.style.setProperty(
      "--wzc-history-default-media-aspect-ratio",
      String(1 / this._defaultMediaRatio),
    );
    const size = this.resize.size;
    this.resize.setSize({
      heightRatio: size.resized ? size.heightRatio : this._defaultMediaRatio,
      resized: size.resized,
    });
    this._syncMediaViewport();
  }

  private _maximumMediaHeight(): number {
    const dialog = this._query<HTMLDialogElement>("dialog");
    const header = this._query<HTMLElement>("header");
    const navigation = this._query<HTMLElement>(RECORDING_NAVIGATION_TAG);
    return Math.max(
      1,
      (dialog?.getBoundingClientRect().height ?? 0) -
        (header?.getBoundingClientRect().height ?? 0) -
        (navigation?.getBoundingClientRect().height ?? 0) -
        44,
    );
  }

  private _maximumMediaHeightRatio(): number {
    const width =
      this._query<HTMLElement>(".media")?.getBoundingClientRect().width ?? 0;
    return width > 0
      ? this._maximumMediaHeight() / width
      : this._defaultMediaRatio;
  }

  private _syncMediaViewport(): void {
    this._query<HTMLElement>(".media-resize-handle")?.setAttribute(
      "aria-valuetext",
      this._options.heightLabel(this.resize.heightPercentage),
    );
    const media = this._query<HTMLElement>(".media");
    if (!media) return;
    const { width, height } = media.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    const viewportHeight = Math.max(1, height - 44);
    media.style.setProperty(
      "--wzc-recorded-media-viewport-max-block-size",
      `${viewportHeight}px`,
    );
    media.style.setProperty(
      "--wzc-recorded-media-presentation-aspect-ratio",
      String(width / viewportHeight),
    );
  }

  private _hide(): void {
    const dialog = this._query<HTMLDialogElement>("dialog");
    if (
      dialog &&
      this._presentation === "popover" &&
      dialog.matches(":popover-open")
    )
      dialog.hidePopover();
    else if (dialog?.open) dialog.close();
    this._presentation = undefined;
  }
}
