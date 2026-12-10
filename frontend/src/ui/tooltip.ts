import { html } from "lit";

/** Home Assistant owns tooltip positioning, interaction and theme. */
export function renderControlTooltip(id: string, label: string) {
  return html`<ha-tooltip for=${id} placement="bottom">${label}</ha-tooltip>`;
}
