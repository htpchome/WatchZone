import { html, nothing, type TemplateResult } from "lit";

import type { LocalizeFunction } from "../../core/localization";
import { renderIcon } from "../../ui/icons";

/** Render the provider-neutral camera suspension state. */
export function renderCameraSuspendedPresentation(
  localize: LocalizeFunction,
  disabled = false,
): TemplateResult {
  return html`<div class="suspended-presentation" role="status">
    <span class="suspended-icon" aria-hidden="true"
      >${renderIcon("videoOff")}</span
    >
    <strong
      >${localize(disabled ? "camera.disabled" : "camera.suspended")}</strong
    >
    ${
      disabled
        ? nothing
        : html`<span>${localize("camera.suspended_description")}</span>`
    }
  </div>`;
}

export function renderCameraMissingPresentation(
  localize: LocalizeFunction,
): TemplateResult {
  return html`<div class="camera-missing" role="status">
    ${localize("camera.not_found")}
  </div>`;
}
