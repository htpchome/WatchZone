import type { ReactiveController, ReactiveControllerHost } from "lit";

export const MEDIA_OVERLAY_HIDE_DELAY_MS = 2500;

export interface MediaOverlayVisibilityOptions {
  readonly dismissOnOutsidePointer?: boolean;
  readonly hideAfterDelayWhileHovered?: boolean;
  readonly revealOnPointerDown?: boolean;
  readonly pointerLeaveDelayMs?: number;
  readonly onVisibilityChange?: (visible: boolean) => void;
}

/** Owns transient pointer visibility without coupling timers to rendering. */
export class MediaOverlayVisibilityController implements ReactiveController {
  public sourceVisible = false;
  public visible = false;

  private _active = true;
  private _focused = false;
  private _hasConnected = false;
  private readonly _holds = new Set<symbol>();
  private _hideTimer?: ReturnType<typeof setTimeout>;
  private _hovered = false;
  private _dismissedBySurface = false;
  private _interactionRoot?: HTMLElement;
  private _interactionEnabled = true;
  private _pointerFocusPending = false;
  private _pointerLeaveGeneration = 0;
  private _pointerLeaveFrame?: number;
  private _outsidePointerTimer?: ReturnType<typeof setTimeout>;

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _options: MediaOverlayVisibilityOptions = {},
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    const reconnecting = this._hasConnected;
    this._hasConnected = true;
    if (reconnecting) this.reveal();
    if (this._options.dismissOnOutsidePointer) {
      document.addEventListener("pointerdown", this._handleDocumentPointerDown);
    }
  }

  public hostDisconnected(): void {
    document.removeEventListener(
      "pointerdown",
      this._handleDocumentPointerDown,
    );
    if (this._outsidePointerTimer !== undefined) {
      clearTimeout(this._outsidePointerTimer);
      this._outsidePointerTimer = undefined;
    }
    this._resetInteraction();
    this.hide();
  }

  /** Supplies the local presentation boundary for outside-pointer policy. */
  public attach(interactionRoot: HTMLElement | undefined): void {
    this._interactionRoot = interactionRoot;
  }

  /** Clears transient interaction whenever presentation ownership changes. */
  public setActive(active: boolean): void {
    if (this._active === active) return;
    this._active = active;
    this._resetInteraction();
    if (!active) this.hide();
  }

  /** Ignores presentation input until its owner declares interaction ready. */
  public setInteractionEnabled(enabled: boolean): void {
    if (this._interactionEnabled === enabled) return;
    this._interactionEnabled = enabled;
    this._resetInteraction(false);
  }

  public revealSource(): void {
    if (!this._active) return;
    this._clearHideTimer();
    this.sourceVisible = true;
    this._host.requestUpdate();
    this._scheduleHide();
  }

  public reveal(): void {
    this._dismissedBySurface = false;
    this._show();
    this._scheduleHide();
  }

  /** Explicit live-video dismissal wins over the existing pointer hover. */
  public toggleFromSurface(input: "pointer" | "touch"): void {
    if (!this._interactionEnabled || !this._active) return;
    if (this.visible) {
      this.dismissFromSurface();
    } else if (input === "touch") this.revealFromTouch();
    else this.reveal();
  }

  public dismissFromSurface(): void {
    if (!this._interactionEnabled || !this._active) return;
    this._dismissedBySurface = true;
    this._focused = false;
    this.hide();
  }

  /** Touch must use its timer even after a browser leaves stale hover/focus. */
  public revealFromTouch(): void {
    if (!this._interactionEnabled) return;
    this._hovered = false;
    this._focused = false;
    this.reveal();
  }

  /** Pan and pinch may refresh visibility, but do not undo explicit dismissal. */
  public revealFromTouchGesture(): void {
    if (!this._dismissedBySurface) this.revealFromTouch();
  }

  public hide(): void {
    this._clearHideTimer();
    if (!this.visible && !this.sourceVisible) return;
    this.visible = false;
    this.sourceVisible = false;
    this._options.onVisibilityChange?.(false);
    this._host.requestUpdate();
  }

  public hold(): (options?: { readonly scheduleHide?: boolean }) => void {
    if (!this._active) return () => undefined;
    const hold = Symbol("media-overlay-hold");
    this._holds.add(hold);
    this._dismissedBySurface = false;
    this._show();
    return (options) => {
      if (!this._holds.delete(hold)) return;
      if (options?.scheduleHide !== false) this._scheduleHide();
    };
  }

  public readonly handlePointerEnter = (event: PointerEvent): void => {
    if (!this._interactionEnabled) return;
    if (event.pointerType === "touch") return;
    this._interactionRoot = event.currentTarget as HTMLElement;
    this._dismissedBySurface = false;
    this._hovered = true;
    this._show();
    if (this._options.hideAfterDelayWhileHovered) this._scheduleHide();
  };

  public readonly handlePointerLeave = (event: PointerEvent): void => {
    if (!this._interactionEnabled) return;
    if (event.pointerType === "touch") return;
    this._hovered = false;
    this._clearHideTimer();
    const generation = ++this._pointerLeaveGeneration;
    this._clearPointerLeaveFrame();
    this._pointerLeaveFrame = requestAnimationFrame(() => {
      this._pointerLeaveFrame = undefined;
      if (
        generation !== this._pointerLeaveGeneration ||
        this._hovered ||
        this._focused ||
        this._holds.size > 0
      )
        return;
      const delay = this._options.pointerLeaveDelayMs ?? 0;
      if (delay > 0) this._scheduleHide(delay);
      else this.hide();
    });
  };

  public readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this._interactionEnabled) return;
    if (event.pointerType === "touch") return;
    if (this._dismissedBySurface) return;
    this._interactionRoot = event.currentTarget as HTMLElement;
    this._hovered = true;
    this._show();
    if (this._options.hideAfterDelayWhileHovered) this._scheduleHide();
  };

  public readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this._interactionEnabled) return;
    // Touch interpretation is centralized by the Zoom feature when present.
    // This controller owns visibility policy and its timer, not gestures.
    if (event.pointerType === "touch") return;
    this._interactionRoot = event.currentTarget as HTMLElement;
    // Pointer-origin focus must not pin the overlay open after pointer exit.
    this._focused = false;
    this._pointerFocusPending = true;
    queueMicrotask(() => {
      this._pointerFocusPending = false;
    });
    if (
      this._options.revealOnPointerDown !== false &&
      !this._dismissedBySurface
    )
      this._show();
  };

  public readonly handlePointerEnd = (event: PointerEvent): void => {
    if (!this._interactionEnabled) return;
    if (event.pointerType === "touch") return;
  };

  public readonly handleFocusIn = (event: FocusEvent): void => {
    if (!this._interactionEnabled) return;
    if (this._pointerFocusPending) return;
    const target = event.composedPath?.()[0] ?? event.target;
    // Only keyboard-visible focus may hold an overlay. Pointer-created focus
    // is deliberately transient, especially on touch browsers.
    if (target instanceof HTMLElement && !target.matches(":focus-visible")) {
      return;
    }
    this._focused = true;
    this._dismissedBySurface = false;
    this._show();
  };

  public readonly handleFocusOut = (event: FocusEvent): void => {
    if (!this._interactionEnabled) return;
    const container = event.currentTarget as Node | null;
    if (container?.contains(event.relatedTarget as Node | null)) return;
    this._focused = false;
    this._scheduleHide();
  };

  private _show(): void {
    if (!this._active) return;
    this._clearPointerLeaveFrame();
    this._pointerLeaveGeneration += 1;
    this._clearHideTimer();
    if (this.visible && this.sourceVisible) return;
    this.visible = true;
    this.sourceVisible = true;
    this._options.onVisibilityChange?.(true);
    this._host.requestUpdate();
  }

  private _scheduleHide(delay = MEDIA_OVERLAY_HIDE_DELAY_MS): void {
    this._clearHideTimer();
    if (
      (this._hovered && !this._options.hideAfterDelayWhileHovered) ||
      this._focused ||
      this._holds.size > 0
    )
      return;
    this._hideTimer = setTimeout(() => {
      this._hideTimer = undefined;
      if (
        (this._hovered && !this._options.hideAfterDelayWhileHovered) ||
        this._focused ||
        this._holds.size > 0
      ) {
        return;
      }
      this.visible = false;
      this.sourceVisible = false;
      this._options.onVisibilityChange?.(false);
      this._host.requestUpdate();
    }, delay);
  }

  private _clearHideTimer(): void {
    if (this._hideTimer === undefined) return;
    clearTimeout(this._hideTimer);
    this._hideTimer = undefined;
  }

  private _clearPointerLeaveFrame(): void {
    if (this._pointerLeaveFrame === undefined) return;
    cancelAnimationFrame(this._pointerLeaveFrame);
    this._pointerLeaveFrame = undefined;
  }

  private _resetInteraction(clearHolds = true): void {
    this._clearPointerLeaveFrame();
    this._pointerLeaveGeneration += 1;
    this._clearHideTimer();
    this._focused = false;
    this._hovered = false;
    this._dismissedBySurface = false;
    if (clearHolds) this._holds.clear();
    this._interactionRoot = undefined;
    this._pointerFocusPending = false;
  }

  private readonly _handleDocumentPointerDown = (event: PointerEvent): void => {
    if (this._outsidePointerTimer !== undefined) {
      clearTimeout(this._outsidePointerTimer);
      this._outsidePointerTimer = undefined;
    }
    if (
      !this._interactionRoot ||
      event.composedPath().includes(this._interactionRoot)
    ) {
      return;
    }
    this._outsidePointerTimer = setTimeout(() => {
      this._outsidePointerTimer = undefined;
      this.hide();
    }, 0);
  };
}
