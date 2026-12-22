import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { CONFIRM_REMOVAL_DIALOG_TAG } from "../core/constants";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { iconPath } from "../ui/icons";
import { modalDialogStyles } from "../ui/modal-dialog.styles";
import { confirmRemovalDialogStyles } from "./confirm-removal-dialog.styles";

const dialogTag = unsafeStatic(CONFIRM_REMOVAL_DIALOG_TAG);

export function renderConfirmRemovalDialog(
  localize: LocalizeFunction,
  label = localize("common.remove"),
) {
  return staticHtml`<${dialogTag} .localize=${localize} .label=${label}></${dialogTag}>`;
}

export function requestRemoval(
  root: ParentNode,
  message: string,
  confirm: () => void,
): void {
  root
    .querySelector<ConfirmRemovalDialog>(CONFIRM_REMOVAL_DIALOG_TAG)
    ?.request(message, confirm);
}

class ConfirmRemovalDialog extends LitElement {
  static properties = {
    localize: { attribute: false },
    label: { type: String },
  };
  static styles = [modalDialogStyles, confirmRemovalDialogStyles];
  localize = englishLocalize;
  label = "";
  private _message = "";
  private _confirm?: () => void;

  request(message: string, confirm: () => void): void {
    this._message = message;
    this._confirm = confirm;
    this.requestUpdate();
  }

  protected updated(): void {
    const dialog = this.renderRoot.querySelector("dialog");
    if (this.isConnected && this._confirm && dialog && !dialog.open)
      dialog.showModal();
  }

  disconnectedCallback(): void {
    this._dismiss();
    super.disconnectedCallback();
  }

  private readonly _dismiss = (event?: Event): void => {
    event?.preventDefault();
    if (!this._confirm) return;
    this._confirm = undefined;
    const dialog = this.shadowRoot?.querySelector("dialog");
    if (dialog?.open) dialog.close();
    this.requestUpdate();
  };

  private readonly _accept = (): void => {
    const confirm = this._confirm;
    this._dismiss();
    confirm?.();
  };

  protected render() {
    if (!this._confirm) return nothing;
    return html`<dialog
      role="alertdialog"
      aria-labelledby="removal-heading"
      aria-describedby="removal-message"
      @cancel=${this._dismiss}
    >
      <header>
        <ha-icon-button
          class="close"
          .path=${iconPath("close")}
          .label=${this.localize("common.close")}
          @click=${this._dismiss}
        ></ha-icon-button>
        <h2 id="removal-heading">
          ${this.localize("elements.remove_heading")}
        </h2>
      </header>
      <p id="removal-message">${this._message}</p>
      <footer>
        <ha-button
          appearance="plain"
          variant="neutral"
          size="m"
          type="button"
          autofocus
          @click=${this._dismiss}
          >${this.localize("common.cancel")}</ha-button
        >
        <ha-button
          appearance="accent"
          variant="danger"
          size="m"
          type="button"
          @click=${this._accept}
          >${this.label}</ha-button
        >
      </footer>
    </dialog>`;
  }
}
if (!customElements.get(CONFIRM_REMOVAL_DIALOG_TAG))
  customElements.define(CONFIRM_REMOVAL_DIALOG_TAG, ConfirmRemovalDialog);
