import { LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_CONTROLS_TAG,
  MEDIA_CONTROL_EVENT,
  MEDIA_CONTROLS_TAG,
  PTZ_TAG,
} from "../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { releaseTouchFocus } from "../../ui/controls/control-interaction";
import type { IconName } from "../../ui/icons";
import type {
  MediaControlDescriptor,
  MediaControlEventDetail,
} from "../../ui/media-overlay/controls";
import "../../ui/media-overlay/controls";
import type { CameraSessionContext } from "../camera-session-context";
import { cameraControlsStyles } from "./controls-overlay.styles";

export const CAMERA_COMPANION_FULLSCREEN_TOGGLE_EVENT = `${CAMERA_CONTROLS_TAG}-expand`;

const mediaControlsTag = unsafeStatic(MEDIA_CONTROLS_TAG);
const mediaControlEvent = unsafeStatic(MEDIA_CONTROL_EVENT);

export type CameraControlAction =
  | "fullscreen"
  | "mute"
  | "picture_in_picture"
  | "snapshot"
  | "suspend"
  | "recording";

export interface CameraControlEventDetail {
  readonly action: CameraControlAction;
}

interface ControlDefinition {
  readonly action: CameraControlAction;
}

const CONTROLS: readonly ControlDefinition[] = [
  { action: "suspend" },
  { action: "recording" },
  { action: "snapshot" },
  { action: "picture_in_picture" },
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
  if (action === "recording") return "recordCircleOutline";
  if (action === "snapshot") return "takeSnapshot";
  if (action === "fullscreen") {
    return fullscreenActive ? "fullscreenExit" : "fullscreen";
  }
  return muted ? "volumeOff" : "volumeOn";
}

export class CameraControls extends LitElement {
  public static properties = {
    cameraSession: { attribute: false },
    volume: { attribute: false },
    volumeControllable: { attribute: false },
    holdOverlay: { attribute: false },
    entityId: { attribute: false },
    combined: { attribute: false },
    companionFullscreenActive: { attribute: false, type: Boolean },
    companionFullscreenSupported: { attribute: false, type: Boolean },
    fullscreenActive: { attribute: false, type: Boolean },
    fullscreenSupported: { attribute: false, type: Boolean },
    muted: { attribute: false, type: Boolean },
    mediaAvailable: { attribute: false, type: Boolean },
    localize: { attribute: false },
    pictureInPictureActive: { attribute: false, type: Boolean },
    pictureInPictureSupported: { attribute: false, type: Boolean },
    recordingSupported: { attribute: false, type: Boolean },
    recordingActive: { attribute: false, type: Boolean },
    recordingPending: { attribute: false, type: Boolean },
    recordingAvailable: { attribute: false, type: Boolean },
    snapshotPending: { attribute: false, type: Boolean },
    suspendPending: { attribute: false, type: Boolean },
    suspendSupported: { attribute: false, type: Boolean },
    suspended: { attribute: false, type: Boolean },
    visible: { reflect: true, type: Boolean },
  };

  public cameraSession?: CameraSessionContext;
  public volume = 1;
  public volumeControllable = false;
  public holdOverlay?: () => () => void;
  public entityId?: string;
  public combined = false;
  private _actionContext?: CameraSessionContext;
  private _unsubscribeActions?: () => void;

  protected willUpdate(): void {
    if (this._actionContext === this.cameraSession) return;
    this._unsubscribeActions?.();
    this._actionContext = this.cameraSession;
    this._unsubscribeActions = this.cameraSession?.subscribeOverlayActions(() =>
      this.requestUpdate(),
    );
  }

  public disconnectedCallback(): void {
    this._unsubscribeActions?.();
    this._unsubscribeActions = undefined;
    this._actionContext = undefined;
    super.disconnectedCallback();
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  public companionFullscreenActive = false;
  public companionFullscreenSupported = false;
  public fullscreenActive = false;
  public fullscreenSupported = false;
  public muted = true;
  public mediaAvailable = true;
  public localize: LocalizeFunction = englishLocalize;
  public pictureInPictureActive = false;
  public pictureInPictureSupported = false;
  public recordingSupported = false;
  public recordingActive = false;
  public recordingPending = false;
  public recordingAvailable = false;
  public snapshotPending = false;
  public suspendPending = false;
  public suspendSupported = false;
  public suspended = false;
  public visible = false;

  protected render() {
    const controls: MediaControlDescriptor[] =
      this.mediaAvailable || this.suspended
        ? CONTROLS.filter(
            ({ action }) =>
              !this.combined ||
              (action !== "suspend" && action !== "recording"),
          ).map((control) => {
            const descriptor = this._controlDescriptor(control);
            return {
              ...descriptor,
              disabled:
                descriptor.disabled ||
                (control.action === "suspend" && !this.suspendSupported) ||
                (control.action === "recording" && !this.recordingSupported) ||
                (this.suspended &&
                  control.action !== "suspend" &&
                  !(control.action === "recording" && this.recordingActive)),
            };
          })
        : [];
    if (this.mediaAvailable || this.suspended) {
      controls.push(
        ...(this.cameraSession?.overlayActions(this.entityId) ?? []).map(
          (action) => ({
            ...action,
            disabled: this.suspended,
            toggle: true,
          }),
        ),
      );
    }
    return staticHtml`<${mediaControlsTag}
      .controls=${controls}
      .live=${true}
      .scope=${this.entityId}
      .volume=${this.volume}
      .muted=${this.muted}
      .volumeControllable=${this.volumeControllable}
      .volumeLabel=${this.localize("camera.volume")}
      .moreLabel=${this.localize("camera.more_actions")}
      .holdOverlay=${this.holdOverlay}
      .label=${this.localize("camera.controls")}
      .visible=${this.visible}
      .viewportEdge=${this.fullscreenActive || this.companionFullscreenActive}
      @${mediaControlEvent}=${this._handleControl}
    ></${mediaControlsTag}>
    ${this._renderCompanionFullscreen()}`;
  }

  private _renderCompanionFullscreen() {
    if (!this.companionFullscreenSupported) return;
    const expanded = this.companionFullscreenActive;
    if (!expanded && (!this.mediaAvailable || this.suspended)) return;
    const label = this.localize(
      expanded
        ? "media_player.exit_fullscreen"
        : "media_player.enter_fullscreen",
    );
    return staticHtml`
      <button
        type="button"
        class="video-expand swiper-no-swiping"
        ?hidden=${!expanded && !this.visible}
        data-expanded=${expanded}
        aria-label=${label}
        title=${label}
        @pointerup=${releaseTouchFocus}
        @click=${this._toggleCompanionFullscreen}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <g class="video-expand-bars">
            <rect x="1.6196" y="1.6539" width="21.1" height="3.9141" rx="1.0583" />
            <rect x="1.5583" y="18.528" width="21.1" height="3.9141" rx="1.0583" />
          </g>
          <path d=${
            expanded
              ? "m10 15.529h1.5v2h1v-2h1.5l-2-2-2 2m4-7h-1.5v-2h-1v2h-1.5l2 2 2-2m-6 3v1h8v-1z"
              : "m11.779 6.75-3 3h2.25v4.5h-2.25l3 3 3-3h-2.25v-4.5h2.25z"
          }
          />
        </svg>
      </button>
    `;
  }

  private readonly _toggleCompanionFullscreen = (event: MouseEvent): void => {
    event.stopPropagation();
    this.dispatchEvent(
      new CustomEvent<boolean>(CAMERA_COMPANION_FULLSCREEN_TOGGLE_EVENT, {
        detail: event instanceof PointerEvent && event.pointerType === "touch",
      }),
    );
  };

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
            ? this.localize("media_player.exit_fullscreen")
            : this.localize("media_player.enter_fullscreen")
          : control.action === "picture_in_picture"
            ? this.pictureInPictureActive
              ? this.localize("media_player.exit_pip")
              : this.localize("media_player.enter_pip")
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

    if (control.action === "recording")
      return {
        action: control.action,
        active: this.recordingActive,
        toggle: true,
        disabled: !this.recordingAvailable,
        icon: "recordCircleOutline",
        pending: this.recordingPending,
        label: this.localize(
          this.recordingActive
            ? "camera.stop_recording"
            : "camera.start_recording",
        ),
      };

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
    event: CustomEvent<
      MediaControlEventDetail<CameraControlAction | typeof PTZ_TAG>
    >,
  ): void => {
    event.stopPropagation();
    const action = this.cameraSession
      ?.overlayActions(this.entityId)
      .find((control) => control.action === event.detail.action);
    if (action) action.activate(event.detail.opener);
    else if (event.detail.action !== PTZ_TAG)
      this._dispatch(event.detail.action);
  };

  private _dispatch(action: CameraControlAction): void {
    this.dispatchEvent(
      new CustomEvent<CameraControlEventDetail>("camera-control", {
        bubbles: true,
        composed: true,
        detail: { action },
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
