import { renderControlTooltip } from "../../ui/tooltip";
import { controlTooltipStyles } from "../../ui/tooltip.styles";
import { html, LitElement, nothing, type PropertyValues } from "lit";

import type { ActiveCameraSession } from "../../core/camera-session";
import type { CameraSessionContext } from "../camera-session-context";
import { OverlayInteractionController } from "../overlay-interaction.controller";
import { releaseTouchFocus } from "../../ui/controls/control-interaction";
import { VisibilityMotion } from "../../ui/motion";
import { ACTIVITY_TAKEOVER_TOGGLE_TAG } from "../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { renderIcon } from "../../ui/icons";
import { ToggleHoverController } from "../../ui/controls/toggle-hover.controller";
import type {
  CameraSelectionContext,
  CameraSelectionState,
} from "../camera-selection-context";
import { activityTakeoverToggleStyles } from "./activity-takeover-toggle.styles";

const EMPTY_STATE: CameraSelectionState = { items: [] };

/** Runtime takeover toggle backed by the target Camera module. */
export class ActivityTakeoverToggle extends LitElement {
  public static properties = {
    cameraSelection: { attribute: false },
    cameraSession: { attribute: false },
    presentation: { reflect: true },
    localize: { attribute: false },
    targetModuleId: { attribute: false },
  };

  public cameraSelection?: CameraSelectionContext;
  public cameraSession?: CameraSessionContext;
  public presentation: "overlay" | "toolbar" = "toolbar";
  public localize: LocalizeFunction = englishLocalize;
  public targetModuleId = "";

  private _state = EMPTY_STATE;
  private readonly _hover = new ToggleHoverController(this);
  private _activeCamera?: ActiveCameraSession;
  private _cameraSessionContext?: CameraSessionContext;
  private _unsubscribeCamera?: () => void;
  private readonly _overlay = new OverlayInteractionController(this);
  private readonly _visibilityMotion = new VisibilityMotion();
  private _unsubscribe?: () => void;

  public connectedCallback(): void {
    super.connectedCallback();
    this._subscribe();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._unsubscribeCamera?.();
    this._unsubscribeCamera = undefined;
    this._cameraSessionContext = undefined;
    this._visibilityMotion.disconnect();
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (
      changed.has("cameraSelection") ||
      changed.has("cameraSession") ||
      changed.has("targetModuleId")
    ) {
      this._subscribe();
    }
    this._overlay.configure(this._activeCamera);
  }

  protected render() {
    const available = this._state.takeoverAvailable === true;
    const enabled = available && this._state.takeoverEnabled === true;
    const label = available
      ? this.localize(
          enabled
            ? "camera.alert_takeover_disable"
            : "camera.alert_takeover_enable",
        )
      : this.localize("camera.alert_takeover_unavailable");
    if (this.presentation === "overlay") {
      if (!this._activeCamera) return nothing;
      const visible = this._activeCamera.overlayVisible;
      return html`<button
          class=${["overlay-toggle", "wzc-media-overlay-button", visible ? "visible" : "", enabled ? "active" : ""].filter(Boolean).join(" ")}
          type="button"
          ?disabled=${!available}
          ?inert=${!visible}
          aria-hidden=${visible ? "false" : "true"}
          aria-label=${label}
          aria-pressed=${enabled ? "true" : "false"}
          id="toolbar-control"
          @click=${this._toggle}
          @pointerdown=${this._handlePointerDown}
          @pointerenter=${this._overlay.handlePointerEnter}
          @pointerleave=${this._overlay.handlePointerLeave}
          @pointerup=${releaseTouchFocus}
          @focusin=${this._overlay.handleFocusIn}
          @focusout=${this._overlay.handleFocusOut}
        >
          ${renderIcon("shieldAlert")}</button
        >${renderControlTooltip("toolbar-control", label)}`;
    }
    return html`<button
        class=${`wzc-toolbar-icon-button${this._hover.suppressed ? " no-hover" : ""}${enabled ? " active" : ""}`}
        type="button"
        ?disabled=${!available}
        aria-label=${label}
        aria-pressed=${enabled ? "true" : "false"}
        id="toolbar-control"
        @click=${this._toggle}
        @pointerleave=${this._hover.handlePointerLeave}
      >
        ${renderIcon("shieldAlert")}</button
      >${renderControlTooltip("toolbar-control", label)}`;
  }

  protected updated(): void {
    const button =
      this.renderRoot.querySelector<HTMLElement>(".overlay-toggle") ??
      undefined;
    // Responsive placement can hide this copy while the toolbar owns the action.
    // Cancel its effect rather than committing animation styles to an unrendered node.
    if (!button?.getClientRects().length) {
      this._visibilityMotion.disconnect();
      return;
    }
    this._visibilityMotion.update(
      button,
      button?.classList.contains("visible") ?? false,
    );
  }

  private readonly _handlePointerDown = (event: PointerEvent): void => {
    event.stopPropagation();
    this._overlay.reveal();
  };

  private _subscribe(): void {
    if (this._cameraSessionContext !== this.cameraSession) {
      this._unsubscribeCamera?.();
      this._cameraSessionContext = this.cameraSession;
      this._unsubscribeCamera = this.cameraSession?.subscribe((camera) => {
        this._activeCamera = camera;
        this.requestUpdate();
      });
    }
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._state = EMPTY_STATE;
    if (!this.cameraSelection || !this.targetModuleId) return;
    this._unsubscribe = this.cameraSelection.subscribe(
      this.targetModuleId,
      (state) => {
        this._state = state;
        this.requestUpdate();
      },
    );
  }

  private readonly _toggle = (event: MouseEvent): void => {
    if (this.presentation === "toolbar" && this._state.takeoverEnabled)
      this._hover.suppress(event);
    this.cameraSelection?.toggleTakeover(this.targetModuleId);
  };

  static styles = [controlTooltipStyles, activityTakeoverToggleStyles];
}

if (!customElements.get(ACTIVITY_TAKEOVER_TOGGLE_TAG)) {
  customElements.define(ACTIVITY_TAKEOVER_TOGGLE_TAG, ActivityTakeoverToggle);
}

declare global {
  interface HTMLElementTagNameMap {
    [ACTIVITY_TAKEOVER_TOGGLE_TAG]: ActivityTakeoverToggle;
  }
}
