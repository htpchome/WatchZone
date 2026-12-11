import type { ReactiveController, ReactiveControllerHost } from "lit";
import { ModalDialogInputController } from "../modal-dialog-input.controller";
import { PresentationLayerController } from "../presentation-layer.controller";
import { centerDialogOnCard } from "./dialog-position";

/** Optional card-centered modal presentation for existing popover content. */
export class CardModalController implements ReactiveController {
  private _dialog?: HTMLDialogElement;
  private _observer?: ResizeObserver;
  private _frame?: number;
  private readonly _layer: PresentationLayerController;

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _enabled: () => boolean,
    private readonly _open: () => boolean,
  ) {
    this._layer = new PresentationLayerController(_host, this._position);
    new ModalDialogInputController(_host, _enabled);
    _host.addController(this);
  }

  public hostUpdated(): void {
    const dialog =
      this._enabled() && this._open()
        ? this._host.shadowRoot?.querySelector<HTMLDialogElement>(
            "dialog.card-modal",
          )
        : undefined;
    if (!dialog) {
      this.hostDisconnected();
      return;
    }
    if (this._dialog !== dialog) {
      this.hostDisconnected();
      this._dialog = dialog;
      this._layer.activate(dialog);
      window.addEventListener("resize", this._schedule);
      window.addEventListener("scroll", this._schedule, true);
      if (typeof ResizeObserver === "function") {
        this._observer = new ResizeObserver(this._schedule);
        this._observer.observe(dialog);
        const card = this._layer.ownerCard;
        if (card) this._observer.observe(card);
      }
    }
    if (!dialog.matches(":modal")) {
      if (dialog.open) dialog.close();
      dialog.showModal();
      dialog.focus({ preventScroll: true });
    }
    this._position();
  }

  public hostDisconnected(): void {
    this._observer?.disconnect();
    this._observer = undefined;
    this._layer.deactivate();
    this._dialog?.style.removeProperty("--wzc-card-modal-max-inline-size");
    this._dialog = undefined;
    window.removeEventListener("resize", this._schedule);
    window.removeEventListener("scroll", this._schedule, true);
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
  }

  private readonly _schedule = (): void => {
    if (this._frame !== undefined) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      this._position();
    });
  };

  private readonly _position = (): void => {
    const dialog = this._dialog;
    if (!dialog?.open) return;
    const card = this._layer.ownerCard;
    if (card)
      dialog.style.setProperty(
        "--wzc-card-modal-max-inline-size",
        `${Math.max(0, Math.min(card.getBoundingClientRect().width, window.innerWidth) - 16)}px`,
      );
    centerDialogOnCard(this._host, dialog);
  };
}
