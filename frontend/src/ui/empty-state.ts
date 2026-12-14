import { html } from "lit";
export { emptyStateStyles } from "./empty-state.styles";

/** The existing empty-list message presented inside one passive activity tile. */
export function renderEmptyState(
  message: string,
  appearance?: {
    readonly roundedCorners?: boolean;
    readonly shadows?: boolean;
  },
) {
  return html`<div
    class=${`empty empty-state${appearance?.roundedCorners === false ? " square" : ""}${appearance?.shadows === false ? " no-shadows" : ""}`}
    role="status"
  >
    ${message}
  </div>`;
}
