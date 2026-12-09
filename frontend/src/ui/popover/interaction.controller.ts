import type { ReactiveController, ReactiveControllerHost } from "lit";

/** Owns outside-dismiss, Escape, and trigger-focus restoration for popovers. */
export class PopoverInteractionController implements ReactiveController {
  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _open: () => boolean,
    private readonly _setOpen: (
      open: boolean,
      reason: "outside" | "escape",
    ) => void,
    private readonly _triggerSelector: string,
    private readonly _enabled: () => boolean = () => true,
    private readonly _insideSelector?: string,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    document.addEventListener("pointerdown", this._handleDocumentPointerDown);
    document.addEventListener("keydown", this._handleDocumentKeyDown);
  }

  public hostDisconnected(): void {
    document.removeEventListener(
      "pointerdown",
      this._handleDocumentPointerDown,
    );
    document.removeEventListener("keydown", this._handleDocumentKeyDown);
  }

  private readonly _handleDocumentPointerDown = (event: PointerEvent): void => {
    if (
      !this._enabled() ||
      !this._open() ||
      event
        .composedPath()
        .includes(
          this._insideSelector
            ? (this._host.shadowRoot?.querySelector(this._insideSelector) ??
                this._host)
            : this._host,
        )
    )
      return;
    this._setOpen(false, "outside");
  };

  private readonly _handleDocumentKeyDown = (event: KeyboardEvent): void => {
    if (!this._enabled() || !this._open() || event.key !== "Escape") return;
    event.preventDefault();
    this._setOpen(false, "escape");
    this._host.shadowRoot
      ?.querySelector<HTMLElement>(this._triggerSelector)
      ?.focus();
  };
}
