import { html, LitElement, type PropertyValues } from "lit";

import { PTZ_PANEL_TAG } from "../../../core/constants";
import type {
  CameraSelectionContext,
  CameraSelectionState,
} from "../../camera-selection-context";
import { ptzPanelStyles } from "./ptz-panel.styles";
import type { PtzPresentationContext } from "../../ptz-presentation-context";

const EMPTY_SELECTION: CameraSelectionState = { items: [] };

/** Owns the independently placeable PTZ panel surface and availability. */
export class PtzPanelModule extends LitElement {
  public static properties = {
    available: { reflect: true, type: Boolean },
    cameraEntityIds: { attribute: false },
    cameraSelection: { attribute: false },
    open: { reflect: true, type: Boolean },
    presentationContext: { attribute: false },
    presentationId: { attribute: false },
    targetModuleId: { attribute: false },
  };

  public available = false;
  public cameraEntityIds: readonly string[] = [];
  public cameraSelection?: CameraSelectionContext;
  public open = false;
  public presentationContext?: PtzPresentationContext;
  public presentationId = "";
  public targetModuleId = "";

  private _selection = EMPTY_SELECTION;
  private _unsubscribe?: () => void;
  private _unsubscribePresentation?: () => void;
  private _publishedContext?: PtzPresentationContext;
  private _publishedId = "";

  public connectedCallback(): void {
    super.connectedCallback();
    this._subscribe();
    this._syncPresentation();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._unsubscribePresentation?.();
    this._unsubscribePresentation = undefined;
    this._clearPublishedPresentation();
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("cameraSelection") || changed.has("targetModuleId")) {
      this._subscribe();
    }
    if (changed.has("presentationContext") || changed.has("presentationId")) {
      this._syncPresentation();
    }
    if (changed.has("cameraEntityIds")) this._updateAvailability();
  }

  protected render() {
    return html`<slot name="content"></slot>`;
  }

  private _subscribe(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._selection = EMPTY_SELECTION;
    if (!this.cameraSelection || !this.targetModuleId) {
      this._updateAvailability();
      return;
    }
    this._unsubscribe = this.cameraSelection.subscribe(
      this.targetModuleId,
      (selection) => {
        this._selection = selection;
        this._updateAvailability();
      },
    );
  }

  private _updateAvailability(): void {
    this.available =
      this._selection.activeEntityId !== undefined &&
      this.cameraEntityIds.includes(this._selection.activeEntityId);
    if (this._publishedContext && this._publishedId) {
      this._publishedContext.publish(this._publishedId, this, this.available);
    }
  }

  private _syncPresentation(): void {
    this._unsubscribePresentation?.();
    this._unsubscribePresentation = undefined;
    this._clearPublishedPresentation();
    this.open = false;
    if (!this.presentationContext || !this.presentationId) return;
    this._publishedContext = this.presentationContext;
    this._publishedId = this.presentationId;
    this._publishedContext.publish(this._publishedId, this, this.available);
    this._unsubscribePresentation = this.presentationContext.subscribe(
      this.presentationId,
      (state) => {
        this.open = state.available && state.open;
      },
    );
  }

  private _clearPublishedPresentation(): void {
    if (this._publishedContext && this._publishedId) {
      this._publishedContext.clear(this._publishedId, this);
    }
    this._publishedContext = undefined;
    this._publishedId = "";
  }

  static styles = ptzPanelStyles;
}

if (!customElements.get(PTZ_PANEL_TAG)) {
  customElements.define(PTZ_PANEL_TAG, PtzPanelModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [PTZ_PANEL_TAG]: PtzPanelModule;
  }
}
