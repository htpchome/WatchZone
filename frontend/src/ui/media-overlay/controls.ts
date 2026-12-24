import { renderControlTooltip } from "../tooltip";
import { controlTooltipStyles } from "../tooltip.styles";
import { html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";

import {
  MEDIA_VOLUME_CHANGE_EVENT,
  MEDIA_VOLUME_LONG_PRESS_MS,
  MEDIA_CONTROL_EVENT,
  MEDIA_CONTROLS_TAG,
  MEDIA_OVERLAY_INTERACTION_EVENT,
} from "../../core/constants";
import { renderIcon, type IconName } from "../icons";
import { releaseTouchFocus } from "../controls/control-interaction";
import { mediaControlsOverlayStyles } from "./controls.styles";
import { mediaOverlayControlButtonStyles } from "../controls/overlay-control.styles";
import { VisibilityMotion } from "../motion";
import { PressInteractionController } from "../press";
import { PresentationLayerController } from "../presentation-layer.controller";
import { PopoverInteractionController } from "../popover/interaction.controller";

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
  readonly opener?: HTMLElement;
}

/** Renders provider- and player-neutral media controls in one geometry system. */
export class MediaControlsOverlay extends LitElement {
  public static properties = {
    controls: { attribute: false },
    _railCapacity: { state: true },
    live: { type: Boolean, reflect: true },
    scope: { attribute: false },
    muted: { attribute: false },
    volume: { attribute: false },
    volumeControllable: { attribute: false },
    volumeLabel: { attribute: false },
    moreLabel: { attribute: false },
    holdOverlay: { attribute: false },
    _moreExpanded: { state: true },
    _volumeExpanded: { state: true },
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
  public live = false;
  public scope?: string;
  public muted = true;
  public volume = 1;
  public volumeControllable = false;
  public volumeLabel = "";
  public moreLabel = "";
  public holdOverlay?: () => () => void;
  private _moreExpanded = false;
  private _railCapacity = Infinity;
  private _volumeExpanded = false;
  private _longPress = false;
  private _suppressVolumeClick = false;
  private _pressTimer?: ReturnType<typeof setTimeout>;
  private _volumeHoverTimer?: ReturnType<typeof setTimeout>;
  private _volumeHovered = false;
  private _releaseVolumeHold?: () => void;
  private _resizeObserver?: ResizeObserver;
  private _positionFrame?: number;
  private _volumePanel?: HTMLElement;
  private readonly _volumeLayer = new PresentationLayerController(this, () =>
    this._scheduleVolumePosition(),
  );
  private readonly _moreMotion = new VisibilityMotion();
  private readonly _volumeInteraction = new PopoverInteractionController(
    this,
    () => this._volumeExpanded,
    () => this._dismissVolume(),
    '[data-control="mute"]',
    () => this.live,
    ".volume-panel",
  );
  private readonly _volumeMotion = new VisibilityMotion();
  private readonly _volumePress = new PressInteractionController(this, {
    actionFor: () => "volume",
    start: () => {
      this._clearPress();
      this._longPress = false;
      this._suppressVolumeClick = false;
      this._pressTimer = setTimeout(() => {
        this._longPress = true;
        this._showVolume();
      }, MEDIA_VOLUME_LONG_PRESS_MS);
    },
    end: (_action, cancelled) => {
      this._clearPress();
      // WebKit suppresses a native touch click after the captured press. Own
      // pointer activation here and ignore any compatibility click elsewhere.
      this._suppressVolumeClick = true;
      if (!cancelled && !this._longPress) {
        this._showVolume();
        this._dispatch("mute");
      }
    },
  });
  private readonly _visibilityMotion = new VisibilityMotion();

  public connectedCallback(): void {
    super.connectedCallback();
    if ("ResizeObserver" in globalThis) {
      this._resizeObserver = new ResizeObserver((entries) => {
        const lane = entries.find(({ target }) => target !== this);
        if (this.live && lane && lane.contentRect.width > 0) {
          const { width: size, height } = lane.contentRect;
          const gap =
            Number.parseFloat(getComputedStyle(lane.target).rowGap) || 0;
          this._railCapacity = Math.max(
            1,
            Math.floor((height + gap) / (size + gap)),
          );
        }
        this._scheduleVolumePosition();
      });
      this._resizeObserver.observe(this);
      this._observeLane();
    }
    window.addEventListener("blur", this._endVolumeDrag);
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (!this.visible || changed.has("scope")) {
      this._moreExpanded = false;
      this._dismissVolume();
      this._volumePress.cancel();
      this._endVolumeDrag();
    }
    if (!this._overflowCount) this._moreExpanded = false;
    if (
      !this.volumeControllable ||
      !this.controls.some(
        (control) => control.action === "mute" && !control.disabled,
      )
    ) {
      this._dismissVolume();
      this._volumePress.cancel();
      this._endVolumeDrag();
    }
  }

  protected firstUpdated(): void {
    this._observeLane();
  }

  private _observeLane(): void {
    const lane = this.renderRoot?.querySelector(".control-group");
    if (lane) this._resizeObserver?.observe(lane);
  }

  private get _overflowCount(): number {
    if (!this.live) return 0;
    const hasMute = this.controls.some((control) => control.action === "mute");
    const capacity = Math.max(this._railCapacity, hasMute ? 2 : 1);
    return this.controls.length > capacity
      ? this.controls.length - capacity + 1
      : 0;
  }

  protected render() {
    const overflowCount = this._overflowCount;
    const mute = overflowCount
      ? this.controls.find((control) => control.action === "mute")
      : undefined;
    const candidates = mute
      ? this.controls.filter((control) => control !== mute)
      : this.controls;
    const overflow = candidates.slice(0, overflowCount);
    const inline = candidates.slice(overflowCount);
    const rail = mute ? [mute, ...inline] : inline;
    const volumeVisible = this.visible && this._volumeExpanded;
    return html`<div
        class=${`control-group${this.visible ? " visible" : ""}`}
        data-media-touch-ignore
        role="toolbar"
        aria-label=${this.label}
        aria-hidden=${this.visible ? "false" : "true"}
        ?inert=${!this.visible}
        @pointerdown=${this._handlePointerDown}
        @keydown=${this._stopPropagation}
      >
        ${
          overflow.length
            ? html`<div class="more-control">
                <div
                  class=${`overflow-actions${this._moreExpanded ? " visible" : ""}`}
                  id="overflow-actions"
                  ?inert=${!this._moreExpanded}
                  aria-hidden=${!this._moreExpanded}
                >
                  ${repeat(
                    overflow,
                    ({ action }) => action,
                    (control) => this._renderButton(control),
                  )}
                </div>
                <button
                  class="control-button more-toggle"
                  type="button"
                  aria-label=${this.moreLabel}
                  id="more-control"
                  aria-expanded=${this._moreExpanded}
                  aria-controls="overflow-actions"
                  @pointerup=${releaseTouchFocus}
                  @click=${this._toggleMore}
                >
                  ${renderIcon("dotsVertical")}</button
                >${renderControlTooltip("more-control", this.moreLabel)}
              </div>`
            : nothing
        }
        <div
          class="action-rail"
          ?hidden=${!rail.length}
          @scroll=${this._scheduleVolumePosition}
        >
          ${repeat(
            rail,
            ({ action }) => action,
            (control) => this._renderButton(control),
          )}
        </div>
      </div>
      ${
        this.live && this.volumeControllable
          ? html`<div
              class=${`volume-panel${volumeVisible ? " visible" : ""}`}
              popover="manual"
              data-media-touch-ignore
              ?inert=${!volumeVisible}
              aria-hidden=${!volumeVisible}
              @pointerenter=${this._enterVolumePanel}
              @pointerleave=${this._leaveVolume}
              @focusout=${this._leaveVolumeFocus}
              @pointerdown=${this._handlePointerDown}
              @keydown=${this._handlePointerDown}
              @pointermove=${this._stopPropagation}
              @pointerup=${this._stopPropagation}
              @pointercancel=${this._stopPropagation}
              @click=${this._stopPropagation}
              @dblclick=${this._stopPropagation}
            >
              <input
                class="volume-slider"
                type="range"
                min="0"
                max="1"
                step="0.01"
                .value=${String(this.muted ? 0 : this.volume)}
                style=${`--wzc-media-volume-progress: ${(this.muted ? 0 : this.volume) * 100}%`}
                aria-label=${this.volumeLabel}
                title=${this.volumeLabel}
                ?disabled=${!this.volumeControllable}
                @input=${this._handleVolumeInput}
                @pointerdown=${this._beginVolumeDrag}
                @pointerup=${this._endVolumeDrag}
                @pointercancel=${this._endVolumeDrag}
                @lostpointercapture=${this._endVolumeDrag}
              />
            </div>`
          : nothing
      }`;
  }

  private _renderButton(control: MediaControlDescriptor) {
    const disabled = control.disabled || control.pending;
    const audio =
      !disabled &&
      this.live &&
      control.action === "mute" &&
      this.volumeControllable;
    return html`<button
        class=${`control-button${control.toggle && control.active ? " active" : ""}`}
        type="button"
        data-control=${control.action}
        id=${`media-control-${control.action}`}
        aria-label=${control.label}
        aria-busy=${control.pending ? "true" : "false"}
        aria-pressed=${control.active ? "true" : "false"}
        aria-expanded=${audio ? String(this._volumeExpanded) : nothing}
        ?disabled=${disabled}
        @pointerenter=${audio ? this._hoverVolume : nothing}
        @pointerleave=${audio ? this._leaveVolume : nothing}
        @focusout=${audio ? this._leaveVolumeFocus : nothing}
        @pointerdown=${audio ? this._volumePress.handlePointerDown : nothing}
        @pointerup=${audio ? this._handleAudioPointerEnd : releaseTouchFocus}
        @pointercancel=${audio ? this._handleAudioPointerEnd : releaseTouchFocus}
        @click=${(event: MouseEvent) => {
          if (audio) {
            const suppressed = this._suppressVolumeClick;
            this._suppressVolumeClick = false;
            if (suppressed && event.detail > 0) return;
            this._showVolume();
          }
          event.stopPropagation();
          this._dispatch(control.action, event.currentTarget as HTMLElement);
        }}
      >
        ${renderIcon(control.icon)}</button
      >${renderControlTooltip(`media-control-${control.action}`, control.label)}`;
  }

  protected updated(): void {
    this._visibilityMotion.update(
      this.renderRoot.querySelector<HTMLElement>(".control-group") ?? undefined,
      this.visible,
    );
    this._moreMotion.update(
      this.renderRoot.querySelector<HTMLElement>(".overflow-actions") ??
        undefined,
      this.visible && this._moreExpanded,
    );
    this._syncVolumePanel();
  }

  private _syncVolumePanel(): void {
    const panel = this.renderRoot.querySelector<HTMLElement>(".volume-panel");
    if (!this.visible || !this._volumeExpanded || !panel) {
      this._closeVolumePanel();
      return;
    }
    if (panel !== this._volumePanel) {
      this._volumePanel = panel;
      this._volumeLayer.activate(panel);
      window.addEventListener("resize", this._scheduleVolumePosition);
      window.addEventListener("scroll", this._scheduleVolumePosition, true);
      window.visualViewport?.addEventListener(
        "resize",
        this._scheduleVolumePosition,
      );
      window.visualViewport?.addEventListener(
        "scroll",
        this._scheduleVolumePosition,
      );
    }
    if (
      typeof panel.showPopover === "function" &&
      !panel.matches(":popover-open")
    )
      panel.showPopover();
    this._positionVolumePanel();
    this._volumeMotion.update(panel, true);
  }

  private _closeVolumePanel(): void {
    const panel = this._volumePanel;
    if (!panel) return;
    this._volumeMotion.disconnect();
    if (
      typeof panel.hidePopover === "function" &&
      panel.matches(":popover-open")
    )
      panel.hidePopover();
    this._volumeLayer.deactivate();
    this._volumePanel = undefined;
    window.removeEventListener("resize", this._scheduleVolumePosition);
    window.removeEventListener("scroll", this._scheduleVolumePosition, true);
    window.visualViewport?.removeEventListener(
      "resize",
      this._scheduleVolumePosition,
    );
    window.visualViewport?.removeEventListener(
      "scroll",
      this._scheduleVolumePosition,
    );
  }

  public disconnectedCallback(): void {
    this._visibilityMotion.disconnect();
    this._moreMotion.disconnect();
    this._closeVolumePanel();
    this._resizeObserver?.disconnect();
    this._resizeObserver = undefined;
    this._clearPress();
    this._dismissVolume();
    this._endVolumeDrag();
    window.removeEventListener("blur", this._endVolumeDrag);
    if (this._positionFrame !== undefined)
      cancelAnimationFrame(this._positionFrame);
    this._positionFrame = undefined;
    super.disconnectedCallback();
  }

  private readonly _toggleMore = (): void => {
    this._moreExpanded = !this._moreExpanded;
  };

  private readonly _handleAudioPointerEnd = (event: PointerEvent): void => {
    if (event.type === "pointercancel")
      this._volumePress.handlePointerCancel(event);
    else this._volumePress.handlePointerUp(event);
    releaseTouchFocus(event);
  };

  private readonly _hoverVolume = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._enterVolumePanel(event);
    this._showVolume();
  };

  private readonly _enterVolumePanel = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._volumeHovered = true;
    this._clearVolumeHoverTimer();
  };

  private readonly _leaveVolume = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._volumeHovered = false;
    this._scheduleVolumeDismiss();
  };

  private readonly _leaveVolumeFocus = (): void => {
    this._scheduleVolumeDismiss();
  };

  private _scheduleVolumeDismiss(): void {
    this._clearVolumeHoverTimer();
    if (!this._volumeExpanded || this._volumeHovered || this._releaseVolumeHold)
      return;
    this._volumeHoverTimer = setTimeout(() => {
      this._volumeHoverTimer = undefined;
      if (!this.renderRoot.querySelector(".volume-slider:focus-visible"))
        this._dismissVolume();
    }, 1000);
  }

  private _clearVolumeHoverTimer(): void {
    clearTimeout(this._volumeHoverTimer);
    this._volumeHoverTimer = undefined;
  }

  private _dismissVolume(): void {
    this._clearVolumeHoverTimer();
    this._volumeHovered = false;
    this._volumeExpanded = false;
  }

  private _showVolume(): void {
    if (!this.volumeControllable) return;
    this._volumeExpanded = true;
    this._reveal();
  }

  private _clearPress(): void {
    clearTimeout(this._pressTimer);
    this._pressTimer = undefined;
  }

  private readonly _beginVolumeDrag = (event: PointerEvent): void => {
    this._clearVolumeHoverTimer();
    this._releaseVolumeHold ??= this.holdOverlay?.();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  private readonly _endVolumeDrag = (event?: Event): void => {
    this._releaseVolumeHold?.();
    this._releaseVolumeHold = undefined;
    if (!(event instanceof PointerEvent) || event.pointerType !== "touch")
      this._scheduleVolumeDismiss();
  };

  private readonly _handleVolumeInput = (event: Event): void => {
    this.dispatchEvent(
      new CustomEvent<number>(MEDIA_VOLUME_CHANGE_EVENT, {
        bubbles: true,
        composed: true,
        detail: Number((event.currentTarget as HTMLInputElement).value),
      }),
    );
  };

  private readonly _scheduleVolumePosition = (): void => {
    if (
      !this.live ||
      !this._volumeExpanded ||
      this._positionFrame !== undefined
    )
      return;
    this._positionFrame = requestAnimationFrame(() => {
      this._positionFrame = undefined;
      this._positionVolumePanel();
    });
  };

  private _positionVolumePanel(): void {
    const panel = this._volumePanel;
    const button = this.renderRoot.querySelector<HTMLElement>(
      '[data-control="mute"]',
    );
    if (!panel || !button) return;
    const bounds = this.getBoundingClientRect();
    const mute = button.getBoundingClientRect();
    const styles = getComputedStyle(panel);
    const gap =
      Number.parseFloat(
        getComputedStyle(this).getPropertyValue("--wzc-control-gap"),
      ) || 8;
    const height = Math.min(
      Number.parseFloat(styles.getPropertyValue("--wzc-volume-panel-height")),
      Math.max(0, bounds.height - 2 * gap),
    );
    const width = panel.offsetWidth;
    const top = Math.max(
      gap,
      Math.min(
        bounds.height - height - gap,
        mute.top - bounds.top + (mute.height - height) / 2,
      ),
    );
    const inward = mute.left + mute.width / 2 < bounds.left + bounds.width / 2;
    const left = inward
      ? Math.min(bounds.width - width - gap, mute.right - bounds.left + gap)
      : Math.max(gap, mute.left - bounds.left - width - gap);
    const topLayer = typeof panel.showPopover === "function";
    panel.style.position = topLayer ? "fixed" : "absolute";
    panel.style.height = `${height}px`;
    panel.style.top = `${top + (topLayer ? bounds.top : 0)}px`;
    panel.style.left = `${left + (topLayer ? bounds.left : 0)}px`;
  }

  private readonly _stopPropagation = (event: Event): void =>
    event.stopPropagation();

  private readonly _handlePointerDown = (event: Event): void => {
    event.stopPropagation();
    this._reveal();
  };

  private _reveal(): void {
    this.dispatchEvent(
      new CustomEvent(MEDIA_OVERLAY_INTERACTION_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _dispatch(action: string, opener?: HTMLElement): void {
    this.dispatchEvent(
      new CustomEvent<MediaControlEventDetail>(MEDIA_CONTROL_EVENT, {
        bubbles: true,
        composed: true,
        detail: { action, ...(opener ? { opener } : {}) },
      }),
    );
  }

  static styles = [
    controlTooltipStyles,
    mediaOverlayControlButtonStyles,
    mediaControlsOverlayStyles,
  ];
}

if (!customElements.get(MEDIA_CONTROLS_TAG)) {
  customElements.define(MEDIA_CONTROLS_TAG, MediaControlsOverlay);
}

declare global {
  interface HTMLElementTagNameMap {
    [MEDIA_CONTROLS_TAG]: MediaControlsOverlay;
  }
}
