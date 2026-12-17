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
import { ScopedToastManager as ToastManager } from "../../../ui/toast/scoped-manager";
import { PressInteractionController } from "../../../ui/press";
import { OverlayInteractionController } from "../../overlay-interaction.controller";
import {
  PtzSessionController,
  type PtzCameraSource,
} from "./session.controller";
import { AnchoredPopoverController } from "../../../ui/popover/anchored-popover.controller";
import { PopoverInteractionController } from "../../../ui/popover/interaction.controller";
import { PtzDrawerController } from "./drawer.controller";
import { ptzStyles } from "./ptz.styles";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
  VisibilityMotion,
} from "../../../ui/motion";

const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);
const DIRECTIONS = [
  { direction: "up", icon: "chevronUp" },
  { direction: "left", icon: "chevronLeft" },
  { direction: "right", icon: "chevronRight" },
  { direction: "down", icon: "chevronDown" },
] as const satisfies readonly { direction: PtzDirection; icon: IconName }[];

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
    drawerSide: { attribute: false },
    _presetsOpen: { state: true },
  };

  private _presetsOpen = false;
  private _releasePresetOverlay?: () => void;
  private _presetGeneration = 0;
  private readonly _presetPopover = new AnchoredPopoverController(
    this,
    () => this._presetsOpen,
    ".preset-toggle",
    ".preset-menu",
  );
  private readonly _presetInteraction = new PopoverInteractionController(
    this,
    () => this._presetsOpen,
    () => this._setPresetsOpen(false),
    ".preset-toggle",
  );
  private readonly _drawer = new PtzDrawerController(
    this,
    () =>
      this.presentation === "drawer" &&
      this.expanded &&
      this._session.camera?.available === true &&
      !this._session.camera.recordedPlayback,
    () => this._session.camera?.getViewportRect?.(),
    () => this.drawerSide,
    (restoreFocus) => {
      this._stop();
      this.expanded = false;
      if (restoreFocus) this._session.camera?.revealOverlay();
    },
  );
  private _activeDirection?: PtzDirection;
  private _activePreset?: string;
  private _lastCameraEntityId?: string;
  private _userToggled = false;
  private readonly _overlay = new OverlayInteractionController(this);
  private readonly _press = new PressInteractionController<PtzDirection>(this, {
    actionFor: (target) => target.dataset.direction as PtzDirection,
    end: (_direction, cancelled) => this._stop(!cancelled),
    start: (direction) => this._start(direction),
  });
  private readonly _toasts = new ToastManager(
    this,
    () => this._session.camera?.entityId,
  );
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
  public presentation: "overlay" | "panel" | "drawer" = "overlay";
  public drawerSide: "left" | "right" = "right";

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
    const hidden = this.presentation !== "panel" && camera?.recordedPlayback;
    this._overlay.configure(hidden ? undefined : camera);
    if (hidden) this._stop();
    const cameraEntityId = camera?.entityId;
    const cameraChanged =
      cameraEntityId !== undefined &&
      cameraEntityId !== this._lastCameraEntityId;
    if (cameraChanged) {
      this._presetGeneration += 1;
      this._activePreset = undefined;
    }
    if (
      cameraChanged ||
      hidden ||
      !camera?.available ||
      !camera.overlayVisible ||
      !this.expanded ||
      this.presentation !== "overlay" ||
      (this._session.capability?.presets.length ?? 0) < 2
    )
      this._setPresetsOpen(false);
    if (changed.has("presentation")) this._stop();
    if (
      cameraChanged ||
      changed.has("initialState") ||
      changed.has("presentation")
    ) {
      this._userToggled = false;
      this.expanded = this.initialState === "open";
    }
    if (cameraEntityId !== undefined) this._lastCameraEntityId = cameraEntityId;
    if (hidden || !this.expanded || this.presentation !== "overlay") {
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
        this.presentation !== "panel" &&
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
      (this.presentation !== "panel" && camera.recordedPlayback)
    )
      return nothing;
    if (this.presentation === "panel") {
      return this._renderPanel(capability);
    }
    if (this.presentation === "drawer") {
      return html`<div
        class="ptz-drawer"
        popover="manual"
        role="region"
        aria-label=${this.localize("ptz.controls")}
        @pointerdown=${this._stopPropagation}
        @click=${this._stopPropagation}
        @dblclick=${this._stopPropagation}
      >
        <div class="drawer-surface">
          <div class="drawer-header">
            <button
              class="drawer-close"
              type="button"
              aria-label=${this.localize("common.close")}
              title=${this.localize("common.close")}
              @pointerup=${releaseTouchFocus}
              @click=${() => this._drawer.close()}
            >
              ${renderIcon("close")}
            </button>
            <span>${this.localize("ptz.controls")}</span>
          </div>
          ${this._renderPanel(capability)}
        </div>
      </div>`;
    }
    const visible =
      this.expanded &&
      (camera.overlayVisible || this._activeDirection !== undefined);
    return staticHtml`<div class="ptz-layer"
      @click=${this._stopPropagation} @dblclick=${this._stopPropagation}
    >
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
      ${this._presetsOpen ? this._renderPresetMenu(capability) : nothing}
    </div>`;
  }

  protected updated(changed: PropertyValues<this>): void {
    if (this.presentation !== "overlay" || !this.expanded) return;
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
            "var(--wzc-ptz-overlay-size)",
          ],
          inlineSize: [
            "var(--wzc-camera-control-size)",
            "var(--wzc-ptz-overlay-size)",
          ],
        },
        { duration: motionDurations.overlay, ease: motionEasings.standard },
      );
    }
  }

  public disconnectedCallback(): void {
    this._setPresetsOpen(false);
    this._activePreset = undefined;
    this._presetGeneration += 1;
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
    this._setPresetsOpen(false);
    if (this._activeDirection === direction) return;
    this._activeDirection = direction;
    this.requestUpdate();
    void this._session.start(direction, this.presentation === "overlay");
  }

  private _stop(allowPendingZoomFallback = false): void {
    const wasActive = this._activeDirection !== undefined;
    this._activeDirection = undefined;
    this._session.stop(allowPendingZoomFallback);
    if (wasActive) this.requestUpdate();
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

  private readonly _toggleExpanded = (opener?: HTMLElement): void => {
    if (opener) this._drawer.opener = opener;
    this._setPresetsOpen(false);
    this._stop();
    this._userToggled = true;
    this.expanded = !this.expanded;
  };

  private _renderPanel(capability: PtzCapability) {
    const presets =
      this.presentation === "drawer"
        ? capability.presets
        : capability.presets.slice(0, 6);
    return staticHtml`<div class="ptz-panel-presentation">
      <${toastRegionTag}
        class="ptz-panel-toast"
        mode="inline"
        .notices=${this._toasts.notices}
      ></${toastRegionTag}>
      <div class="ptz-panel-row">
        <div
          class="ptz-panel-directional circle-pad"
          role="group"
          aria-label=${this.localize("ptz.controls")}
        >
          ${this._renderPad(capability, "panel")}
        </div>
        ${
          this._session.supportsDirection("focus_in")
            ? html`<div
                class="ptz-focus"
                role="group"
                aria-label=${this.localize("ptz.focus")}
              >
                <span class="ptz-focus-label" aria-hidden="true"
                  >${this.localize("ptz.focus")}</span
                >
                ${this._renderLensButton("focus_in", "+", "focus-button")}
                ${this._renderLensButton("focus_out", "−", "focus-button")}
              </div>`
            : nothing
        }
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
      const supported = this._session.supportsDirection(direction);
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
        ? this._renderPresetToggle(capability)
        : html`<div class="center-hub">
            ${this._renderLensButton("zoom_in", "+", "center-half top")}
            ${this._renderLensButton("zoom_out", "−", "center-half bottom")}
          </div>`
    }`;
  }

  private _renderPresetToggle(capability: PtzCapability) {
    const presets = capability.presets;
    if (presets.length === 0) return nothing;
    const label = this.localize(
      presets.length === 1 ? "ptz.preset" : "ptz.presets",
      { preset: presets[0]! },
    );
    return html`<button
      class="preset-toggle"
      type="button"
      aria-label=${label}
      title=${label}
      aria-haspopup=${presets.length > 1 ? "menu" : nothing}
      aria-expanded=${presets.length > 1 ? String(this._presetsOpen) : nothing}
      aria-controls=${presets.length > 1 ? "preset-menu" : nothing}
      ?disabled=${this._activePreset !== undefined}
      @pointerup=${releaseTouchFocus}
      @click=${() => (presets.length === 1 ? void this._recallPreset(presets[0]!) : this._setPresetsOpen(!this._presetsOpen))}
      @keydown=${this._handlePresetToggleKeyDown}
    >
      <ha-icon
        .icon=${presets.length === 1 ? "mdi:home" : "mdi:dots-horizontal"}
      ></ha-icon>
    </button>`;
  }

  private _renderPresetMenu(capability: PtzCapability) {
    return html`<div
      id="preset-menu"
      class="popover preset-menu"
      popover="manual"
      role="menu"
      aria-label=${this.localize("ptz.presets")}
      @pointerdown=${this._stopPropagation}
      @keydown=${this._handlePresetMenuKeyDown}
    >
      ${capability.presets.map(
        (preset) =>
          html`<button
            type="button"
            role="menuitem"
            @pointerup=${releaseTouchFocus}
            @click=${(event: MouseEvent) => {
              this._setPresetsOpen(false);
              if (event.detail === 0)
                this.renderRoot
                  .querySelector<HTMLElement>(".preset-toggle")
                  ?.focus();
              void this._recallPreset(preset);
            }}
          >
            ${preset}
          </button>`,
      )}
    </div>`;
  }

  private _setPresetsOpen(open: boolean): void {
    if (this._presetsOpen === open) return;
    this._presetsOpen = open;
    this._releasePresetOverlay?.();
    this._releasePresetOverlay = open
      ? this._session.camera?.holdOverlay()
      : undefined;
    if (open) {
      this._stop();
      void this.updateComplete.then(() => {
        if (this._presetsOpen)
          this.renderRoot
            .querySelector<HTMLElement>('[role="menuitem"]')
            ?.focus();
      });
    }
  }

  private readonly _handlePresetToggleKeyDown = (
    event: KeyboardEvent,
  ): void => {
    if (
      event.key !== "ArrowDown" ||
      (this._session.capability?.presets.length ?? 0) < 2
    )
      return;
    event.preventDefault();
    this._setPresetsOpen(true);
  };

  private readonly _handlePresetMenuKeyDown = (event: KeyboardEvent): void => {
    const items = [
      ...this.renderRoot.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]',
      ),
    ];
    const index = items.indexOf(event.target as HTMLButtonElement);
    const next =
      event.key === "ArrowDown"
        ? (index + 1) % items.length
        : event.key === "ArrowUp"
          ? (index - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : undefined;
    if (next !== undefined) {
      event.preventDefault();
      items[next]?.focus();
    }
    if (event.key === "Tab") this._setPresetsOpen(false);
  };

  private _renderLensButton(
    direction: "zoom_in" | "zoom_out" | "focus_in" | "focus_out",
    label: string,
    classes: string,
  ) {
    const accessibleLabel =
      direction === "focus_in" || direction === "focus_out"
        ? `${this.localize("ptz.focus")} ${label}`
        : this.localize(`ptz.${direction}`);
    return html`<button
      class=${classes}
      type="button"
      data-direction=${direction}
      aria-label=${accessibleLabel}
      title=${accessibleLabel}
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
    const generation = ++this._presetGeneration;
    this._activePreset = preset;
    this.requestUpdate();
    await this._session.recallPreset(preset);
    if (generation !== this._presetGeneration) return;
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
