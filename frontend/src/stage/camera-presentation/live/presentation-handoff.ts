import type { LivePresentationLease } from "../../../core/recording-history";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
} from "../../../ui/motion";

const BOUNDS_PROPERTIES = ["left", "top", "width", "height"] as const;

/** Presents one live element above an overlay without moving its DOM or media. */
export class CameraPresentationHandoff implements LivePresentationLease {
  public readonly ready: Promise<boolean>;
  private readonly _motion = new OwnedMotion();
  private readonly _originalStyles;
  private readonly _observer?: ResizeObserver;
  private _active = true;
  private _destination: "source" | "target" = "source";
  private _transitioning = false;
  private _generation = 0;
  private _frame?: number;

  public constructor(
    private readonly _presentation: HTMLElement,
    private readonly _source: HTMLElement,
    private readonly _target: HTMLElement,
    private readonly _released: () => void,
  ) {
    const sourceBounds = _presentation.getBoundingClientRect();
    this._originalStyles = BOUNDS_PROPERTIES.map((property) => ({
      property,
      value: _presentation.style.getPropertyValue(property),
      priority: _presentation.style.getPropertyPriority(property),
    }));
    _presentation.setAttribute("popover", "manual");
    this._applyBounds(sourceBounds);
    _presentation.showPopover();
    if (typeof ResizeObserver !== "undefined") {
      this._observer = new ResizeObserver(this._scheduleGeometry);
      this._observer.observe(_source);
      this._observer.observe(_target);
    }
    document.addEventListener("scroll", this._scheduleGeometry, true);
    window.addEventListener("resize", this._scheduleGeometry);
    window.visualViewport?.addEventListener("resize", this._scheduleGeometry);
    window.visualViewport?.addEventListener("scroll", this._scheduleGeometry);
    this.ready = Promise.resolve(this.active);
  }

  public get active(): boolean {
    return (
      this._active && this._presentation.isConnected && this._target.isConnected
    );
  }

  private get _returnBounds(): DOMRectReadOnly {
    return this._source.getBoundingClientRect();
  }

  public async transition(to: "source" | "target"): Promise<boolean> {
    if (!this.active) return false;
    const generation = ++this._generation;
    const from = this._presentation.getBoundingClientRect();
    const target =
      to === "source"
        ? this._returnBounds
        : this._target.getBoundingClientRect();
    if (target.width <= 0 || target.height <= 0) return false;
    this._destination = to;
    this._transitioning = true;
    this._motion.cancel();
    // This fixed top-layer surface is outside Stage flow. Motion changes only
    // its presentation bounds; the original Stage rectangle stays reserved.
    this._applyBounds(target);
    const animation = this._motion.start(
      this._presentation,
      {
        left: [from.left, target.left],
        top: [from.top, target.top],
        width: [from.width, target.width],
        height: [from.height, target.height],
      },
      {
        duration:
          to === "target" ? motionDurations.layout : motionDurations.settle,
        ease: motionEasings.standard,
      },
    );
    await animation.then(
      () => undefined,
      () => undefined,
    );
    if (!this.active || generation !== this._generation) return false;
    this._motion.cancel();
    this._transitioning = false;
    this._applyBounds(
      to === "source"
        ? this._returnBounds
        : this._target.getBoundingClientRect(),
    );
    return true;
  }

  public release(): Promise<boolean> {
    if (!this._active) return Promise.resolve(false);
    this._active = false;
    this._generation += 1;
    this._motion.cancel();
    this._observer?.disconnect();
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    document.removeEventListener("scroll", this._scheduleGeometry, true);
    window.removeEventListener("resize", this._scheduleGeometry);
    window.visualViewport?.removeEventListener(
      "resize",
      this._scheduleGeometry,
    );
    window.visualViewport?.removeEventListener(
      "scroll",
      this._scheduleGeometry,
    );
    if (this._presentation.matches(":popover-open"))
      this._presentation.hidePopover();
    this._presentation.removeAttribute("popover");
    for (const { property, value, priority } of this._originalStyles) {
      if (value)
        this._presentation.style.setProperty(property, value, priority);
      else this._presentation.style.removeProperty(property);
    }
    this._released();
    // Hide the covering sheet in this same task. Waiting for paints here would
    // expose an empty media placeholder above the already-restored live video.
    return Promise.resolve(this._presentation.isConnected);
  }

  private _applyBounds(bounds: DOMRectReadOnly): void {
    const style = this._presentation.style;
    style.left = `${bounds.left}px`;
    style.top = `${bounds.top}px`;
    style.width = `${bounds.width}px`;
    style.height = `${bounds.height}px`;
  }

  private readonly _scheduleGeometry = (): void => {
    if (!this.active || this._frame !== undefined) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      if (!this.active || this._transitioning) return;
      const bounds =
        this._destination === "source"
          ? this._returnBounds
          : this._target.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) void this.release();
      else this._applyBounds(bounds);
    });
  };
}
