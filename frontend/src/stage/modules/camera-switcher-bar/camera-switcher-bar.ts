import { html, LitElement } from "lit";
import { classMap } from "lit/directives/class-map.js";

import { CAMERA_SWITCHER_BAR_TAG } from "../../../core/constants";
import { cameraSwitcherBarStyles } from "./camera-switcher-bar.styles";

export class CameraSwitcherBarModule extends LitElement {
  public static properties = {
    roundedCorners: { attribute: false },
    shadows: { attribute: false },
  };

  public roundedCorners = true;
  public shadows = true;

  protected render() {
    return html`<div
      class=${classMap({
        bar: true,
        rounded: this.roundedCorners,
        shadows: this.shadows,
      })}
    >
      <slot name="center"></slot>
      <slot name="trailing"></slot>
    </div>`;
  }

  static styles = cameraSwitcherBarStyles;
}

if (!customElements.get(CAMERA_SWITCHER_BAR_TAG)) {
  customElements.define(CAMERA_SWITCHER_BAR_TAG, CameraSwitcherBarModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_SWITCHER_BAR_TAG]: CameraSwitcherBarModule;
  }
}
