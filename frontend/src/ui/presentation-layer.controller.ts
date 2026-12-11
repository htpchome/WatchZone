import { CARD_PRESENTATION_CHANGE_EVENT, CARD_TAG } from "../core/constants";

/** Keeps an open surface above its card when Companion changes top-layer ownership. */
export class PresentationLayerController {
  private _card?: HTMLElement;
  private _dialog?: HTMLElement;
  private _scrimObserver?: ResizeObserver;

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
    if (dialog instanceof HTMLDialogElement && this._card) {
      this._syncScrim();
      if (typeof ResizeObserver === "function") {
        this._scrimObserver = new ResizeObserver(this._syncScrim);
        this._scrimObserver.observe(this._card);
      }
      window.addEventListener("resize", this._syncScrim);
      window.addEventListener("scroll", this._syncScrim, true);
    }
  }

  public deactivate(): void {
    this._scrimObserver?.disconnect();
    this._scrimObserver = undefined;
    window.removeEventListener("resize", this._syncScrim);
    window.removeEventListener("scroll", this._syncScrim, true);
    this._dialog?.style.removeProperty("--wzc-dialog-scrim-mask");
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
    this._syncScrim();
    this._layout();
  };

  private readonly _syncScrim = (): void => {
    if (!this._card || !this._dialog) return;
    if (
      !this._card.hasAttribute("data-wzc-card-scrim") &&
      !this._dialog.hasAttribute("data-wzc-card-scrim")
    ) {
      this._dialog.style.removeProperty("--wzc-dialog-scrim-mask");
      return;
    }
    const bounds = this._card.getBoundingClientRect();
    const radius =
      Number.parseFloat(getComputedStyle(this._card).borderTopLeftRadius) || 0;
    // Paint masking preserves the native backdrop's outside-dismiss hit area.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${window.innerWidth}" height="${window.innerHeight}"><rect x="${bounds.left}" y="${bounds.top}" width="${bounds.width}" height="${bounds.height}" rx="${radius}" fill="white"/></svg>`;
    this._dialog.style.setProperty(
      "--wzc-dialog-scrim-mask",
      `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    );
  };
}
