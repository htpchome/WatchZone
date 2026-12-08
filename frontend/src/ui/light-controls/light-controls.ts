import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  LIGHT_ERROR_TOAST_DURATION_MS,
  LIGHT_LONG_PRESS_MS,
  LIGHT_CONTROLS_TAG,
  TOAST_REGION_TAG,
} from "../../core/constants";
import type {
  HomeAssistant,
  HomeAssistantEntity,
} from "../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { roundButtonStyles } from "../controls/overlay-control.styles";
import { renderIcon } from "../icons";
import { ToastManager } from "../toast/manager";
import { releaseTouchFocus } from "../controls/control-interaction";
import { PressInteractionController } from "../press";
import { lightControlsStyles } from "./light-controls.styles";
import { AnchoredPopoverController } from "../popover/anchored-popover.controller";
import { PopoverInteractionController } from "../popover/interaction.controller";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
  VisibilityMotion,
} from "../motion";

const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);
const LIGHT_TOAST_KEY = "light-control-status";
const DEFAULT_LIGHT_ICON = "mdi:lightbulb";

export interface LightControlReference {
  readonly entityId: string;
  readonly icon?: string;
}

/** Optional host-owned media-overlay interaction; the UI does not own cameras. */
export interface LightControlInteraction {
  reveal(): void;
  handlePointerEnter(event: PointerEvent): void;
  handlePointerLeave(event: PointerEvent): void;
  handleFocusIn(event: FocusEvent): void;
  handleFocusOut(event: FocusEvent): void;
}

/** Shared Home Assistant linked-light presentation and interaction. */
export class LightControls extends LitElement {
  public static properties = {
    lights: { attribute: false },
    interaction: { attribute: false },
    visible: { attribute: false },
    hass: { attribute: false },
    localize: { attribute: false },
    presentation: { reflect: true },
  };

  private _longPressOpened = false;
  private _openLightId?: string;
  private _dragBrightness?: number;
  private readonly _optimisticLevels = new Map<string, number>();
  private _pendingLightIds = new Set<string>();
  private _pressLightId?: string;
  private _pressTimer?: ReturnType<typeof setTimeout>;
  private readonly _toasts = new ToastManager(this);
  private readonly _visibilityMotion = new VisibilityMotion();
  private readonly _popover = new AnchoredPopoverController(
    this,
    () => this._openLightId !== undefined,
    '.light-button[aria-expanded="true"]',
    ".dimmer-panel",
    undefined,
    { alignment: "center", preferredPlacement: "above" },
  );
  private readonly _popoverInteraction = new PopoverInteractionController(
    this,
    () => this._openLightId !== undefined,
    () => this._closeDimmer(),
    '.light-button[aria-expanded="true"]',
    undefined,
    ".dimmer-panel",
  );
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

  public lights: readonly LightControlReference[] = [];
  public interaction?: LightControlInteraction;
  public visible = true;
  public hass?: HomeAssistant;
  public localize: LocalizeFunction = englishLocalize;
  public presentation: "overlay" | "standard" | "metadata" = "standard";

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (
      this._openLightId &&
      !this.lights.some(({ entityId }) => entityId === this._openLightId)
    ) {
      this.resetInteraction();
    }
    const previousHass = changed.get("hass") as HomeAssistant | undefined;
    if (changed.has("hass") && previousHass) {
      for (const entityId of this._optimisticLevels.keys()) {
        if (previousHass.states[entityId] !== this.hass?.states[entityId])
          this._optimisticLevels.delete(entityId);
      }
    }
  }

  public disconnectedCallback(): void {
    this._visibilityMotion.disconnect();
    for (const { motion } of this._levelMotions.values()) motion.cancel();
    this._levelMotions.clear();
    this._cancelPress();
    this._closeDimmer();
    super.disconnectedCallback();
  }

  protected render() {
    if (this.lights.length === 0 || !this.hass) return nothing;
    const lights = this.lights.map(({ entityId, icon }) => ({
      entity: this.hass?.states[entityId],
      entityId,
      icon,
    }));
    const visible =
      this.presentation !== "overlay" ||
      this.visible ||
      this._openLightId !== undefined;
    const openLight = lights.find(
      ({ entityId }) => entityId === this._openLightId,
    );

    return staticHtml`<div class="light-layer">
      <${toastRegionTag}
        class="light-toast"
        mode="overlay"
        .notices=${this._toasts.notices}
      ></${toastRegionTag}>
      <div
        class=${visible ? "light-stack visible" : "light-stack"}
        aria-hidden=${visible ? "false" : "true"}
        ?inert=${!visible}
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
          @pointerenter=${this.interaction?.handlePointerEnter}
          @pointerleave=${this.interaction?.handlePointerLeave}
          @focusin=${this.interaction?.handleFocusIn}
          @focusout=${this.interaction?.handleFocusOut}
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
    const on = this._isOn(entityId, entity);
    const pending = this._pendingLightIds.has(entityId);
    const title = on
      ? this.localize("light.turn_off", { name })
      : this.localize("light.turn_on", { name });
    return html`<button
      class=${on ? "round-button light-button on" : "round-button light-button"}
      type="button"
      data-light-id=${entityId}
      data-light-level=${String(level)}
      style=${`--wzc-light-level:${level}%`}
      title=${title}
      aria-label=${title}
      aria-pressed=${on ? "true" : "false"}
      aria-haspopup="dialog"
      aria-expanded=${String(entityId === this._openLightId)}
      ?disabled=${!entity || pending}
      @click=${this._preventClick}
      @contextmenu=${this._preventClick}
      @pointerdown=${this._press.handlePointerDown}
      @pointerup=${this._press.handlePointerUp}
      @pointercancel=${this._press.handlePointerCancel}
      @lostpointercapture=${this._press.handlePointerCancel}
      @keydown=${this._handleKeyDown}
      @keyup=${this._handleKeyUp}
      @focus=${this.interaction?.reveal}
    >
      ${
        this.presentation === "metadata"
          ? html`<span class="light-disc"
              ><span class="light-fill" style=${`block-size:${level}%`}></span
            ></span>`
          : html`<span
              class="light-fill"
              style=${`block-size:${level}%`}
            ></span>`
      }
      <ha-icon .icon=${icon ?? DEFAULT_LIGHT_ICON}></ha-icon>
    </button>`;
  }

  private _renderDimmer(
    entityId: string,
    entity: HomeAssistantEntity | undefined,
  ) {
    const name = lightName(entityId, entity);
    const on = this._isOn(entityId, entity);
    return html`<div
      class="dimmer-panel"
      popover="manual"
      role="dialog"
      aria-label=${this.localize("light.dimmer", { name })}
    >
      <span class="dimmer-name" title=${name}>${name}</span>
      <ha-control-slider
        vertical
        show-handle
        tooltip-mode="interaction"
        tooltip-position="top"
        unit="%"
        min="0"
        max="100"
        step="1"
        .value=${this._displayLevel(entityId, entity)}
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

  protected resetInteraction(): void {
    this._cancelPress();
    this._closeDimmer();
  }

  private _displayLevel(
    entityId: string,
    entity: HomeAssistantEntity | undefined,
  ): number {
    const optimistic = this._previewLevel(entityId);
    if (optimistic !== undefined) return optimistic;
    return brightnessPercentage(entity);
  }

  private _isOn(
    entityId: string,
    entity: HomeAssistantEntity | undefined,
  ): boolean {
    const optimistic = this._previewLevel(entityId);
    return optimistic === undefined ? entity?.state === "on" : optimistic > 0;
  }

  private _previewLevel(entityId: string): number | undefined {
    return (
      (this._openLightId === entityId ? this._dragBrightness : undefined) ??
      this._optimisticLevels.get(entityId)
    );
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
    this.interaction?.reveal();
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
    this._dragBrightness = undefined;
    this._openLightId = entityId;
    this.interaction?.reveal();
    this.requestUpdate();
  }

  private readonly _closeDimmer = (): void => {
    this._dragBrightness = undefined;
    this._openLightId = undefined;
    this.requestUpdate();
  };

  private readonly _handleBrightnessMoved = (
    event: CustomEvent<{ value?: number }>,
  ): void => {
    // HA emits undefined both on cancellation and immediately before commit.
    this._dragBrightness = sliderLevel(event.detail.value);
    this.requestUpdate();
  };

  private readonly _handleBrightnessChange = (
    event: CustomEvent<{ value: number }>,
  ): void => {
    const level = sliderLevel(event.detail.value);
    if (!this._openLightId || level === undefined) return;
    this._dragBrightness = undefined;
    this._optimisticLevels.set(this._openLightId, level);
    void this._callLight(
      this._openLightId,
      level === 0 ? "turn_off" : "turn_on",
      level === 0 ? undefined : { brightness_pct: level },
    );
  };

  private readonly _toggleFromButton = (event: Event): void => {
    const entityId = (event.currentTarget as HTMLElement).dataset.lightId;
    if (entityId) void this._toggle(entityId);
  };

  private async _toggle(entityId: string): Promise<void> {
    if (this._pendingLightIds.has(entityId)) return;
    const entity = this.hass?.states[entityId];
    const service = this._isOn(entityId, entity) ? "turn_off" : "turn_on";
    if (service === "turn_off") this._optimisticLevels.set(entityId, 0);
    else
      this._optimisticLevels.set(
        entityId,
        retainedBrightnessPercentage(entity) || 100,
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

  static styles = [roundButtonStyles, lightControlsStyles];
}

function lightName(
  entityId: string,
  entity: HomeAssistantEntity | undefined,
): string {
  const name = entity?.attributes.friendly_name;
  return typeof name === "string" && name.trim() ? name : entityId;
}

function sliderLevel(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(Math.max(0, Math.min(100, value)))
    : undefined;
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

if (!customElements.get(LIGHT_CONTROLS_TAG)) {
  customElements.define(LIGHT_CONTROLS_TAG, LightControls);
}

declare global {
  interface HTMLElementTagNameMap {
    [LIGHT_CONTROLS_TAG]: LightControls;
  }
}
