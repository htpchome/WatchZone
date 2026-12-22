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
import { DeviceProfileController } from "../../core/device-profile";
import { RESPONSIVE_WIDTHS } from "../../core/responsive-widths";
import type { IconName } from "../../ui/icons";
import type {
  MediaControlDescriptor,
  MediaControlEventDetail,
} from "../../ui/media-overlay/controls";
import "../../ui/media-overlay/controls";
import type { CameraSessionContext } from "../camera-session-context";
import { cameraControlsStyles } from "./controls-overlay.styles";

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

const NO_OVERFLOW: readonly string[] = [];
const TABLET_OVERFLOW = ["suspend", "recording"];
const COMPACT_OVERFLOW = [...TABLET_OVERFLOW, "snapshot"];
const SMALL_OVERFLOW = [...COMPACT_OVERFLOW, "picture_in_picture"];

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
  private readonly _profile = new DeviceProfileController(this);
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
        ? CONTROLS.map((control) => {
            const descriptor = this._controlDescriptor(control);
            if (
              this.combined &&
              (control.action === "suspend" || control.action === "recording")
            )
              return { ...descriptor, label: "", reserved: true };
            return {
              ...descriptor,
              reserved:
                (control.action === "suspend" && !this.suspendSupported) ||
                (control.action === "recording" && !this.recordingSupported) ||
                (this.suspended &&
                  control.action !== "suspend" &&
                  !(control.action === "recording" && this.recordingActive)),
            };
          })
        : [];
    if (this.mediaAvailable || this.suspended) {
      const actions = this.suspended
        ? []
        : (this.cameraSession?.overlayActions(this.entityId) ?? []);
      controls.push(
        ...(actions.length
          ? actions.map((action) => ({ ...action, toggle: true }))
          : [
              {
                action: PTZ_TAG,
                icon: "ptz" as const,
                label: "",
                reserved: true,
              },
            ]),
      );
    }
    const width = this._profile.profile.inlineSize;
    return staticHtml`<${mediaControlsTag}
      .controls=${controls}
      .live=${true}
      .scope=${this.entityId}
      .overflowActions=${width >= RESPONSIVE_WIDTHS.wide ? NO_OVERFLOW : width >= RESPONSIVE_WIDTHS.medium ? TABLET_OVERFLOW : width > RESPONSIVE_WIDTHS.compact ? COMPACT_OVERFLOW : SMALL_OVERFLOW}
      .volume=${this.volume}
      .muted=${this.muted}
      .volumeControllable=${this.volumeControllable}
      .volumeLabel=${this.localize("camera.volume")}
      .moreLabel=${this.localize("camera.more_actions")}
      .holdOverlay=${this.holdOverlay}
      .label=${this.localize("camera.controls")}
      .visible=${this.visible}
      .viewportEdge=${this.fullscreenActive}
      @${mediaControlEvent}=${this._handleControl}
    ></${mediaControlsTag}>`;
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
