import { renderControlTooltip } from "../tooltip";
import { controlTooltipStyles } from "../tooltip.styles";
import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  LIGHT_ERROR_TOAST_DURATION_MS,
  LIGHT_CONTROLS_TAG,
  TOAST_REGION_TAG,
} from "../../core/constants";
import { CLIENT_PROFILE } from "../../core/client-profile";
import type {
  HomeAssistant,
  HomeAssistantEntity,
} from "../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import {
  mediaOverlaySurfaceStyles,
  roundButtonStyles,
} from "../controls/overlay-control.styles";
import { toolbarIconButtonStyles } from "../controls/toolbar-icon-button.styles";
import { renderIcon } from "../icons";
import { ToastManager } from "../toast/manager";
import { releaseTouchFocus } from "../controls/control-interaction";
import { lightControlsStyles } from "./light-controls.styles";
import { AnchoredPopoverController } from "../popover/anchored-popover.controller";
import { PopoverInteractionController } from "../popover/interaction.controller";
import { PresentationLayerController } from "../presentation-layer.controller";
import {
  BottomSheetController,
  bottomSheetStyles,
  renderBottomSheetHandle,
} from "../bottom-sheet";
import { VisibilityMotion } from "../motion";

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

/** One launcher and a shared panel for a camera's configured Home Assistant lights. */
export class LightControls extends LitElement {
  public static properties = {
    lights: { attribute: false },
    interaction: { attribute: false },
    visible: { attribute: false },
    hass: { attribute: false },
    localize: { attribute: false },
    presentation: { reflect: true },
    horizontal: { attribute: false },
    _open: { state: true },
  };

  public lights: readonly LightControlReference[] = [];
  public interaction?: LightControlInteraction;
  public visible = true;
  public hass?: HomeAssistant;
  public localize: LocalizeFunction = englishLocalize;
  public presentation: "overlay" | "standard" | "metadata" = "standard";
  public horizontal = false;

  private _open = false;
  private _restoreTrigger = false;
  private readonly _dragLevels = new Map<string, number>();
  private readonly _optimisticLevels = new Map<string, number>();
  private _pendingLightIds = new Set<string>();
  private readonly _toasts = new ToastManager(this);
  private readonly _visibilityMotion = new VisibilityMotion();
  private readonly _popover = new AnchoredPopoverController(
    this,
    () => this._open,
    ".light-trigger",
    ".light-panel",
    () => !CLIENT_PROFILE.isPhone,
    { alignment: "center", preferredPlacement: "above" },
  );
  private readonly _popoverInteraction = new PopoverInteractionController(
    this,
    () => this._open,
    (_open, reason) => this._requestClose(reason === "escape"),
    ".light-trigger",
    () => !CLIENT_PROFILE.isPhone,
  );
  private readonly _modalLayer = new PresentationLayerController(this, () => {
    this.requestUpdate();
    this.renderRoot
      .querySelector<HTMLElement>(".light-panel")
      ?.focus({ preventScroll: true });
  });
  private readonly _bottomSheet = new BottomSheetController(
    () => CLIENT_PROFILE.isPhone,
    () => this.renderRoot.querySelector<HTMLElement>(".light-panel"),
    () => {
      if (CLIENT_PROFILE.isPhone && !this._restoreTrigger) {
        this._restoreTrigger = true;
        this.interaction?.reveal();
      }
      this._finishClose();
    },
  );

  public connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    const previousLights = changed.get("lights") as
      readonly LightControlReference[] | undefined;
    if (
      !this.hass ||
      !this.lights.length ||
      (previousLights &&
        previousLights.map(({ entityId }) => entityId).join() !==
          this.lights.map(({ entityId }) => entityId).join())
    )
      this.resetInteraction();
    if (changed.has("horizontal")) this._dragLevels.clear();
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
    this.resetInteraction();
    super.disconnectedCallback();
  }

  protected render() {
    if (!this.lights.length || !this.hass) return nothing;
    const on = this.lights.some(({ entityId }) => this._isOn(entityId));
    const visible = this.presentation !== "overlay" || this.visible;
    const icon =
      this.lights.length === 1
        ? (this.lights[0].icon ?? DEFAULT_LIGHT_ICON)
        : DEFAULT_LIGHT_ICON;
    const label = this.localize("light.controls");
    return html`<div class="light-layer">
      <div
        class=${`light-launcher${visible ? " visible" : ""}`}
        ?inert=${!visible}
        aria-hidden=${!visible}
      >
        <button
          class=${`light-trigger ${this.presentation === "overlay" ? "round-button wzc-media-overlay-surface" : "wzc-toolbar-icon-button no-hover"}${on ? " active" : ""}`}
          type="button"
          id="light-trigger"
          aria-label=${label}
          aria-description=${this.localize(on ? "light.any_on" : "light.none_on")}
          aria-haspopup="dialog"
          aria-expanded=${this._open}
          @click=${this._togglePanel}
          @pointerdown=${this._handleTriggerPointerDown}
          @pointerup=${releaseTouchFocus}
          @pointerenter=${this.interaction?.handlePointerEnter}
          @pointerleave=${this.interaction?.handlePointerLeave}
          @focusin=${this.interaction?.handleFocusIn}
          @focusout=${this.interaction?.handleFocusOut}
        >
          <ha-icon .icon=${icon}></ha-icon>
        </button>
        ${renderControlTooltip("light-trigger", label)}
      </div>
      ${this._open ? this._renderPanel() : this._renderNotices("overlay")}
    </div>`;
  }

  protected updated(): void {
    const launcher =
      this.renderRoot.querySelector<HTMLElement>(".light-launcher");
    this._visibilityMotion.update(
      launcher ?? undefined,
      launcher?.classList.contains("visible") ?? false,
    );
    if (!this._open || !CLIENT_PROFILE.isPhone) return;
    const dialog =
      this.renderRoot.querySelector<HTMLDialogElement>("dialog.light-panel");
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
      this._modalLayer.activate(dialog);
    }
    this._bottomSheet.open();
  }

  private _renderPanel() {
    const title = this.localize("light.controls");
    const content = html`
      ${CLIENT_PROFILE.isPhone ? renderBottomSheetHandle(this._bottomSheet) : nothing}
      <div class="sheet-heading">
        <h3>${title}</h3>
        <button
          class="sheet-close"
          type="button"
          title=${this.localize("common.close")}
          aria-label=${this.localize("common.close")}
          @click=${this._closeFromControl}
        >
          ${renderIcon("close")}
        </button>
      </div>
      <div
        class=${`light-grid${this.horizontal ? " horizontal" : ""}`}
        style=${`--wzc-light-count:${this.lights.length}`}
      >
        ${this.lights.map((light) => this._renderLight(light))}
      </div>
      ${this._renderNotices("inline")}
    `;
    const panelStyle = `--wzc-light-count:${this.lights.length}`;
    return CLIENT_PROFILE.isPhone
      ? html`<dialog
          class="light-panel wzc-phone-bottom-sheet"
          style=${panelStyle}
          aria-label=${title}
          data-media-touch-ignore
          @cancel=${this._closeFromControl}
          @click=${this._backdropClick}
        >
          ${content}
        </dialog>`
      : html`<section
          class="light-panel"
          style=${panelStyle}
          popover="manual"
          role="dialog"
          aria-label=${title}
          data-media-touch-ignore
        >
          ${content}
        </section>`;
  }

  private _renderLight({ entityId, icon }: LightControlReference) {
    const entity = this.hass?.states[entityId];
    const name = lightName(entityId, entity);
    const on = this._isOn(entityId);
    const disabled =
      !entity ||
      ["unavailable", "unknown"].includes(entity.state) ||
      this._pendingLightIds.has(entityId);
    const powerLabel = this.localize(on ? "light.turn_off" : "light.turn_on", {
      name,
    });
    return html`<section
      class="light-control"
      data-light-id=${entityId}
      role="group"
      aria-label=${this.localize("light.dimmer", { name })}
    >
      <h4 class="light-name" title=${name}>
        ${icon ? html`<ha-icon .icon=${icon}></ha-icon>` : nothing}<span
          >${name}</span
        >
      </h4>
      <ha-control-slider
        ?vertical=${!this.horizontal}
        show-handle
        touch-action="none"
        tooltip-mode="interaction"
        tooltip-position="top"
        unit="%"
        min="0"
        max="100"
        step="1"
        .value=${this._displayLevel(entityId)}
        .label=${this.localize("light.brightness", { name })}
        .locale=${this.hass?.locale}
        .disabled=${disabled}
        @slider-moved=${(event: CustomEvent<{ value?: number }>) => this._brightnessMoved(entityId, event.detail.value)}
        @value-changed=${(event: CustomEvent<{ value: number }>) => this._brightnessChanged(entityId, event.detail.value)}
      ></ha-control-slider>
      <button
        class=${`round-button power-button${on ? " on" : ""}`}
        type="button"
        title=${powerLabel}
        aria-label=${powerLabel}
        aria-pressed=${on}
        ?disabled=${disabled}
        @pointerup=${releaseTouchFocus}
        @click=${() => void this._toggle(entityId)}
      >
        ${renderIcon("power")}
      </button>
    </section>`;
  }

  private _renderNotices(mode: "inline" | "overlay") {
    return staticHtml`<${toastRegionTag} class="light-toast" .mode=${mode} .notices=${this._toasts.notices}></${toastRegionTag}>`;
  }

  protected resetInteraction(): void {
    this._restoreTrigger = false;
    this._finishClose();
  }

  private readonly _togglePanel = (): void => {
    if (this._open) this._requestClose(false);
    else {
      this.interaction?.reveal();
      this._open = true;
    }
  };

  private readonly _handleTriggerPointerDown = (event: PointerEvent): void => {
    if (this.presentation !== "overlay") return;
    event.stopPropagation();
    this.interaction?.reveal();
  };

  private readonly _closeFromControl = (event: Event): void => {
    event.preventDefault();
    this._requestClose(true);
  };

  private readonly _backdropClick = (event: MouseEvent): void => {
    if (event.target !== event.currentTarget) return;
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      this._requestClose(true);
  };

  private _requestClose(restoreTrigger: boolean): void {
    if (!this._open) return;
    if (restoreTrigger) this.interaction?.reveal();
    this._restoreTrigger ||= restoreTrigger;
    this._bottomSheet.requestClose();
  }

  private _finishClose(): void {
    this._dragLevels.clear();
    this._bottomSheet.deactivate();
    this._modalLayer.deactivate();
    this._open = false;
    const restore = this._restoreTrigger;
    this._restoreTrigger = false;
    if (restore)
      void this.updateComplete.then(() =>
        this.renderRoot.querySelector<HTMLElement>(".light-trigger")?.focus(),
      );
  }

  private _displayLevel(entityId: string): number {
    return (
      this._dragLevels.get(entityId) ??
      this._optimisticLevels.get(entityId) ??
      brightnessPercentage(this.hass?.states[entityId])
    );
  }

  private _isOn(entityId: string): boolean {
    const pending =
      this._dragLevels.get(entityId) ?? this._optimisticLevels.get(entityId);
    return pending === undefined
      ? this.hass?.states[entityId]?.state === "on"
      : pending > 0;
  }

  private _brightnessMoved(entityId: string, value: number | undefined): void {
    if (!this._open) return;
    const level = sliderLevel(value);
    if (level === undefined) this._dragLevels.delete(entityId);
    else this._dragLevels.set(entityId, level);
    this.requestUpdate();
  }

  private _brightnessChanged(entityId: string, value: number): void {
    const level = sliderLevel(value);
    if (
      !this._open ||
      level === undefined ||
      this._pendingLightIds.has(entityId)
    )
      return;
    this._dragLevels.delete(entityId);
    this._optimisticLevels.set(entityId, level);
    void this._callLight(
      entityId,
      level === 0 ? "turn_off" : "turn_on",
      level === 0 ? undefined : { brightness_pct: level },
    );
  }

  private async _toggle(entityId: string): Promise<void> {
    if (this._pendingLightIds.has(entityId)) return;
    const entity = this.hass?.states[entityId];
    const service = this._isOn(entityId) ? "turn_off" : "turn_on";
    this._optimisticLevels.set(
      entityId,
      service === "turn_off" ? 0 : retainedBrightnessPercentage(entity) || 100,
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

  static styles = [
    controlTooltipStyles,
    roundButtonStyles,
    toolbarIconButtonStyles,
    lightControlsStyles,
    mediaOverlaySurfaceStyles,
    bottomSheetStyles,
  ];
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
  return entity?.state === "on"
    ? (retainedBrightnessPercentage(entity) ?? 100)
    : 0;
}

function retainedBrightnessPercentage(
  entity: HomeAssistantEntity | undefined,
): number | undefined {
  const brightness = entity?.attributes.brightness;
  return typeof brightness === "number"
    ? Math.round((Math.max(0, Math.min(255, brightness)) / 255) * 100)
    : undefined;
}

if (!customElements.get(LIGHT_CONTROLS_TAG))
  customElements.define(LIGHT_CONTROLS_TAG, LightControls);
declare global {
  interface HTMLElementTagNameMap {
    [LIGHT_CONTROLS_TAG]: LightControls;
  }
}
