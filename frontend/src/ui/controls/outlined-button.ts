import { html } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";

interface OutlinedButtonOptions {
  readonly className?: string;
  readonly disabled?: boolean;
  readonly label?: string;
}

export function renderOutlinedButton(
  content: unknown,
  click: () => void,
  { className, disabled, label }: OutlinedButtonOptions = {},
) {
  return html`<button
    class=${className ? `wzc-outlined-button ${className}` : "wzc-outlined-button"}
    type="button"
    ?disabled=${disabled}
    aria-label=${ifDefined(label)}
    title=${ifDefined(label)}
    @click=${click}
  >
    ${content}
  </button>`;
}
