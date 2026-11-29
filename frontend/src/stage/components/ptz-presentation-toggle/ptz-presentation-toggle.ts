import { html, LitElement, type PropertyValues } from "lit";

import { PTZ_PRESENTATION_TOGGLE_TAG } from "../../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { renderIcon } from "../../../ui/icons";
import type {
  PtzPresentationContext,
  PtzPresentationState,
} from "../../ptz-presentation-context";
import { ptzPresentationToggleStyles } from "./ptz-presentation-toggle.styles";

const CLOSED: PtzPresentationState = { available: false, open: false };

/** Toggles a configured PTZ presentation without knowing its host surface. */
export class PtzPresentationToggleComponent extends LitElement {
  public static properties = {
    available: { reflect: true, type: Boolean },
    localize: { attribute: false },
    presentationContext: { attribute: false },
    targetPresentationId: { attribute: false },
  };

  public available = false;
  public localize: LocalizeFunction = englishLocalize;
  public presentationContext?: PtzPresentationContext;
  public targetPresentationId = "";

  private _state = CLOSED;
  private _unsubscribe?: () => void;

  public connectedCallback(): void {
    super.connectedCallback();
    this._subscribe();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (
      changed.has("presentationContext") ||
      changed.has("targetPresentationId")
    ) {
      this._subscribe();
    }
  }

  protected render() {
    const label = this.localize("navigation.ptz");
    return html`<button
      class=${`wzc-toolbar-icon-button no-hover${this._state.open ? " active" : ""}`}
      type="button"
      aria-label=${label}
      aria-pressed=${this._state.open ? "true" : "false"}
      title=${label}
      @click=${this._toggle}
    >
      ${renderIcon("ptz")}
    </button>`;
  }

  private _subscribe(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._state = CLOSED;
    this.available = false;
    if (!this.presentationContext || !this.targetPresentationId) return;
    this._unsubscribe = this.presentationContext.subscribe(
      this.targetPresentationId,
      (state) => {
        this._state = state;
        this.available = state.available;
        this.requestUpdate();
      },
    );
  }

  private readonly _toggle = (): void => {
    this.presentationContext?.toggle(this.targetPresentationId);
  };

  static styles = ptzPresentationToggleStyles;
}

if (!customElements.get(PTZ_PRESENTATION_TOGGLE_TAG)) {
  customElements.define(
    PTZ_PRESENTATION_TOGGLE_TAG,
    PtzPresentationToggleComponent,
  );
}

declare global {
  interface HTMLElementTagNameMap {
    [PTZ_PRESENTATION_TOGGLE_TAG]: PtzPresentationToggleComponent;
  }
}
