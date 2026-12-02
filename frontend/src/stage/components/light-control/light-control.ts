import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  LIGHT_ERROR_TOAST_DURATION_MS,
  LIGHT_LONG_PRESS_MS,
  LIGHT_TAG,
  RECORDED_TRANSPORT_POPOVER_DISMISS_MS,
  TOAST_REGION_TAG,
} from "../../../core/constants";
import type {
  ActiveCameraSession,
  CameraSessionContext,
} from "../../camera-session-context";
import type {
  HomeAssistant,
  HomeAssistantEntity,
} from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { roundButtonStyles } from "../../../ui/controls/overlay-control.styles";
import { renderIcon } from "../../../ui/icons";
import { ToastManager } from "../../../ui/toast/manager";
import { releaseTouchFocus } from "../../../ui/controls/control-interaction";
import { PressInteractionController } from "../../../ui/press";
import type { CameraLightConfig } from "./index";
import { lightControlStyles } from "./light-control.styles";
import { OverlayInteractionController } from "../../overlay-interaction.controller";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
  VisibilityMotion,
} from "../../../ui/motion";

const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);
const LIGHT_TOAST_KEY = "light-control-status";
const DEFAULT_LIGHT_ICON = "mdi:lightbulb";

/** Independently placeable Home Assistant light controls for the active camera. */
export class LightControlComponent extends LitElement {
  public static properties = {
    cameras: { attribute: false },
    cameraSession: { attribute: false },
    hass: { attribute: false },
    localize: { attribute: false },
    presentation: { reflect: true },
  };

  private _activeCamera?: ActiveCameraSession;
  private _cameraContext?: CameraSessionContext;
  private _longPressOpened = false;
  private _dimmerDismissTimer?: ReturnType<typeof setTimeout>;
  private _hoverOpenedLightId?: string;
  private _openLightId?: string;
  private readonly _optimisticLevels = new Map<string, number>();
  private _panelBrightness = 100;
  private _pendingLightIds = new Set<string>();
  private _pressLightId?: string;
  private _pressTimer?: ReturnType<typeof setTimeout>;
  private _releaseOverlay?: () => void;
  private _unsubscribeCamera?: () => void;
  private readonly _toasts = new ToastManager(this);
  private readonly _overlay = new OverlayInteractionController(this);
  private readonly _visibilityMotion = new VisibilityMotion();
  private readonly _levelMotions = new Map<
    string,
    { level: number; readonly motion: OwnedMotion }
  >();
  private readonly _press = new PressInteractionController<string>(this, {
    actionFor: (target) => target.dataset.lightId,
    end: (entityId, cancelled) => {
      if (cancelled) this._cancelPress();
      else this._finishPress(entityId);
    },
    start: (entityId) => this._beginPress(entityId),
  });

  public cameras: readonly CameraLightConfig[] = [];
  public cameraSession?: CameraSessionContext;
  public hass?: HomeAssistant;
  public localize: LocalizeFunction = englishLocalize;
  public presentation: "overlay" | "standard" = "standard";

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    this._bindCameraContext();
    this._overlay.configure(
      this.presentation === "overlay" ? this._activeCamera : undefined,
    );
    if (changed.has("hass") && changed.get("hass") !== undefined) {
      this._optimisticLevels.clear();
    }
  }

  public disconnectedCallback(): void {
    this._visibilityMotion.disconnect();
    for (const { motion } of this._levelMotions.values()) motion.cancel();
    this._levelMotions.clear();
    this._unsubscribeCamera?.();
    this._unsubscribeCamera = undefined;
    this._cameraContext = undefined;
    this._cancelPress();
    this._closeDimmer();
    super.disconnectedCallback();
  }

  protected render() {
    const camera = this._activeCamera;
    const configs = this._activeConfigs();
    if (!camera || configs.length === 0 || !this.hass) return nothing;
    const lights = [
      ...new Map(
        configs
          .flatMap(({ lights }) => lights)
          .map((light) => [light.entityId, light]),
      ).values(),
    ].map(({ entityId, icon }) => ({
      entity: this.hass?.states[entityId],
      entityId,
      icon,
    }));
    const visible =
      this.presentation !== "overlay" ||
      camera.overlayVisible ||
      this._openLightId !== undefined;
    const openLight = lights.find(
      ({ entityId }) => entityId === this._openLightId,
    );
    const openLightIndex = lights.findIndex(
      ({ entityId }) => entityId === this._openLightId,
    );

    return staticHtml`<div class="light-layer">
      <${toastRegionTag}
        class="light-toast"
        mode="overlay"
        .notices=${this._toasts.notices}
      ></${toastRegionTag}>
      <div
        class=${[
          "light-stack",
          visible ? "visible" : "",
          openLightIndex === 0
            ? "open-leading"
            : openLightIndex > 0
              ? "open-trailing"
              : "",
        ]
          .filter(Boolean)
          .join(" ")}
        aria-hidden=${visible ? "false" : "true"}
        ?inert=${!visible}
        @pointerleave=${this._handleLightButtonsPointerLeave}
      >
        ${
          openLight
            ? this._renderDimmer(openLight.entityId, openLight.entity)
            : nothing
        }
        <div
          class="light-buttons"
          role="group"
          aria-label=${this.localize("light.controls")}
          @pointerenter=${this._overlay.handlePointerEnter}
          @pointerleave=${this._overlay.handlePointerLeave}
          @focusin=${this._overlay.handleFocusIn}
          @focusout=${this._overlay.handleFocusOut}
        >
          ${lights.map(({ entityId, entity, icon }) =>
            this._renderLightButton(entityId, entity, icon),
          )}
        </div>
      </div>
    </div>`;
  }

  protected updated(): void {
    const stack =
      this.renderRoot.querySelector<HTMLElement>(".light-stack") ?? undefined;
    this._visibilityMotion.update(
      stack,
      stack?.classList.contains("visible") ?? false,
    );
    const activeIds = new Set<string>();
    for (const button of this.renderRoot.querySelectorAll<HTMLElement>(
      ".light-button[data-light-id]",
    )) {
      const entityId = button.dataset.lightId;
      const level = Number(button.dataset.lightLevel);
      const fill = button.querySelector<HTMLElement>(".light-fill");
      if (!entityId || !fill || !Number.isFinite(level)) continue;
      activeIds.add(entityId);
      const state = this._levelMotions.get(entityId);
      if (!state) {
        this._levelMotions.set(entityId, {
          level,
          motion: new OwnedMotion(),
        });
      } else if (state.level !== level) {
        state.level = level;
        state.motion.start(
          fill,
          { blockSize: `${level}%` },
          { duration: motionDurations.standard, ease: motionEasings.standard },
        );
      }
    }
    for (const [entityId, state] of this._levelMotions) {
      if (activeIds.has(entityId)) continue;
      state.motion.cancel();
      this._levelMotions.delete(entityId);
    }
  }

  private _renderLightButton(
    entityId: string,
    entity: HomeAssistantEntity | undefined,
    icon: string | undefined,
  ) {
    const name = lightName(entityId, entity);
    const level = this._displayLevel(entityId, entity);
    const pending = this._pendingLightIds.has(entityId);
    const title =
      entity?.state === "on"
        ? this.localize("light.turn_off", { name })
        : this.localize("light.turn_on", { name });
    return html`<button
      class=${
        entity?.state === "on"
          ? "round-button light-button on"
          : "round-button light-button"
      }
      type="button"
      data-light-id=${entityId}
      data-light-level=${String(level)}
      style=${`--wzc-light-level:${level}%`}
      title=${title}
      aria-label=${title}
      aria-pressed=${entity?.state === "on" ? "true" : "false"}
      aria-haspopup="dialog"
      ?disabled=${!entity || pending}
      @click=${this._preventClick}
      @contextmenu=${this._preventClick}
      @pointerdown=${this._press.handlePointerDown}
      @pointerenter=${this._handleLightButtonPointerEnter}
      @pointerup=${this._press.handlePointerUp}
      @pointercancel=${this._press.handlePointerCancel}
      @lostpointercapture=${this._press.handlePointerCancel}
      @keydown=${this._handleKeyDown}
      @keyup=${this._handleKeyUp}
      @focus=${this._overlay.reveal}
    >
      <span class="light-fill" style=${`block-size:${level}%`}></span>
      <ha-icon .icon=${icon ?? DEFAULT_LIGHT_ICON}></ha-icon>
    </button>`;
  }

  private _renderDimmer(
    entityId: string,
    entity: HomeAssistantEntity | undefined,
  ) {
    const name = lightName(entityId, entity);
    const on = entity?.state === "on";
    return html`<div
      class="dimmer-panel"
      role="dialog"
      aria-label=${this.localize("light.dimmer", { name })}
      @pointerdown=${this._clearDimmerDismissTimer}
      @pointerup=${this._restartDimmerDismissTimer}
      @pointercancel=${this._restartDimmerDismissTimer}
    >
      <span class="dimmer-name">${name}</span>
      <ha-control-slider
        vertical
        show-handle
        tooltip-mode="interaction"
        unit="%"
        min="1"
        max="100"
        step="1"
        .value=${this._panelBrightness}
        .label=${this.localize("light.brightness", { name })}
        .locale=${this.hass?.locale}
        .disabled=${this._pendingLightIds.has(entityId)}
        @slider-moved=${this._handleBrightnessMoved}
        @value-changed=${this._handleBrightnessChange}
      ></ha-control-slider>
      <button
        class=${
          on ? "round-button power-button on" : "round-button power-button"
        }
        type="button"
        data-light-id=${entityId}
        title=${
          on
            ? this.localize("light.turn_off", { name })
            : this.localize("light.turn_on", { name })
        }
        aria-label=${
          on
            ? this.localize("light.turn_off", { name })
            : this.localize("light.turn_on", { name })
        }
        aria-pressed=${on ? "true" : "false"}
        ?disabled=${this._pendingLightIds.has(entityId)}
        @pointerup=${releaseTouchFocus}
        @click=${this._toggleFromButton}
      >
        ${renderIcon("power")}
      </button>
    </div>`;
  }

  private _bindCameraContext(): void {
    if (this._cameraContext === this.cameraSession) return;
    this._unsubscribeCamera?.();
    this._cameraContext = this.cameraSession;
    this._unsubscribeCamera = this.cameraSession?.subscribe((camera) => {
      if (camera?.entityId !== this._activeCamera?.entityId) {
        this._overlay.release();
        this._closeDimmer();
      }
      this._activeCamera = camera;
      this.requestUpdate();
    });
  }

  private _activeConfigs(): readonly CameraLightConfig[] {
    const camera = this._activeCamera;
    if (!camera) return [];
    const entityIds = new Set(
      camera.lightEntityIds?.length ? camera.lightEntityIds : [camera.entityId],
    );
    return this.cameras.filter(({ cameraEntityId }) =>
      entityIds.has(cameraEntityId),
    );
  }

  private _displayLevel(
    entityId: string,
    entity: HomeAssistantEntity | undefined,
  ): number {
    const optimistic = this._optimisticLevels.get(entityId);
    if (optimistic !== undefined) return optimistic;
    return brightnessPercentage(entity);
  }

  private readonly _handleKeyDown = (event: KeyboardEvent): void => {
    const entityId = (event.currentTarget as HTMLElement).dataset.lightId;
    if (event.key === "ArrowUp" && entityId) {
      event.preventDefault();
      this._openDimmer(entityId);
      return;
    }
    this._press.handleKeyDown(event);
  };

  private readonly _handleKeyUp = (event: KeyboardEvent): void => {
    this._press.handleKeyUp(event);
  };

  private _beginPress(entityId: string): void {
    if (!entityId) return;
    this._cancelPress();
    this._pressLightId = entityId;
    this._longPressOpened = false;
    this._overlay.reveal();
    this._pressTimer = setTimeout(() => {
      if (this._pressLightId !== entityId) return;
      this._longPressOpened = true;
      this._openDimmer(entityId);
    }, LIGHT_LONG_PRESS_MS);
  }

  private _finishPress(entityId: string | undefined): void {
    const toggle =
      Boolean(entityId) &&
      entityId === this._pressLightId &&
      !this._longPressOpened;
    this._cancelPress();
    if (toggle && entityId) void this._toggle(entityId);
  }

  private _cancelPress(): void {
    if (this._pressTimer) clearTimeout(this._pressTimer);
    this._pressTimer = undefined;
    this._pressLightId = undefined;
    this._longPressOpened = false;
  }

  private _openDimmer(entityId: string): void {
    const entity = this.hass?.states[entityId];
    this._openLightId = entityId;
    this._panelBrightness = Math.max(
      1,
      retainedBrightnessPercentage(entity) ?? 100,
    );
    this._releaseOverlay?.();
    this._releaseOverlay = this._activeCamera?.holdOverlay();
    this._overlay.reveal();
    document.addEventListener(
      "pointerdown",
      this._handleOutsidePointerDown,
      true,
    );
    this._restartDimmerDismissTimer();
    this.requestUpdate();
  }

  private readonly _closeDimmer = (): void => {
    this._clearDimmerDismissTimer();
    this._hoverOpenedLightId = undefined;
    this._openLightId = undefined;
    document.removeEventListener(
      "pointerdown",
      this._handleOutsidePointerDown,
      true,
    );
    this._releaseOverlay?.();
    this._releaseOverlay = undefined;
    this.requestUpdate();
  };

  private readonly _handleBrightnessMoved = (
    event: CustomEvent<{ value?: number }>,
  ): void => {
    if (typeof event.detail.value !== "number") return;
    this._restartDimmerDismissTimer();
    this._panelBrightness = event.detail.value;
    if (this._openLightId) {
      this._optimisticLevels.set(this._openLightId, this._panelBrightness);
    }
    this.requestUpdate();
  };

  private readonly _handleBrightnessChange = (
    event: CustomEvent<{ value: number }>,
  ): void => {
    if (!this._openLightId) return;
    this._panelBrightness = event.detail.value;
    this._optimisticLevels.set(this._openLightId, this._panelBrightness);
    void this._callLight(this._openLightId, "turn_on", {
      brightness_pct: this._panelBrightness,
    });
  };

  private readonly _toggleFromButton = (event: Event): void => {
    this._restartDimmerDismissTimer();
    const entityId = (event.currentTarget as HTMLElement).dataset.lightId;
    if (entityId) void this._toggle(entityId);
  };

  private async _toggle(entityId: string): Promise<void> {
    const entity = this.hass?.states[entityId];
    const service = entity?.state === "on" ? "turn_off" : "turn_on";
    if (service === "turn_off") this._optimisticLevels.set(entityId, 0);
    else
      this._optimisticLevels.set(
        entityId,
        retainedBrightnessPercentage(entity) ?? 100,
      );
    this.requestUpdate();
    await this._callLight(entityId, service);
  }

  private async _callLight(
    entityId: string,
    service: "turn_off" | "turn_on",
    data?: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const hass = this.hass;
    if (!hass || this._pendingLightIds.has(entityId)) return;
    this._pendingLightIds = new Set(this._pendingLightIds).add(entityId);
    this.requestUpdate();
    try {
      await hass.callService("light", service, data, { entity_id: entityId });
    } catch {
      this._optimisticLevels.delete(entityId);
      this._toasts.error(this.localize("light.failed"), {
        durationMs: LIGHT_ERROR_TOAST_DURATION_MS,
        key: LIGHT_TOAST_KEY,
      });
    } finally {
      const pending = new Set(this._pendingLightIds);
      pending.delete(entityId);
      this._pendingLightIds = pending;
      this.requestUpdate();
    }
  }

  private readonly _preventClick = (event: Event): void =>
    event.preventDefault();
  private readonly _handleLightButtonPointerEnter = (
    event: PointerEvent,
  ): void => {
    if (event.pointerType !== "mouse") return;
    const entityId = (event.currentTarget as HTMLElement).dataset.lightId;
    if (!entityId) return;
    this._hoverOpenedLightId = entityId;
    this._openDimmer(entityId);
    this._clearDimmerDismissTimer();
  };
  private readonly _handleLightButtonsPointerLeave = (
    event: PointerEvent,
  ): void => {
    this._overlay.handlePointerLeave();
    if (event.pointerType === "mouse" && this._hoverOpenedLightId) {
      this._closeDimmer();
    }
  };
  private readonly _restartDimmerDismissTimer = (): void => {
    this._clearDimmerDismissTimer();
    if (!this._openLightId || this._hoverOpenedLightId) return;
    this._dimmerDismissTimer = setTimeout(
      this._closeDimmer,
      RECORDED_TRANSPORT_POPOVER_DISMISS_MS,
    );
  };
  private readonly _clearDimmerDismissTimer = (): void => {
    if (this._dimmerDismissTimer !== undefined) {
      clearTimeout(this._dimmerDismissTimer);
    }
    this._dimmerDismissTimer = undefined;
  };
  private readonly _handleOutsidePointerDown = (event: PointerEvent): void => {
    const panel = this.renderRoot.querySelector(".dimmer-panel");
    if (panel && event.composedPath().includes(panel)) return;
    this._closeDimmer();
  };

  static styles = [roundButtonStyles, lightControlStyles];
}

function lightName(
  entityId: string,
  entity: HomeAssistantEntity | undefined,
): string {
  const name = entity?.attributes.friendly_name;
  return typeof name === "string" && name.trim() ? name : entityId;
}

function brightnessPercentage(entity: HomeAssistantEntity | undefined): number {
  if (entity?.state !== "on") return 0;
  return retainedBrightnessPercentage(entity) ?? 100;
}

function retainedBrightnessPercentage(
  entity: HomeAssistantEntity | undefined,
): number | undefined {
  const brightness = entity?.attributes.brightness;
  return typeof brightness === "number"
    ? Math.round((Math.max(0, Math.min(255, brightness)) / 255) * 100)
    : undefined;
}

if (!customElements.get(LIGHT_TAG)) {
  customElements.define(LIGHT_TAG, LightControlComponent);
}

declare global {
  interface HTMLElementTagNameMap {
    [LIGHT_TAG]: LightControlComponent;
  }
}
