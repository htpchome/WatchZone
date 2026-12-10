import {
  html,
  LitElement,
  nothing,
  type TemplateResult,
  type CSSResultGroup,
  type PropertyDeclarations,
} from "lit";
import { CLIENT_PROFILE } from "../core/client-profile";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { renderIcon } from "./icons";
import {
  BottomSheetController,
  bottomSheetStyles,
  renderBottomSheetHandle,
} from "./bottom-sheet";
import { modalDialogStyles } from "./modal-dialog.styles";
import { ModalDialogInputController } from "./modal-dialog-input.controller";
import { centerDialogOnCard } from "./popover/dialog-position";
import { PresentationLayerController } from "./presentation-layer.controller";
import { taskDialogStyles } from "./task-dialog.styles";

/** Shared task-modal lifecycle; concrete tasks own their input and commands. */
export abstract class TaskDialog extends LitElement {
  public static properties: PropertyDeclarations = {
    active: { attribute: false, type: Boolean },
    pending: { attribute: false, type: Boolean },
    localize: { attribute: false },
  };
  public active = false;
  public pending = false;
  public localize: LocalizeFunction = englishLocalize;
  protected abstract get heading(): string;
  protected abstract renderBody(): TemplateResult;
  protected abstract dismissed(): void;
  protected opened(): void {}
  private readonly _modalInput = new ModalDialogInputController(this);
  private readonly _layer = new PresentationLayerController(this, () =>
    this._position(),
  );
  private _positionObserver?: ResizeObserver;
  private _positionFrame?: number;
  private _sheetAction?: () => void;
  private readonly _bottomSheet = new BottomSheetController(
    () => CLIENT_PROFILE.isPhone && !this.pending,
    () => this.renderRoot.querySelector("dialog"),
    () => this._finishSheetAction(),
  );
  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("active") && this.active) {
      this._sheetAction = undefined;
      this.opened();
    }
  }
  protected render() {
    return html`<dialog
      data-media-touch-ignore
      aria-labelledby="task-heading"
      class=${CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
      @cancel=${this._cancel}
      @close=${this._closed}
      @click=${this._backdropClick}
    >
      ${CLIENT_PROFILE.isPhone ? renderBottomSheetHandle(this._bottomSheet) : nothing}
      <header>
        <button
          class="close"
          type="button"
          title=${this.localize("common.close")}
          aria-label=${this.localize("common.close")}
          ?disabled=${this.pending}
          @click=${this._cancel}
        >
          ${renderIcon("close")}
        </button>
        <h2 id="task-heading">${this.heading}</h2>
      </header>
      ${this.renderBody()}
    </dialog>`;
  }
  protected updated(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("active")) {
      const dialog = this.renderRoot.querySelector("dialog");
      if (!dialog) return;
      if (this.active && !dialog.open) {
        dialog.showModal();
        this._layer.activate(dialog);
        if (!CLIENT_PROFILE.isPhone) {
          if (typeof ResizeObserver === "function") {
            this._positionObserver = new ResizeObserver(this._queuePosition);
            this._positionObserver.observe(dialog);
            const card = this._layer.ownerCard;
            if (card) this._positionObserver.observe(card);
          }
          window.addEventListener("resize", this._position);
          window.addEventListener("scroll", this._position, {
            capture: true,
            passive: true,
          });
          this._position();
        }
        this._bottomSheet.open();
      } else if (!this.active) {
        this._stopPositioning();
        this._bottomSheet.deactivate();
        if (dialog.open) dialog.close();
      }
    }
  }

  public disconnectedCallback(): void {
    this._stopPositioning();
    this._bottomSheet.disconnect();
    super.disconnectedCallback();
  }

  private readonly _cancel = (event: Event): void => {
    event.preventDefault();
    if (!this.active || this.pending) return;
    this.requestAction(() => this._dispatchCancel());
  };

  private readonly _closed = (): void => {
    if (!this.active || this.renderRoot.querySelector("dialog")?.open) return;
    this._dispatchCancel();
  };

  private _dispatchCancel(): void {
    this.dismissed();
  }

  protected requestAction(action: () => void): void {
    if (!this.active || this.pending) return;
    if (!CLIENT_PROFILE.isPhone) {
      action();
      return;
    }
    this._sheetAction = action;
    this._bottomSheet.requestClose();
  }

  private _finishSheetAction(): void {
    const action = this._sheetAction;
    this._sheetAction = undefined;
    if (action) action();
    else if (!this.pending) this._dispatchCancel();
  }

  private readonly _backdropClick = (event: MouseEvent): void => {
    if (event.target !== event.currentTarget) return;
    const rect = (
      event.currentTarget as HTMLDialogElement
    ).getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      this._cancel(event);
  };

  private readonly _position = (): void => {
    const dialog = this.renderRoot.querySelector("dialog");
    if (
      this.isConnected &&
      this.active &&
      dialog?.open &&
      !CLIENT_PROFILE.isPhone
    )
      centerDialogOnCard(this, dialog);
  };

  private readonly _queuePosition = (): void => {
    this._positionFrame ??= requestAnimationFrame(() => {
      this._positionFrame = undefined;
      this._position();
    });
  };

  private _stopPositioning(): void {
    this._layer.deactivate();
    this._positionObserver?.disconnect();
    this._positionObserver = undefined;
    if (this._positionFrame !== undefined)
      cancelAnimationFrame(this._positionFrame);
    this._positionFrame = undefined;
    window.removeEventListener("resize", this._position);
    window.removeEventListener("scroll", this._position, true);
  }

  public static styles: CSSResultGroup = [
    modalDialogStyles,
    taskDialogStyles,
    bottomSheetStyles,
  ];
}
