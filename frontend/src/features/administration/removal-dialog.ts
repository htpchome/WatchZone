import { html, type TemplateResult } from "lit";
import { renderIcon } from "../../ui/icons";

interface RemovalDialog {
  description: string | TemplateResult;
  label: string;
  disabled: boolean;
  closed: (event: Event) => void;
}

export function renderRemovalDialog(
  localize: (
    key: "common.remove_heading" | "common.close" | "common.cancel",
  ) => string,
  { description, label, disabled, closed }: RemovalDialog,
) {
  const dismiss = (event: Event) =>
    (event.currentTarget as HTMLElement).closest("dialog")?.close();
  return html`<dialog
    class="removal-dialog"
    aria-labelledby="removal-heading"
    aria-describedby="removal-description"
    @close=${closed}
  >
    <header>
      <button
        type="button"
        class="close-removal"
        title=${localize("common.close")}
        aria-label=${localize("common.close")}
        @click=${dismiss}
      >
        ${renderIcon("close")}
      </button>
      <h2 id="removal-heading">${localize("common.remove_heading")}</h2>
    </header>
    <div id="removal-description" class="confirm-copy">${description}</div>
    <footer>
      <button type="button" class="wzc-button" autofocus @click=${dismiss}>
        ${localize("common.cancel")}
      </button>
      <button
        type="button"
        class="wzc-button danger"
        ?disabled=${disabled}
        @click=${(event: Event) =>
          (event.currentTarget as HTMLElement)
            .closest("dialog")
            ?.close("remove")}
      >
        ${label}
      </button>
    </footer>
  </dialog>`;
}
