import type { ReactiveController, ReactiveControllerHost } from "lit";

import { ZoomTransformController } from "./transform.controller";
import {
  mediaInteractionOriginatesFromControl,
  ZoomTouchGestureInterpreter,
} from "./touch-gesture";

const DOUBLE_ACTIVATION_DELAY_MS = 450;
const DOUBLE_ACTIVATION_DISTANCE_PX = 48;
const NATIVE_DOUBLE_CLICK_SUPPRESSION_MS = 800;

interface CompletedActivation {
  readonly time: number;
  readonly x: number;
  readonly y: number;
}

export interface ZoomControllerOptions {
  readonly deferSingleActivation?: boolean;
  readonly onActivation?: (
    input: "pointer" | "touch",
    doubleActivation: boolean,
  ) => void;
  readonly onTouchInteraction?: () => void;
}

/** Public attachment and lifecycle boundary for one local zoomable surface. */
export class ZoomController implements ReactiveController {
  private _surface?: HTMLElement;
  private _active = true;
  private _lastActivation?: CompletedActivation;
  private _lastZoomActivationTime = Number.NEGATIVE_INFINITY;
  private _touchClickPending = false;
  private _touchDoubleActivationPending = false;
  private _ignoreClick = false;
  private _singleActivationTimer?: ReturnType<typeof setTimeout>;
  private _pendingSingleInput?: "pointer" | "touch";
  private readonly _touch: ZoomTouchGestureInterpreter;
  private readonly _zoom: ZoomTransformController;

  public constructor(
    host: ReactiveControllerHost,
    private readonly _options: ZoomControllerOptions = {},
  ) {
    host.addController(this);
    this._zoom = new ZoomTransformController(host);
    this._touch = new ZoomTouchGestureInterpreter(this._zoom);
  }

  public get interacting(): boolean {
    return this._zoom.interacting;
  }

  public get pannable(): boolean {
    return this._zoom.pannable;
  }

  public get scale(): number {
    return this._zoom.scale;
  }

  public get stageResizeActive(): boolean {
    return this._zoom.stageResizeActive;
  }

  /**
   * The sole DOM attachment boundary for media interaction.
   *
   * The viewport owns input and clipping. The presentation target is one
   * stable wrapper inside that viewport and is the only transformed node.
   */
  public attach(
    surface: HTMLElement | undefined,
    presentationTarget: HTMLElement | undefined = surface,
  ): void {
    if (surface !== this._surface) {
      this._detachSurface();
      this._surface = surface;
      this._attachSurface();
    }
    this._zoom.attach(surface, presentationTarget);
  }

  public setBasePresentationScale(scale: number): void {
    this._zoom.setBasePresentationScale(scale);
  }

  public setFullscreenFit(fit: "cover" | "contain" | undefined): void {
    this._zoom.setFullscreenFit(fit);
  }

  public setMediaDimensions(width: number, height: number): void {
    this._zoom.setMediaDimensions(width, height);
  }

  public beginStageResizeReturn(): void {
    this._zoom.beginStageResizeReturn();
  }

  public updateStageResizeReturn(progress: number): void {
    this._zoom.updateStageResizeReturn(progress);
  }

  public configure(key: string | undefined): void {
    this._resetActivationState();
    this._touch.reset();
    this._zoom.configure(key);
  }

  /** Transfers interaction ownership at a camera-selection boundary. */
  public setActive(active: boolean): void {
    if (this._active === active) return;
    this._active = active;
    this._resetActivationState();
    this._touch.reset();
    this._zoom.cancelInteraction();
    if (!active) this._zoom.reset();
  }

  public resetZoom(): void {
    this._resetActivationState();
    this._touch.reset();
    this._zoom.reset();
  }

  public zoomBy(direction: "in" | "out"): void {
    this._zoom.zoomBy(direction);
  }

  public endStageResizeReturn(): void {
    this._zoom.endStageResizeReturn();
  }

  public hostDisconnected(): void {
    this._resetActivationState();
    this._touch.reset();
    this._detachSurface();
    this._surface = undefined;
  }

  public readonly handlePointerDown = (event: PointerEvent): void => {
    this._touchClickPending = false;
    this._touchDoubleActivationPending = false;
    this._ignoreClick = false;
    if (mediaInteractionOriginatesFromControl(event)) this._clearActivation();
    if (this._touch.handlePointerDown(event)) return;
    this._zoom.handlePointerDown(event);
  };

  public readonly handlePointerMove = (event: PointerEvent): void => {
    if (this._touch.handlePointerMove(event)) {
      if (this._zoom.gestureMoved) this._clearActivation();
      if (this._zoom.interacting) this._options.onTouchInteraction?.();
      return;
    }
    this._zoom.handlePointerMove(event);
    if (this._zoom.gestureMoved) {
      this._ignoreClick = true;
      this._clearActivation();
    }
  };

  public readonly handlePointerUp = (event: PointerEvent): void => {
    if (this._touch.handlePointerUp(event)) {
      if (this._touch.consumeSurfaceActivation()) {
        this._touchClickPending = true;
        const doubleActivation = this._completeActivation(
          event.clientX,
          event.clientY,
        );
        this._touchDoubleActivationPending = doubleActivation;
        if (doubleActivation) {
          this._options.onActivation?.("touch", true);
          event.preventDefault();
        }
      } else this._ignoreClick = true;
      this._surface?.blur();
      return;
    }
    this._zoom.handlePointerUp(event);
  };

  public readonly handlePointerCancel = (event: PointerEvent): void => {
    this._touchClickPending = false;
    this._ignoreClick = true;
    this._clearActivation();
    if (this._touch.handlePointerCancel(event)) return;
    this._zoom.handlePointerCancel(event);
  };

  public readonly handleLostPointerCapture = (event: PointerEvent): void => {
    if (this._touch.handleLostPointerCapture(event)) {
      this._touchClickPending = false;
      this._ignoreClick = true;
      this._clearActivation();
      return;
    }
    this._zoom.handleLostPointerCapture(event);
  };

  public readonly handleClick = (event: MouseEvent): void => {
    if (this._touchClickPending) {
      this._touchClickPending = false;
      // Reveal only after this click's target is fixed, so the first touch
      // cannot activate a control that it has just made visible.
      if (!this._touchDoubleActivationPending) this._singleActivation("touch");
      this._touchDoubleActivationPending = false;
      return;
    }
    if (mediaInteractionOriginatesFromControl(event)) {
      this._clearActivation();
      return;
    }
    if (this._ignoreClick) {
      this._ignoreClick = false;
      return;
    }
    const doubleActivation = this._completeActivation(
      event.clientX,
      event.clientY,
    );
    if (doubleActivation) event.preventDefault();
    if (doubleActivation) this._options.onActivation?.("pointer", true);
    else this._singleActivation("pointer");
  };

  public readonly handleWheel = (event: WheelEvent): void => {
    if (!mediaInteractionOriginatesFromControl(event))
      this._zoom.handleWheel(event);
  };

  public readonly handleKeyDown = (event: KeyboardEvent): void =>
    this._zoom.handleKeyDown(event);

  private _attachSurface(): void {
    const surface = this._surface;
    if (!surface) return;
    surface.addEventListener("pointerdown", this.handlePointerDown);
    surface.addEventListener("pointermove", this.handlePointerMove);
    surface.addEventListener("pointerup", this.handlePointerUp);
    surface.addEventListener("pointercancel", this.handlePointerCancel);
    surface.addEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
    );
    surface.addEventListener("click", this.handleClick);
    surface.addEventListener("click", this._consumeZoomTouchClick, true);
    surface.addEventListener("wheel", this.handleWheel);
    surface.addEventListener("keydown", this.handleKeyDown);
    surface.addEventListener("dblclick", this._preventNativeDoubleClick, true);
  }

  private _detachSurface(): void {
    const surface = this._surface;
    if (!surface) return;
    surface.removeEventListener("pointerdown", this.handlePointerDown);
    surface.removeEventListener("pointermove", this.handlePointerMove);
    surface.removeEventListener("pointerup", this.handlePointerUp);
    surface.removeEventListener("pointercancel", this.handlePointerCancel);
    surface.removeEventListener(
      "lostpointercapture",
      this.handleLostPointerCapture,
    );
    surface.removeEventListener("click", this.handleClick);
    surface.removeEventListener("click", this._consumeZoomTouchClick, true);
    surface.removeEventListener("wheel", this.handleWheel);
    surface.removeEventListener("keydown", this.handleKeyDown);
    surface.removeEventListener(
      "dblclick",
      this._preventNativeDoubleClick,
      true,
    );
  }

  private readonly _preventNativeDoubleClick = (event: MouseEvent): void => {
    if (mediaInteractionOriginatesFromControl(event)) {
      this._clearActivation();
      return;
    }
    if (
      performance.now() - this._lastZoomActivationTime <=
      NATIVE_DOUBLE_CLICK_SUPPRESSION_MS
    ) {
      event.preventDefault();
    } else {
      this._clearActivation();
      this._zoom.handleDoubleClick(event);
      if (this._options.deferSingleActivation)
        this._options.onActivation?.("pointer", true);
    }
    event.stopPropagation();
  };

  private readonly _consumeZoomTouchClick = (event: MouseEvent): void => {
    if (!this._touchClickPending || !this._touchDoubleActivationPending) return;
    this._touchClickPending = false;
    this._touchDoubleActivationPending = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private _completeActivation(clientX: number, clientY: number): boolean {
    const now = performance.now();
    const previous = this._lastActivation;
    if (
      !previous ||
      now - previous.time > DOUBLE_ACTIVATION_DELAY_MS ||
      Math.hypot(clientX - previous.x, clientY - previous.y) >
        DOUBLE_ACTIVATION_DISTANCE_PX
    ) {
      this._lastActivation = {
        time: now,
        x: clientX,
        y: clientY,
      };
      return false;
    }

    this._cancelSingleActivation();
    this._lastActivation = undefined;
    this._lastZoomActivationTime = now;
    this._zoom.toggleAt(clientX, clientY);
    return true;
  }

  private _singleActivation(input: "pointer" | "touch"): void {
    if (!this._options.deferSingleActivation) {
      this._options.onActivation?.(input, false);
      return;
    }
    const previousInput = this._pendingSingleInput;
    this._cancelSingleActivation();
    if (previousInput) this._options.onActivation?.(previousInput, false);
    this._pendingSingleInput = input;
    const delay = Math.max(
      0,
      DOUBLE_ACTIVATION_DELAY_MS -
        (performance.now() - (this._lastActivation?.time ?? performance.now())),
    );
    this._singleActivationTimer = setTimeout(() => {
      this._singleActivationTimer = undefined;
      this._pendingSingleInput = undefined;
      this._lastActivation = undefined;
      this._options.onActivation?.(input, false);
    }, delay);
  }
  private _cancelSingleActivation(): void {
    clearTimeout(this._singleActivationTimer);
    this._singleActivationTimer = undefined;
    this._pendingSingleInput = undefined;
  }
  private _clearActivation(): void {
    this._cancelSingleActivation();
    this._lastActivation = undefined;
  }

  private _resetActivationState(): void {
    this._clearActivation();
    this._lastZoomActivationTime = Number.NEGATIVE_INFINITY;
    this._touchClickPending = false;
    this._touchDoubleActivationPending = false;
    this._ignoreClick = false;
  }
}
