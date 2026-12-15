import { CARD_PRESENTATION_CHANGE_EVENT, CARD_TAG } from "../core/constants";

/** Keeps an open surface above its card when Companion changes top-layer ownership. */
export class PresentationLayerController {
  private _card?: HTMLElement;
  private _dialog?: HTMLElement;

  public constructor(
    private readonly _host: HTMLElement,
    private readonly _layout: () => void,
  ) {}

  public get ownerCard(): HTMLElement | undefined {
    let current: Element | null = this._host;
    while (current) {
      if (current instanceof HTMLElement && current.localName === CARD_TAG)
        return current;
      const root = current.getRootNode();
      current =
        current.parentElement ??
        (root instanceof ShadowRoot ? root.host : null);
    }
    return undefined;
  }

  public activate(dialog: HTMLElement): void {
    this.deactivate();
    this._dialog = dialog;
    this._card = this.ownerCard;
    this._card?.addEventListener(CARD_PRESENTATION_CHANGE_EVENT, this._restore);
  }

  public deactivate(): void {
    this._card?.removeEventListener(
      CARD_PRESENTATION_CHANGE_EVENT,
      this._restore,
    );
    this._card = undefined;
    this._dialog = undefined;
  }

  private readonly _restore = (): void => {
    const dialog = this._dialog;
    if (!dialog?.isConnected) return;
    // Reorder the existing surface; retain its DOM and feature state.
    if (
      dialog.hasAttribute("popover") &&
      typeof dialog.showPopover === "function"
    ) {
      if (dialog.matches(":popover-open")) dialog.hidePopover();
      dialog.showPopover();
    } else if (dialog instanceof HTMLDialogElement) {
      if (dialog.matches(":modal")) {
        dialog.close();
        dialog.showModal();
      } else if (!dialog.open) dialog.show();
    }
    this._layout();
  };
}
