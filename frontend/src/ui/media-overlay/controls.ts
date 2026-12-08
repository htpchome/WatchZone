import { html, LitElement } from "lit";

import {
  MEDIA_CONTROL_EVENT,
  MEDIA_CONTROLS_TAG,
  MEDIA_OVERLAY_INTERACTION_EVENT,
} from "../../core/constants";
import { renderIcon, type IconName } from "../icons";
import { releaseTouchFocus } from "../controls/control-interaction";
import { mediaControlsOverlayStyles } from "./controls.styles";
import { mediaOverlayControlButtonStyles } from "../controls/overlay-control.styles";
import { VisibilityMotion } from "../motion";

export interface MediaControlDescriptor<Action extends string = string> {
  readonly action: Action;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly icon: IconName;
  readonly label: string;
  readonly pending?: boolean;
  readonly toggle?: boolean;
}

export interface MediaControlEventDetail<Action extends string = string> {
  readonly action: Action;
}

/** Renders provider- and player-neutral media controls in one geometry system. */
export class MediaControlsOverlay extends LitElement {
  public static properties = {
    controls: { attribute: false },
    label: { attribute: false },
    visible: { reflect: true, type: Boolean },
    viewportEdge: {
      attribute: "viewport-edge",
      reflect: true,
      type: Boolean,
    },
  };

  public controls: readonly MediaControlDescriptor[] = [];
  public label = "";
  public visible = true;
  public viewportEdge = false;
  private readonly _visibilityMotion = new VisibilityMotion();

  protected render() {
    return html`<div
      class=${`control-group${this.visible ? " visible" : ""}`}
      role="toolbar"
      aria-label=${this.label}
      aria-hidden=${this.visible ? "false" : "true"}
      ?inert=${!this.visible}
      @pointerdown=${this._handlePointerDown}
      @keydown=${this._stopPropagation}
    >
      ${this.controls.map(
        (control) =>
          html`<button
            class=${`control-button${control.toggle && control.active ? " active" : ""}`}
            type="button"
            data-control=${control.action}
            title=${control.label}
            aria-label=${control.label}
            aria-busy=${control.pending ? "true" : "false"}
            aria-pressed=${control.active ? "true" : "false"}
            ?disabled=${control.disabled || control.pending}
            @pointerup=${releaseTouchFocus}
            @pointercancel=${releaseTouchFocus}
            @click=${() => this._dispatch(control.action)}
          >
            ${renderIcon(control.icon)}
          </button>`,
      )}
    </div>`;
  }

  protected updated(): void {
    this._visibilityMotion.update(
      this.renderRoot.querySelector<HTMLElement>(".control-group") ?? undefined,
      this.visible,
    );
  }

  public disconnectedCallback(): void {
    this._visibilityMotion.disconnect();
    super.disconnectedCallback();
  }

  private readonly _stopPropagation = (event: Event): void =>
    event.stopPropagation();

  private readonly _handlePointerDown = (event: PointerEvent): void => {
    event.stopPropagation();
    this.dispatchEvent(
      new CustomEvent(MEDIA_OVERLAY_INTERACTION_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _dispatch(action: string): void {
    this.dispatchEvent(
      new CustomEvent<MediaControlEventDetail>(MEDIA_CONTROL_EVENT, {
        bubbles: true,
        composed: true,
        detail: { action },
      }),
    );
  }

  static styles = [mediaOverlayControlButtonStyles, mediaControlsOverlayStyles];
}

if (!customElements.get(MEDIA_CONTROLS_TAG)) {
  customElements.define(MEDIA_CONTROLS_TAG, MediaControlsOverlay);
}

declare global {
  interface HTMLElementTagNameMap {
    [MEDIA_CONTROLS_TAG]: MediaControlsOverlay;
  }
}
