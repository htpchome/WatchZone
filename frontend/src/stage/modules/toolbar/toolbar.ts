import { html, LitElement } from "lit";

import { TOOLBAR_TAG } from "../../../core/constants";
import { toolbarStyles } from "./toolbar.styles";

/** Layout-only module that hosts independently loaded toolbar components. */
export class ToolbarModule extends LitElement {
  protected render() {
    return html`<div class="toolbar" role="toolbar">
      <slot name="leading"></slot>
      <slot name="center"></slot>
      <slot name="trailing"></slot>
    </div>`;
  }

  static styles = toolbarStyles;
}

if (!customElements.get(TOOLBAR_TAG)) {
  customElements.define(TOOLBAR_TAG, ToolbarModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [TOOLBAR_TAG]: ToolbarModule;
  }
}
