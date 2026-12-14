import { html, LitElement } from "lit";
import { REMOVE_ELEMENT_DIALOG_TAG } from "../core/constants";
import type { LocalizeFunction } from "../core/localization";
import { removeElementDialogStyles } from "./remove-element-dialog.styles";

interface RemoveElementParams {
  name: string;
  localize: LocalizeFunction;
  confirm: () => void;
  cancel: () => void;
}

/** Let HA own the dialog stack, focus, and target-picker/confirmation interaction. */
export function requestElementRemoval(
  owner: HTMLElement,
  params: RemoveElementParams,
): void {
  owner.dispatchEvent(
    new CustomEvent("show-dialog", {
      detail: {
        dialogTag: REMOVE_ELEMENT_DIALOG_TAG,
        dialogImport: async () => undefined,
        dialogParams: params,
      },
      bubbles: true,
      composed: true,
    }),
  );
}
class RemoveElementDialog extends LitElement {
  static properties = { _open: { state: true } };
  static styles = removeElementDialogStyles;
  private _open = false;
  private _params?: RemoveElementParams;
  private _resolved = false;
  showDialog(params: RemoveElementParams): void {
    this._params = params;
    this._resolved = false;
    this._open = true;
    this.requestUpdate();
  }
  closeDialog(): boolean {
    this._open = false;
    return true;
  }
  private _closed = (): void => {
    if (!this._resolved) this._params?.cancel();
    this._open = false;
    this._params = undefined;
    this.dispatchEvent(
      new CustomEvent("dialog-closed", {
        detail: { dialog: this.localName },
        bubbles: true,
        composed: true,
      }),
    );
  };
  protected render() {
    const params = this._params;
    if (!params) return html``;
    return html`<ha-dialog
      .open=${this._open}
      type="alert"
      .headerTitle=${params.localize("elements.remove_heading")}
      @closed=${this._closed}
    >
      <p>
        ${params.localize("elements.remove_confirmation", { name: params.name })}
      </p>
      <div slot="footer">
        <ha-button appearance="plain" @click=${() => this.closeDialog()}
          >${params.localize("common.cancel")}</ha-button
        >
        <ha-button
          appearance="accent"
          variant="danger"
          @click=${() => {
            this._resolved = true;
            params.confirm();
            this.closeDialog();
          }}
          >${params.localize("elements.delete")}</ha-button
        >
      </div>
    </ha-dialog>`;
  }
}
if (!customElements.get(REMOVE_ELEMENT_DIALOG_TAG))
  customElements.define(REMOVE_ELEMENT_DIALOG_TAG, RemoveElementDialog);
