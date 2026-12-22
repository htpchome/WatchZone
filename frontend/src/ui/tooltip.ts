import { html, type TemplateResult } from "lit";

/** Home Assistant owns tooltip positioning, interaction and theme. */
export function renderControlTooltip(
  id: string,
  label: string | TemplateResult,
) {
  return html`<ha-tooltip for=${id} placement="bottom">${label}</ha-tooltip>`;
}
