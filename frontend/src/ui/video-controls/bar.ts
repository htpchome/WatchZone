import { html, LitElement } from "lit";

import { VIDEO_CONTROL_BAR_TAG } from "../../core/constants";
import { VisibilityMotion } from "../motion";
import { videoControlBarStyles } from "./bar.styles";

/** Geometry-only video control surface with three presentation regions. */
export class VideoControlBar extends LitElement {
  public static properties = {
    label: { attribute: false },
    visible: { reflect: true, type: Boolean },
  };

  public label = "";
  public visible = false;
  private readonly _visibility = new VisibilityMotion();

  protected render() {
    return html`<div
      class="bar"
      role="toolbar"
      aria-label=${this.label}
      aria-hidden=${this.visible ? "false" : "true"}
      ?inert=${!this.visible}
    >
      <slot name="leading"></slot>
      <slot name="center"></slot>
      <slot name="trailing"></slot>
    </div>`;
  }

  protected updated(): void {
    this._visibility.update(
      this.renderRoot.querySelector<HTMLElement>(".bar") ?? undefined,
      this.visible,
    );
  }

  public disconnectedCallback(): void {
    this._visibility.disconnect();
    super.disconnectedCallback();
  }

  static styles = videoControlBarStyles;
}

if (!customElements.get(VIDEO_CONTROL_BAR_TAG)) {
  customElements.define(VIDEO_CONTROL_BAR_TAG, VideoControlBar);
}

declare global {
  interface HTMLElementTagNameMap {
    [VIDEO_CONTROL_BAR_TAG]: VideoControlBar;
  }
}
