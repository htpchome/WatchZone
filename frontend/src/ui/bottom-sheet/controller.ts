import { motionDurations, motionEasings, OwnedMotion } from "../motion";

interface SheetGesture {
  readonly pointerId: number;
  readonly startY: number;
}

const MIN_CLOSE_DISTANCE_PX = 72;
const CLOSE_DISTANCE_RATIO = 0.25;
const MAX_CLOSE_DISTANCE_PX = 180;

/** Owns sheet entrance, directional swipe dismissal, and lifecycle cleanup. */
export class BottomSheetController {
  private _activeSurface?: HTMLElement;
  private _closing = false;
  private _dragFrame?: number;
  private _gesture?: SheetGesture;
  private readonly _motion = new OwnedMotion();
  private _offset = 0;
  private _pendingOffset = 0;
  private _transitionGeneration = 0;

  public constructor(
    private readonly _enabled: () => boolean,
    private readonly _surface: () => HTMLElement | null,
    private readonly _dismiss: () => void,
    private readonly _direction: 1 | -1 = 1,
  ) {}

  public open(): void {
    if (!this._enabled()) return;
    const surface = this._surface();
    if (!surface || surface === this._activeSurface || this._closing) return;
    this._activeSurface = surface;
    // Keep automatic dialog focus off the close control. Keyboard Tab still
    // enters the ordinary controls and retains their focus-visible styling.
    surface.tabIndex = -1;
    surface.focus({ preventScroll: true });
    const height = surface.getBoundingClientRect().height;
    const generation = ++this._transitionGeneration;
    this._offset = 0;
    surface.style.transform = `translateY(${height * this._direction}px)`;
    this._motion.start(
      surface,
      {
        transform: [
          `translateY(${height * this._direction}px)`,
          "translateY(0px)",
        ],
      },
      {
        duration: motionDurations.layout,
        ease: motionEasings.out,
        onComplete: () => {
          if (
            generation !== this._transitionGeneration ||
            surface !== this._activeSurface
          ) {
            return;
          }
          this._motion.cancel();
          surface.style.transform = "translateY(0px)";
        },
      },
    );
  }

  public requestClose(): void {
    if (!this._enabled()) {
      this._dismiss();
      return;
    }
    void this._close();
  }

  public deactivate(): void {
    this._transitionGeneration += 1;
    this._motion.cancel();
    this._cancelGesture();
    this._activeSurface?.style.removeProperty("transform");
    this._activeSurface = undefined;
    this._closing = false;
    this._offset = 0;
  }

  public disconnect(): void {
    this.deactivate();
  }

  public readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this._enabled() || event.button !== 0 || this._closing) return;
    const handle = event.currentTarget as HTMLElement;
    event.preventDefault();
    this._transitionGeneration += 1;
    this._motion.cancel();
    this._offset = Math.max(0, this._offset);
    this._pendingOffset = this._offset;
    this._gesture = { pointerId: event.pointerId, startY: event.clientY };
    handle.setPointerCapture(event.pointerId);
  };

  public readonly handlePointerMove = (event: PointerEvent): void => {
    const gesture = this._gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    this._pendingOffset = Math.max(
      0,
      (event.clientY - gesture.startY) * this._direction,
    );
    this._dragFrame ??= requestAnimationFrame(this._commitGestureOffset);
  };

  public readonly handlePointerUp = (event: PointerEvent): void => {
    const gesture = this._gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    this._flushGestureOffset();
    this._gesture = undefined;
    const handle = event.currentTarget as HTMLElement;
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    const surface = this._surface();
    if (!surface) return;
    const threshold = Math.min(
      MAX_CLOSE_DISTANCE_PX,
      Math.max(
        MIN_CLOSE_DISTANCE_PX,
        surface.getBoundingClientRect().height * CLOSE_DISTANCE_RATIO,
      ),
    );
    if (this._offset >= threshold) {
      this.requestClose();
      return;
    }
    this._settleOpen();
  };

  public readonly handlePointerCancel = (event: PointerEvent): void => {
    if (this._gesture?.pointerId !== event.pointerId) return;
    this._cancelGesture();
    this._settleOpen();
  };

  private async _close(): Promise<void> {
    const surface = this._surface();
    if (!surface || this._closing) return;
    this._closing = true;
    this._cancelGesture();
    const generation = ++this._transitionGeneration;
    const height = surface.getBoundingClientRect().height;
    const animation = this._motion.start(
      surface,
      {
        transform: [
          `translateY(${Math.max(0, this._offset) * this._direction}px)`,
          `translateY(${height * this._direction}px)`,
        ],
      },
      {
        duration: motionDurations.settle,
        ease: motionEasings.out,
      },
    );
    await animation.then(
      () => undefined,
      () => undefined,
    );
    if (generation !== this._transitionGeneration) return;
    this._motion.cancel();
    surface.style.removeProperty("transform");
    this._activeSurface = undefined;
    this._closing = false;
    this._offset = 0;
    this._dismiss();
  }

  private _settleOpen(): void {
    const surface = this._surface();
    if (!surface || this._closing) return;
    const generation = ++this._transitionGeneration;
    this._motion.start(
      surface,
      {
        transform: [
          `translateY(${Math.max(0, this._offset) * this._direction}px)`,
          "translateY(0px)",
        ],
      },
      {
        duration: motionDurations.settle,
        ease: motionEasings.standard,
        onComplete: () => {
          if (
            generation !== this._transitionGeneration ||
            surface !== this._activeSurface
          ) {
            return;
          }
          this._offset = 0;
          this._motion.cancel();
          surface.style.transform = "translateY(0px)";
        },
      },
    );
  }

  private readonly _commitGestureOffset = (): void => {
    this._dragFrame = undefined;
    this._offset = this._pendingOffset;
    const surface = this._surface();
    if (surface)
      surface.style.transform = `translateY(${this._offset * this._direction}px)`;
  };

  private _flushGestureOffset(): void {
    if (this._dragFrame !== undefined) {
      cancelAnimationFrame(this._dragFrame);
      this._dragFrame = undefined;
    }
    this._commitGestureOffset();
  }

  private _cancelGesture(): void {
    if (this._dragFrame !== undefined) cancelAnimationFrame(this._dragFrame);
    this._dragFrame = undefined;
    const gesture = this._gesture;
    const handle = this._surface()?.querySelector<HTMLElement>(
      ".wzc-bottom-sheet-handle",
    );
    if (gesture && handle?.hasPointerCapture(gesture.pointerId)) {
      handle.releasePointerCapture(gesture.pointerId);
    }
    this._gesture = undefined;
    this._pendingOffset = this._offset;
  }
}
