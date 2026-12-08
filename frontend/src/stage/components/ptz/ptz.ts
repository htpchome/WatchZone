import { html, LitElement, nothing, type PropertyValues } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import type { PtzCapability, PtzDirection } from "../../../api/ptz";
import {
  PTZ_ERROR_TOAST_DURATION_MS,
  PTZ_TAG,
  TOAST_REGION_TAG,
} from "../../../core/constants";
import type { CameraSessionContext } from "../../camera-session-context";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { releaseTouchFocus } from "../../../ui/controls/control-interaction";
import { renderIcon, type IconName } from "../../../ui/icons";
import { ToastManager } from "../../../ui/toast/manager";
import { PressInteractionController } from "../../../ui/press";
import { OverlayInteractionController } from "../../overlay-interaction.controller";
import {
  PtzSessionController,
  type PtzCameraSource,
} from "./session.controller";
import { ptzStyles } from "./ptz.styles";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
  VisibilityMotion,
} from "../../../ui/motion";

const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);
const DIRECTIONS: readonly {
  readonly direction: PtzDirection;
  readonly icon: IconName;
}[] = [
  { direction: "up", icon: "chevronUp" },
  { direction: "left", icon: "chevronLeft" },
  { direction: "right", icon: "chevronRight" },
  { direction: "down", icon: "chevronDown" },
];

/** Independently placeable PTZ presentation for the active camera. */
export class PtzComponent extends LitElement {
  public static properties = {
    api: { attribute: false },
    cameraSession: { attribute: false },
    cameras: { attribute: false },
    expanded: { type: Boolean, reflect: true },
    initialState: { attribute: false },
    localize: { attribute: false },
    presentation: { reflect: true },
  };

  private _activeDirection?: PtzDirection;
  private _activePreset?: string;
  private _lastCameraEntityId?: string;
  private _userToggled = false;
  private readonly _overlay = new OverlayInteractionController(this);
  private readonly _press = new PressInteractionController<PtzDirection>(this, {
    actionFor: (target) => target.dataset.direction as PtzDirection,
    end: () => this._stop(),
    start: (direction) => this._start(direction),
  });
  private readonly _toasts = new ToastManager(this);
  private readonly _controlVisibilityMotion = new VisibilityMotion();
  private _actionContext?: CameraSessionContext;
  private readonly _panelMotion = new OwnedMotion();
  private readonly _session = new PtzSessionController(this, {
    onFailure: (operation) => this._showFailure(operation),
    onStopped: () => this._clearActiveDirection(),
  });

  public api?: HomeAssistantApi;
  public cameraSession?: CameraSessionContext;
  public cameras: readonly PtzCameraSource[] = [];
  public expanded = true;
  public initialState: "closed" | "open" = "open";
  public localize: LocalizeFunction = englishLocalize;
  public presentation: "overlay" | "panel" = "overlay";

  public connectedCallback(): void {
    super.connectedCallback();
    // A stable component can move between native module slots. Re-run
    // configuration after reconnection so its lifecycle-owned context
    // subscription is restored without replacing the element.
    this.requestUpdate();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (this.cameraSession)
      this._session.configure(this.api, this.cameraSession, this.cameras);
    const camera = this._session.camera;
    const hidden = this.presentation === "overlay" && camera?.recordedPlayback;
    this._overlay.configure(hidden ? undefined : camera);
    if (hidden) this._stop();
    const cameraEntityId = camera?.entityId;
    const cameraChanged =
      cameraEntityId !== undefined &&
      cameraEntityId !== this._lastCameraEntityId;
    if (cameraChanged || changed.has("initialState")) {
      this._userToggled = false;
      this.expanded = this.initialState === "open";
    }
    if (cameraEntityId !== undefined) this._lastCameraEntityId = cameraEntityId;
    if (hidden || !this.expanded) {
      this._controlVisibilityMotion.disconnect();
      this._panelMotion.cancel();
    }
    if (this._actionContext !== this.cameraSession) {
      this._actionContext?.setOverlayAction(this, undefined);
      this._actionContext = this.cameraSession;
    }
    this._actionContext?.setOverlayAction(
      this,
      this.isConnected &&
        this.presentation === "overlay" &&
        !hidden &&
        camera &&
        this._session.capability?.supported
        ? {
            action: PTZ_TAG,
            entityId: camera.entityId,
            icon: "ptz",
            label: this.localize(this.expanded ? "ptz.collapse" : "ptz.expand"),
            active: this.expanded,
            activate: this._toggleExpanded,
          }
        : undefined,
    );
  }

  protected render() {
    const camera = this._session.camera;
    const capability = this._session.capability;
    if (
      !camera ||
      !capability?.supported ||
      (this.presentation === "overlay" && camera.recordedPlayback)
    )
      return nothing;
    if (this.presentation === "panel") {
      return this._renderPanel(capability);
    }
    const visible =
      this.expanded &&
      (camera.overlayVisible || this._activeDirection !== undefined);
    return staticHtml`<div class="ptz-layer">
      <${toastRegionTag}
        class="ptz-toast"
        mode="overlay"
        .notices=${this._toasts.notices}
      ></${toastRegionTag}>
      <div
        class=${[
          "ptz-control",
          "circle-pad",
          this.expanded ? "expanded" : "",
          visible ? "visible" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        ?hidden=${!this.expanded}
        role=${this.expanded ? "group" : nothing}
        aria-hidden=${this.expanded && visible ? "false" : "true"}
        aria-label=${this.expanded ? this.localize("ptz.controls") : nothing}
        ?inert=${!this.expanded || !visible}
        @pointerenter=${this._overlay.handlePointerEnter}
        @pointerleave=${this._overlay.handlePointerLeave}
        @pointerdown=${this._stopPropagation}
        @focusin=${this._overlay.handleFocusIn}
        @focusout=${this._overlay.handleFocusOut}
      >
        ${this._renderPad(capability, "overlay")}
      </div>
    </div>`;
  }

  protected updated(changed: PropertyValues<this>): void {
    if (this.presentation === "panel" || !this.expanded) return;
    const control =
      this.renderRoot.querySelector<HTMLElement>(".ptz-control") ?? undefined;
    this._controlVisibilityMotion.update(
      control,
      control?.classList.contains("visible") ?? false,
    );
    if (changed.has("expanded")) this._panelMotion.cancel();
    if (
      control &&
      this.expanded &&
      changed.has("expanded") &&
      this._userToggled
    ) {
      this._panelMotion.start(
        control,
        {
          blockSize: [
            "var(--wzc-camera-control-size)",
            "var(--wzc-ptz-panel-size)",
          ],
          inlineSize: [
            "var(--wzc-camera-control-size)",
            "var(--wzc-ptz-panel-size)",
          ],
        },
        { duration: motionDurations.overlay, ease: motionEasings.standard },
      );
    }
  }

  public disconnectedCallback(): void {
    this._controlVisibilityMotion.disconnect();
    this._actionContext?.setOverlayAction(this, undefined);
    this._actionContext = undefined;
    this._panelMotion.cancel();
    super.disconnectedCallback();
  }

  private readonly _handleDirectionPointerUp = (event: PointerEvent): void => {
    this._press.handlePointerUp(event);
    releaseTouchFocus(event);
  };

  private readonly _handleDirectionPointerCancel = (
    event: PointerEvent,
  ): void => {
    this._press.handlePointerCancel(event);
    releaseTouchFocus(event);
  };

  private _start(direction: PtzDirection): void {
    if (this._activeDirection === direction) return;
    this._activeDirection = direction;
    this.requestUpdate();
    void this._session.start(direction, this.presentation === "overlay");
  }

  private _stop(): void {
    if (!this._activeDirection) return;
    this._activeDirection = undefined;
    this._session.stop();
    this.requestUpdate();
  }

  private _showFailure(operation: "motion" | "preset"): void {
    this._activeDirection = undefined;
    this._activePreset = undefined;
    this._toasts.error(
      this.localize(
        operation === "preset" ? "ptz.preset_failed" : "ptz.failed",
      ),
      {
        durationMs: PTZ_ERROR_TOAST_DURATION_MS,
        key: "ptz-status",
      },
    );
    this.requestUpdate();
  }

  private _clearActiveDirection(): void {
    if (!this._activeDirection) return;
    this._activeDirection = undefined;
    this.requestUpdate();
  }

  private readonly _toggleExpanded = (): void => {
    this._stop();
    this._userToggled = true;
    this.expanded = !this.expanded;
  };

  private _renderPanel(capability: PtzCapability) {
    const presets = capability.presets.slice(0, 6);
    return staticHtml`<div class="ptz-panel-presentation">
      <${toastRegionTag}
        class="ptz-panel-toast"
        mode="inline"
        .notices=${this._toasts.notices}
      ></${toastRegionTag}>
      <div
        class="ptz-panel-directional circle-pad"
        role="group"
        aria-label=${this.localize("ptz.controls")}
      >
        ${this._renderPad(capability, "panel")}
      </div>
      ${
        presets.length > 0
          ? html`<div class="ptz-presets">
              ${presets.map(
                (preset) =>
                  html`<button
                    class="ptz-preset"
                    type="button"
                    title=${preset}
                    aria-label=${this.localize("ptz.preset", { preset })}
                    ?disabled=${this._activePreset !== undefined}
                    @pointerup=${releaseTouchFocus}
                    @click=${() => void this._recallPreset(preset)}
                  >
                    ${preset}
                  </button>`,
              )}
            </div>`
          : nothing
      }
    </div>`;
  }

  private _renderPad(
    capability: PtzCapability,
    presentation: "overlay" | "panel",
  ) {
    return html`${DIRECTIONS.map(({ direction, icon }) => {
      const supported =
        direction === "left" || direction === "right"
          ? capability.pan
          : capability.tilt;
      return supported
        ? html`<button
            class=${`${direction} direction wedge`}
            type="button"
            data-direction=${direction}
            aria-label=${this.localize(`ptz.${direction}`)}
            ?disabled=${presentation === "overlay" && !this.expanded}
            tabindex=${presentation === "overlay" && !this.expanded ? "-1" : "0"}
            @contextmenu=${this._preventDefault}
            @pointerdown=${this._press.handlePointerDown}
            @pointerup=${this._handleDirectionPointerUp}
            @pointercancel=${this._handleDirectionPointerCancel}
            @lostpointercapture=${this._press.handlePointerCancel}
            @keydown=${this._press.handleKeyDown}
            @keyup=${this._press.handleKeyUp}
          >
            ${renderIcon(icon)}
          </button>`
        : nothing;
    })}
    ${
      presentation === "overlay"
        ? nothing
        : html`<div class="center-hub">
            ${this._renderZoomButton("zoom_in", "+")}
            ${this._renderZoomButton("zoom_out", "−")}
          </div>`
    }`;
  }

  private _renderZoomButton(direction: "zoom_in" | "zoom_out", label: string) {
    return html`<button
      class=${`center-half ${direction === "zoom_in" ? "top" : "bottom"}`}
      type="button"
      data-direction=${direction}
      aria-label=${this.localize(
        direction === "zoom_in" ? "ptz.zoom_in" : "ptz.zoom_out",
      )}
      @contextmenu=${this._preventDefault}
      @pointerdown=${this._press.handlePointerDown}
      @pointerup=${this._handleDirectionPointerUp}
      @pointercancel=${this._handleDirectionPointerCancel}
      @lostpointercapture=${this._press.handlePointerCancel}
      @keydown=${this._press.handleKeyDown}
      @keyup=${this._press.handleKeyUp}
    >
      ${label}
    </button>`;
  }

  private async _recallPreset(preset: string): Promise<void> {
    if (this._activePreset !== undefined) return;
    this._activePreset = preset;
    this.requestUpdate();
    await this._session.recallPreset(preset);
    if (this._activePreset !== preset) return;
    this._activePreset = undefined;
    this.requestUpdate();
  }

  private readonly _preventDefault = (event: Event): void =>
    event.preventDefault();

  private readonly _stopPropagation = (event: Event): void =>
    event.stopPropagation();

  static styles = ptzStyles;
}

if (!customElements.get(PTZ_TAG)) customElements.define(PTZ_TAG, PtzComponent);

declare global {
  interface HTMLElementTagNameMap {
    [PTZ_TAG]: PtzComponent;
  }
}
