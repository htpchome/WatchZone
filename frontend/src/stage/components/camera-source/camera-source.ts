import { html, LitElement, nothing, type PropertyValues } from "lit";

import { CAMERA_SOURCE_TAG } from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import { renderLiveStreamPicker } from "../../../ui/live-stream-picker";
import type {
  CameraLiveSource,
  CameraSessionContext,
} from "../../camera-session-context";
import { cameraSourceStyles } from "./camera-source.styles";

export class CameraSourceComponent extends LitElement {
  public static styles = cameraSourceStyles;
  public static properties = {
    cameraSession: { attribute: false },
    targetModuleId: { attribute: false },
    localize: { attribute: false },
  };

  public cameraSession?: CameraSessionContext;
  public targetModuleId = "";
  public localize = englishLocalize;
  private _source?: CameraLiveSource;
  private _unsubscribe?: () => void;

  public connectedCallback(): void {
    super.connectedCallback();
    this._bindSource();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._source = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("cameraSession") || changed.has("targetModuleId"))
      this._bindSource();
  }

  protected render() {
    if (!this._source) return nothing;
    const { status, selection } = this._source;
    const label = status.connecting
      ? this.localize("camera.connecting")
      : status.label;
    return html`
      ${
        selection && !status.connecting
          ? renderLiveStreamPicker(status.label, selection, this.localize)
          : html`<span
              role="status"
              aria-label=${
                status.connecting
                  ? this.localize("camera.connecting_label")
                  : status.idle
                    ? status.label
                    : this.localize("camera.live_source", {
                        source: status.label,
                      })
              }
              >${label}</span
            >`
      }
      <span class="caption" aria-hidden="true"
        >${this.localize("camera.stream")}</span
      >
    `;
  }

  private _bindSource(): void {
    this._unsubscribe?.();
    this._source = undefined;
    this._unsubscribe =
      this.isConnected && this.targetModuleId
        ? this.cameraSession?.subscribeSource(this.targetModuleId, (source) => {
            this._source = source;
            this.requestUpdate();
          })
        : undefined;
    this.requestUpdate();
  }
}

if (!customElements.get(CAMERA_SOURCE_TAG))
  customElements.define(CAMERA_SOURCE_TAG, CameraSourceComponent);
