import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_LIVE_CONTROL_EVENT,
  CAMERA_LIVE_CONTROLS_TAG,
  VIDEO_CONTROL_BAR_TAG,
} from "../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { releaseTouchFocus } from "../../ui/controls/control-interaction";
import { renderIcon, type IconName } from "../../ui/icons";
import "../../ui/video-controls/bar";
import { cameraLiveControlsStyles } from "./live-controls.styles";

export type CameraLiveControlAction =
  | "suspend"
  | "snapshot"
  | "primary_light"
  | "two_way_talk"
  | "ptz"
  | "secondary_light"
  | "volume"
  | "more";

export interface CameraLiveControlEventDetail {
  readonly action: CameraLiveControlAction;
}

interface LiveControlDefinition {
  readonly icon: IconName;
  readonly label: Parameters<LocalizeFunction>[0];
}

export interface CameraLiveControlLayout {
  readonly center: CameraLiveControlAction;
  readonly leading: readonly CameraLiveControlAction[];
  readonly trailing: readonly CameraLiveControlAction[];
}

export const DEFAULT_CAMERA_LIVE_CONTROL_LAYOUT: CameraLiveControlLayout = {
  leading: ["suspend", "snapshot", "primary_light"],
  center: "two_way_talk",
  trailing: ["ptz", "secondary_light", "volume", "more"],
};

const CONTROL_DEFINITIONS: Readonly<
  Record<CameraLiveControlAction, LiveControlDefinition>
> = {
  suspend: {
    icon: "power",
    label: "camera.suspend",
  },
  snapshot: {
    icon: "takeSnapshot",
    label: "camera.take_snapshot",
  },
  primary_light: {
    icon: "lightbulb",
    label: "camera.primary_light",
  },
  two_way_talk: {
    icon: "microphoneOff",
    label: "camera.two_way_talk",
  },
  ptz: {
    icon: "ptz",
    label: "camera.ptz",
  },
  secondary_light: {
    icon: "lightbulb",
    label: "camera.secondary_light",
  },
  volume: {
    icon: "volumeOff",
    label: "camera.unmute",
  },
  more: {
    icon: "dotsVertical",
    label: "camera.more_controls",
  },
};

const videoControlBarTag = unsafeStatic(VIDEO_CONTROL_BAR_TAG);

/** Maps live-camera actions onto the reusable video-control bar. */
export class CameraLiveControls extends LitElement {
  public static properties = {
    layout: { attribute: false },
    localize: { attribute: false },
    muted: { attribute: false, type: Boolean },
    visible: { attribute: false, type: Boolean },
  };

  public layout: CameraLiveControlLayout = DEFAULT_CAMERA_LIVE_CONTROL_LAYOUT;
  public localize: LocalizeFunction = englishLocalize;
  public muted = true;
  public visible = false;

  protected render() {
    return staticHtml`<${videoControlBarTag}
      .label=${this.localize("camera.controls")}
      .visible=${this.visible}
    >
      ${this.layout.leading.map((action) =>
        this._renderControl(action, "leading"),
      )}
      ${this._renderControl(this.layout.center, "center")}
      ${this.layout.trailing.map((action) =>
        this._renderControl(action, "trailing"),
      )}
    </${videoControlBarTag}>`;
  }

  private _renderControl(
    action: CameraLiveControlAction,
    region: "center" | "leading" | "trailing",
  ) {
    const control = CONTROL_DEFINITIONS[action];
    const icon =
      action === "volume"
        ? this.muted
          ? "volumeOff"
          : "volumeOn"
        : control.icon;
    const label =
      action === "volume"
        ? this.localize(this.muted ? "camera.unmute" : "camera.mute")
        : this.localize(control.label);
    const talk = action === "two_way_talk";
    return html`<button
      class=${talk ? "control talk" : "control"}
      slot=${region}
      type="button"
      data-action=${action}
      title=${label}
      aria-label=${label}
      aria-pressed=${action === "volume" ? String(this.muted) : nothing}
      @pointerup=${releaseTouchFocus}
      @pointercancel=${releaseTouchFocus}
      @click=${() => this._dispatch(action)}
    >
      ${
        talk
          ? html`<span class="talk-primary">${renderIcon(icon)}</span>
              <span class="talk-handle">${renderIcon("chevronDown")}</span>`
          : renderIcon(icon)
      }
    </button>`;
  }

  private _dispatch(action: CameraLiveControlAction): void {
    this.dispatchEvent(
      new CustomEvent<CameraLiveControlEventDetail>(CAMERA_LIVE_CONTROL_EVENT, {
        bubbles: true,
        composed: true,
        detail: { action },
      }),
    );
  }

  static styles = cameraLiveControlsStyles;
}

if (!customElements.get(CAMERA_LIVE_CONTROLS_TAG)) {
  customElements.define(CAMERA_LIVE_CONTROLS_TAG, CameraLiveControls);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_LIVE_CONTROLS_TAG]: CameraLiveControls;
  }
}
