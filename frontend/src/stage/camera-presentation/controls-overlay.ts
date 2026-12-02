import { html, LitElement } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_CONTROLS_TAG,
  MEDIA_CONTROL_EVENT,
  MEDIA_CONTROLS_TAG,
  MEDIA_OVERLAY_INTERACTION_EVENT,
  RECORDED_TRANSPORT_POPOVER_DISMISS_MS,
  RECORDED_VOLUME_LONG_PRESS_MS,
} from "../../core/constants";
import { RESPONSIVE_WIDTHS } from "../../core/responsive-widths";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import type { IconName } from "../../ui/icons";
import type {
  MediaControlDescriptor,
  MediaControlEventDetail,
} from "../../ui/media-overlay/controls";
import "../../ui/media-overlay/controls";
import { releaseTouchFocus } from "../../ui/controls/control-interaction";
import { renderIcon } from "../../ui/icons";
import { PressInteractionController } from "../../ui/press";
import { cameraControlsStyles } from "./controls-overlay.styles";

const mediaControlsTag = unsafeStatic(MEDIA_CONTROLS_TAG);
const mediaControlEvent = unsafeStatic(MEDIA_CONTROL_EVENT);

export type CameraControlAction =
  | "airplay"
  | "cast"
  | "fullscreen"
  | "mute"
  | "picture_in_picture"
  | "snapshot"
  | "suspend"
  | "volume";

export interface CameraControlEventDetail {
  readonly action: CameraControlAction;
  readonly value?: number;
}

interface ControlDefinition {
  readonly action: CameraControlAction;
}

const CONTROLS: readonly ControlDefinition[] = [
  { action: "suspend" },
  { action: "picture_in_picture" },
  { action: "snapshot" },
  { action: "fullscreen" },
  { action: "mute" },
];

function iconName(
  action: CameraControlAction,
  muted: boolean,
  fullscreenActive: boolean,
): IconName {
  if (action === "suspend") return "power";
  if (action === "picture_in_picture") return "pipPopOut";
  if (action === "snapshot") return "takeSnapshot";
  if (action === "fullscreen") {
    return fullscreenActive ? "fullscreenExit" : "fullscreen";
  }
  return muted ? "volumeOff" : "volumeOn";
}

export class CameraControls extends LitElement {
  public static properties = {
    fullscreenActive: { attribute: false, type: Boolean },
    fullscreenSupported: { attribute: false, type: Boolean },
    airPlaySupported: { attribute: false, type: Boolean },
    castSupported: { attribute: false, type: Boolean },
    compact: { attribute: false, type: Boolean },
    muted: { attribute: false, type: Boolean },
    localize: { attribute: false },
    pictureInPictureActive: { attribute: false, type: Boolean },
    pictureInPictureSupported: { attribute: false, type: Boolean },
    snapshotPending: { attribute: false, type: Boolean },
    suspendPending: { attribute: false, type: Boolean },
    suspendSupported: { attribute: false, type: Boolean },
    suspended: { attribute: false, type: Boolean },
    volume: { attribute: false, type: Number },
    volumeControllable: { attribute: false, type: Boolean },
    visible: { reflect: true, type: Boolean },
    _moreExpanded: { state: true },
    _volumeExpanded: { state: true },
  };

  public airPlaySupported = false;
  public castSupported = false;
  public compact = false;
  public fullscreenActive = false;
  public fullscreenSupported = false;
  public muted = true;
  public localize: LocalizeFunction = englishLocalize;
  public pictureInPictureActive = false;
  public pictureInPictureSupported = false;
  public snapshotPending = false;
  public suspendPending = false;
  public suspendSupported = false;
  public suspended = false;
  public volume = 1;
  public volumeControllable = true;
  public visible = false;
  private _longPressOpened = false;
  private _moreExpanded = false;
  private _popoverHoverActive = false;
  private _popoverInteractionActive = false;
  private _popoverDismissTimer?: ReturnType<typeof setTimeout>;
  private _pressPointerType?: string;
  private _suppressVolumeClick = false;
  private _volumeExpanded = false;
  private _volumePressTimer?: ReturnType<typeof setTimeout>;
  private _resizeObserver?: ResizeObserver;
  private readonly _volumePress = new PressInteractionController(this, {
    actionFor: () => "volume",
    start: () => this._beginVolumePress(),
    end: (_action, cancelled) => this._finishVolumePress(cancelled),
  });

  protected render() {
    const controls = CONTROLS.filter(
      (control) =>
        (control.action !== "suspend" || this.suspendSupported) &&
        (!this.suspended || control.action === "suspend"),
    ).map((control) => this._controlDescriptor(control));
    return this.compact
      ? this._renderCompactControls()
      : html`<div class="desktop-controls">
          ${staticHtml`<${mediaControlsTag}
            .controls=${controls}
            .label=${this.localize("camera.controls")}
            .visible=${this.visible}
            .viewportEdge=${this.fullscreenActive}
            @${mediaControlEvent}=${this._handleControl}
          ></${mediaControlsTag}>`}
        </div>`;
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._measureCompactLayout();
    if ("ResizeObserver" in globalThis) {
      this._resizeObserver = new ResizeObserver(() =>
        this._measureCompactLayout(),
      );
      this._resizeObserver.observe(this);
    }
  }

  public disconnectedCallback(): void {
    this._resizeObserver?.disconnect();
    this._resizeObserver = undefined;
    this._cancelVolumePress();
    this._clearPopoverDismissTimer();
    document.removeEventListener(
      "pointerdown",
      this._handleOutsidePointerDown,
      true,
    );
    super.disconnectedCallback();
  }

  private readonly _measureCompactLayout = (): void => {
    const inlineSize = this.getBoundingClientRect().width;
    if (inlineSize <= 0) return;
    const compact = inlineSize <= RESPONSIVE_WIDTHS.narrow;
    if (compact === this.compact) return;
    if (!compact) {
      this._volumeExpanded = false;
      this._moreExpanded = false;
      this._clearPopoverDismissTimer();
      document.removeEventListener(
        "pointerdown",
        this._handleOutsidePointerDown,
        true,
      );
    }
    this.compact = compact;
  };

  private _renderCompactControls() {
    const displayedVolume = this.muted
      ? 0
      : Math.max(0, Math.min(1, this.volume));
    return html`<div
      class=${`compact-controls${this.visible ? " visible" : ""}`}
      role="toolbar"
      aria-label=${this.localize("camera.controls")}
      aria-hidden=${this.visible ? "false" : "true"}
      ?inert=${!this.visible}
      @keydown=${this._handleKeyDown}
      @pointerdown=${this._handleCompactPointerDown}
      @pointerup=${this._handleCompactPointerEnd}
      @pointercancel=${this._handleCompactPointerEnd}
    >
      <div class="compact-leading">
        ${
          this.suspendSupported
            ? this._renderCompactButton(
                "suspend",
                "power",
                this.suspendPending
                  ? this.suspended
                    ? this.localize("camera.resuming")
                    : this.localize("camera.suspending")
                  : this.suspended
                    ? this.localize("camera.resume")
                    : this.localize("camera.suspend"),
                this.suspendPending,
                this.suspended,
              )
            : null
        }
        ${
          !this.suspended
            ? this._renderCompactButton(
                "snapshot",
                "takeSnapshot",
                this.snapshotPending
                  ? this.localize("camera.saving_snapshot")
                  : this.localize("camera.take_snapshot"),
                this.snapshotPending,
              )
            : null
        }
      </div>
      ${
        !this.suspended
          ? html`<div class="compact-trailing">
              <div
                class=${`audio-control${this._volumeExpanded ? " volume-expanded" : ""}`}
              >
                <button
                  class="control-button compact-button volume-toggle"
                  type="button"
                  data-control="mute"
                  title=${this.localize(
                    this.muted ? "camera.unmute" : "camera.mute",
                  )}
                  aria-label=${this.localize(
                    this.muted ? "camera.unmute" : "camera.mute",
                  )}
                  aria-expanded=${ifDefined(
                    this.volumeControllable
                      ? this._volumeExpanded
                        ? "true"
                        : "false"
                      : undefined,
                  )}
                  @pointerdown=${this._handleVolumePointerDown}
                  @pointerup=${this._handleVolumePointerUp}
                  @pointercancel=${this._handleVolumePointerCancel}
                  @click=${this._handleVolumeClick}
                >
                  ${renderIcon(
                    this.muted || this.volume === 0 ? "volumeOff" : "volumeOn",
                  )}
                </button>
                ${
                  this.volumeControllable
                    ? html`<div
                        class="volume-popover"
                        @pointerenter=${this._beginPopoverHover}
                        @pointerleave=${this._endPopoverHover}
                      >
                        <input
                          class="volume"
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          .value=${String(displayedVolume)}
                          style=${`--wzc-live-range-progress:${displayedVolume * 100}%`}
                          aria-label=${this.localize("media_player.volume")}
                          @pointerdown=${this._beginPopoverInteraction}
                          @pointerup=${this._endPopoverInteraction}
                          @pointercancel=${this._endPopoverInteraction}
                          @input=${this._changeVolume}
                        />
                      </div>`
                    : null
                }
              </div>
              <div
                class=${`more-control${this._moreExpanded ? " more-expanded" : ""}`}
              >
                <button
                  class="control-button compact-button more-toggle"
                  type="button"
                  data-control="more"
                  title=${this.localize("media_player.more_actions")}
                  aria-label=${this.localize("media_player.more_actions")}
                  aria-haspopup="menu"
                  aria-expanded=${this._moreExpanded ? "true" : "false"}
                  @pointerup=${releaseTouchFocus}
                  @click=${this._toggleMoreMenu}
                >
                  ${renderIcon("dotsVertical")}
                </button>
                <div
                  class="more-popover"
                  role="menu"
                  @pointerenter=${this._beginPopoverHover}
                  @pointerleave=${this._endPopoverHover}
                >
                  ${this._renderMenuButton(
                    "cast",
                    "cast",
                    this.localize("media_player.cast"),
                    !this.castSupported,
                  )}
                  ${this._renderMenuButton(
                    "airplay",
                    "castVariant",
                    this.localize("media_player.airplay"),
                    !this.airPlaySupported,
                  )}
                  ${this._renderMenuButton(
                    "picture_in_picture",
                    "pipPopOut",
                    this.pictureInPictureActive
                      ? this.localize("camera.exit_pip")
                      : this.localize("camera.enter_pip"),
                    !this.pictureInPictureSupported,
                  )}
                  ${this._renderMenuButton(
                    "fullscreen",
                    this.fullscreenActive ? "fullscreenExit" : "fullscreen",
                    this.fullscreenActive
                      ? this.localize("camera.exit_fullscreen")
                      : this.localize("camera.enter_fullscreen"),
                    !this.fullscreenSupported,
                  )}
                </div>
              </div>
            </div>`
          : null
      }
    </div>`;
  }

  private _renderCompactButton(
    action: CameraControlAction,
    icon: IconName,
    label: string,
    disabled = false,
    active = false,
  ) {
    return html`<button
      class="control-button compact-button"
      type="button"
      data-control=${action}
      title=${label}
      aria-label=${label}
      aria-pressed=${active ? "true" : "false"}
      ?disabled=${disabled}
      @pointerup=${releaseTouchFocus}
      @click=${() => this._dispatch(action)}
    >
      ${renderIcon(icon)}
    </button>`;
  }

  private _renderMenuButton(
    action: CameraControlAction,
    icon: IconName,
    label: string,
    disabled: boolean,
  ) {
    return html`<button
      class="control-button compact-button"
      type="button"
      role="menuitem"
      data-control=${action}
      title=${label}
      aria-label=${label}
      ?disabled=${disabled}
      @click=${() => this._selectMoreAction(action)}
    >
      ${renderIcon(icon)}
    </button>`;
  }

  private readonly _changeVolume = (event: Event): void => {
    this._restartPopoverDismissTimer();
    this._dispatch(
      "volume",
      Number((event.currentTarget as HTMLInputElement).value),
    );
  };

  private readonly _handleVolumePointerDown = (event: PointerEvent): void => {
    this._pressPointerType = event.pointerType;
    this._volumePress.handlePointerDown(event);
  };

  private readonly _handleVolumePointerUp = (event: PointerEvent): void => {
    this._volumePress.handlePointerUp(event);
    releaseTouchFocus(event);
  };

  private readonly _handleVolumePointerCancel = (event: PointerEvent): void => {
    this._volumePress.handlePointerCancel(event);
    releaseTouchFocus(event);
  };

  private _beginVolumePress(): void {
    const pointerType = this._pressPointerType;
    this._cancelVolumePress();
    this._longPressOpened = false;
    if (pointerType !== "touch" || !this.volumeControllable) return;
    this._volumePressTimer = setTimeout(() => {
      this._volumePressTimer = undefined;
      this._longPressOpened = true;
      this._openVolumePopover();
    }, RECORDED_VOLUME_LONG_PRESS_MS);
  }

  private _finishVolumePress(cancelled: boolean): void {
    const longPressOpened = this._longPressOpened;
    this._cancelVolumePress();
    if (!cancelled && longPressOpened) this._suppressVolumeClick = true;
  }

  private readonly _handleVolumeClick = (event: MouseEvent): void => {
    event.stopPropagation();
    if (this._suppressVolumeClick) {
      this._suppressVolumeClick = false;
      return;
    }
    if (this.volumeControllable) this._openVolumePopover();
    this._dispatch("mute");
  };

  private _cancelVolumePress(): void {
    if (this._volumePressTimer !== undefined) {
      clearTimeout(this._volumePressTimer);
    }
    this._volumePressTimer = undefined;
    this._pressPointerType = undefined;
    this._longPressOpened = false;
  }

  private _openVolumePopover(): void {
    this._closeMoreMenu();
    this._volumeExpanded = true;
    this._listenForOutsidePointer();
    this._restartPopoverDismissTimer();
    this.requestUpdate();
  }

  private _closeVolumePopover(requestUpdate = true): void {
    if (!this._volumeExpanded) return;
    this._volumeExpanded = false;
    this._stopListeningForOutsidePointerIfClosed();
    if (!this._moreExpanded) this._clearPopoverDismissTimer();
    if (requestUpdate) this.requestUpdate();
  }

  private readonly _toggleMoreMenu = (event: MouseEvent): void => {
    event.stopPropagation();
    if (this._moreExpanded) this._closeMoreMenu();
    else this._openMoreMenu();
  };

  private _openMoreMenu(): void {
    this._closeVolumePopover();
    this._moreExpanded = true;
    this._listenForOutsidePointer();
    this._restartPopoverDismissTimer();
    this.requestUpdate();
  }

  private _closeMoreMenu(requestUpdate = true): void {
    if (!this._moreExpanded) return;
    this._moreExpanded = false;
    this._stopListeningForOutsidePointerIfClosed();
    if (!this._volumeExpanded) this._clearPopoverDismissTimer();
    if (requestUpdate) this.requestUpdate();
  }

  private _selectMoreAction(action: CameraControlAction): void {
    this._closeMoreMenu();
    this._dispatch(action);
  }

  private _listenForOutsidePointer(): void {
    document.addEventListener(
      "pointerdown",
      this._handleOutsidePointerDown,
      true,
    );
  }

  private _stopListeningForOutsidePointerIfClosed(): void {
    if (this._volumeExpanded || this._moreExpanded) return;
    document.removeEventListener(
      "pointerdown",
      this._handleOutsidePointerDown,
      true,
    );
  }

  private readonly _handleOutsidePointerDown = (event: PointerEvent): void => {
    const compactControls = this.renderRoot.querySelector(".compact-controls");
    if (compactControls && event.composedPath().includes(compactControls)) {
      return;
    }
    this._closeVolumePopover();
    this._closeMoreMenu();
  };

  private readonly _handleKeyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.key !== "Escape") return;
    this._closeVolumePopover();
    this._closeMoreMenu();
    this.renderRoot.querySelector<HTMLElement>(".more-toggle")?.focus();
  };

  private readonly _handleCompactPointerDown = (event: PointerEvent): void => {
    event.stopPropagation();
    this._restartPopoverDismissTimer();
    this.dispatchEvent(
      new CustomEvent(MEDIA_OVERLAY_INTERACTION_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  };

  private readonly _handleCompactPointerEnd = (event: PointerEvent): void => {
    event.stopPropagation();
    releaseTouchFocus(event);
  };

  private readonly _beginPopoverInteraction = (): void => {
    this._popoverInteractionActive = true;
    this._clearPopoverDismissTimer();
  };

  private readonly _endPopoverInteraction = (): void => {
    this._popoverInteractionActive = false;
    this._restartPopoverDismissTimer();
  };

  private readonly _beginPopoverHover = (): void => {
    this._popoverHoverActive = true;
    this._clearPopoverDismissTimer();
  };

  private readonly _endPopoverHover = (): void => {
    this._popoverHoverActive = false;
    this._restartPopoverDismissTimer();
  };

  private readonly _restartPopoverDismissTimer = (): void => {
    this._clearPopoverDismissTimer();
    if (
      this._popoverInteractionActive ||
      this._popoverHoverActive ||
      (!this._volumeExpanded && !this._moreExpanded)
    ) {
      return;
    }
    this._popoverDismissTimer = setTimeout(() => {
      this._popoverDismissTimer = undefined;
      this._closeVolumePopover();
      this._closeMoreMenu();
    }, RECORDED_TRANSPORT_POPOVER_DISMISS_MS);
  };

  private _clearPopoverDismissTimer(): void {
    if (this._popoverDismissTimer !== undefined) {
      clearTimeout(this._popoverDismissTimer);
    }
    this._popoverDismissTimer = undefined;
  }

  private _controlDescriptor(
    control: ControlDefinition,
  ): MediaControlDescriptor<CameraControlAction> {
    const active =
      control.action === "mute"
        ? this.muted
        : control.action === "suspend"
          ? this.suspended
          : control.action === "fullscreen"
            ? this.fullscreenActive
            : control.action === "picture_in_picture"
              ? this.pictureInPictureActive
              : false;
    const supported =
      control.action === "fullscreen"
        ? this.fullscreenSupported
        : control.action === "picture_in_picture"
          ? this.pictureInPictureSupported
          : control.action === "suspend"
            ? this.suspendSupported
            : true;
    const pending =
      control.action === "snapshot"
        ? this.snapshotPending
        : control.action === "suspend"
          ? this.suspendPending
          : false;
    const label =
      control.action === "mute"
        ? this.muted
          ? this.localize("camera.unmute")
          : this.localize("camera.mute")
        : control.action === "fullscreen"
          ? this.fullscreenActive
            ? this.localize("camera.exit_fullscreen")
            : this.localize("camera.enter_fullscreen")
          : control.action === "picture_in_picture"
            ? this.pictureInPictureActive
              ? this.localize("camera.exit_pip")
              : this.localize("camera.enter_pip")
            : control.action === "snapshot"
              ? this.snapshotPending
                ? this.localize("camera.saving_snapshot")
                : this.localize("camera.take_snapshot")
              : this.suspendPending
                ? this.suspended
                  ? this.localize("camera.resuming")
                  : this.localize("camera.suspending")
                : this.suspended
                  ? this.localize("camera.resume")
                  : this.localize("camera.suspend");

    return {
      action: control.action,
      active,
      disabled: !supported,
      icon: iconName(control.action, this.muted, this.fullscreenActive),
      label,
      pending,
    };
  }

  private readonly _handleControl = (
    event: CustomEvent<MediaControlEventDetail<CameraControlAction>>,
  ): void => {
    event.stopPropagation();
    this._dispatch(event.detail.action);
  };

  private _dispatch(action: CameraControlAction, value?: number): void {
    this.dispatchEvent(
      new CustomEvent<CameraControlEventDetail>("camera-control", {
        bubbles: true,
        composed: true,
        detail: { action, value },
      }),
    );
  }

  static styles = cameraControlsStyles;
}

if (!customElements.get(CAMERA_CONTROLS_TAG)) {
  customElements.define(CAMERA_CONTROLS_TAG, CameraControls);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_CONTROLS_TAG]: CameraControls;
  }
}
