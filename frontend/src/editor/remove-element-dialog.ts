import { html } from "lit";
import { REMOVE_ELEMENT_DIALOG_TAG } from "../core/constants";
import { TaskDialog } from "../ui/task-dialog";

/** Deletion is confirmed independently of the pending camera draft. */
class RemoveElementDialog extends TaskDialog {
  static properties = {
    elementName: { attribute: false },
    onCancel: { attribute: false },
    onConfirm: { attribute: false },
  };
  elementName = "";
  onCancel = () => {};
  onConfirm = () => {};
  protected get heading(): string {
    return this.localize("elements.remove_heading");
  }
  protected dismissed(): void {
    this.onCancel();
  }
  protected renderBody() {
    return html`<form @submit=${(event: Event) => event.preventDefault()}>
      <p>
        ${this.localize("elements.remove_confirmation", { name: this.elementName })}
      </p>
      <footer>
        <ha-button
          appearance="plain"
          @click=${() => this.requestAction(this.onCancel)}
          >${this.localize("common.cancel")}</ha-button
        >
        <ha-button
          variant="danger"
          @click=${() => this.requestAction(this.onConfirm)}
          >${this.localize("common.remove")}</ha-button
        >
      </footer>
    </form>`;
  }
}
if (!customElements.get(REMOVE_ELEMENT_DIALOG_TAG))
  customElements.define(REMOVE_ELEMENT_DIALOG_TAG, RemoveElementDialog);
