import type { ReactiveController, ReactiveControllerHost } from "lit";

const MODAL_INPUT_EVENTS = [
  "pointerdown",
  "pointermove",
  "pointerup",
  "pointercancel",
  "touchstart",
  "touchmove",
  "touchend",
  "touchcancel",
  "mousedown",
  "mousemove",
  "mouseup",
  "click",
  "dblclick",
  "wheel",
  "keydown",
  "keyup",
] as const;

/** Modal input belongs to the surface, including when it lives under a camera. */
export class ModalDialogInputController implements ReactiveController {
  public constructor(
    private readonly _host: HTMLElement & ReactiveControllerHost,
    private readonly _active: () => boolean = () => true,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    for (const type of MODAL_INPUT_EVENTS)
      this._host.addEventListener(type, this._stop, { passive: true });
  }

  public hostDisconnected(): void {
    for (const type of MODAL_INPUT_EVENTS)
      this._host.removeEventListener(type, this._stop);
  }

  private readonly _stop = (event: Event): void => {
    if (this._active()) event.stopPropagation();
  };
}
