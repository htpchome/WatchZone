import { html, LitElement } from "lit";

import { VIDEO_CONTROL_BAR_TAG } from "../../core/constants";
import { VisibilityMotion } from "../motion";
import { videoControlBarStyles } from "./bar.styles";

/** Provider-neutral video-control layout with stable, skinable regions. */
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
      part="bar"
      role="toolbar"
      aria-label=${this.label}
      aria-hidden=${this.visible ? "false" : "true"}
      ?inert=${!this.visible}
    >
      <div class="region leading" part="leading">
        <slot name="leading"></slot>
      </div>
      <div class="region center" part="center">
        <slot name="center"></slot>
      </div>
      <div class="region trailing" part="trailing">
        <slot name="trailing"></slot>
      </div>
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
