import { html } from "lit";
import { renderIcon } from "./icons";
export { emptyStateStyles } from "./empty-state.styles";

/** One passive media tile; no empty claim is made when its result is unknown. */
export function renderEmptyState(
  message?: string,
  appearance?: {
    readonly roundedCorners?: boolean;
    readonly shadows?: boolean;
  },
) {
  return html`<div
    class=${`empty empty-state${appearance?.roundedCorners === false ? " square" : ""}${appearance?.shadows === false ? " no-shadows" : ""}`}
    role=${message ? "status" : "presentation"}
    aria-hidden=${message ? "false" : "true"}
  >
    ${message ?? renderIcon("camera")}
  </div>`;
}
