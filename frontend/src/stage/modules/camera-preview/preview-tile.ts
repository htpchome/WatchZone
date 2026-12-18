import { CameraElementsController } from "../../../ui/home-assistant-elements";
import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import {
  CAMERA_LIVE_PRESENTATION_TAG,
  PREVIEW_TILE_TAG,
  PREVIEW_CAMERA_SELECT_EVENT,
  LIGHT_CONTROLS_TAG,
} from "../../../core/constants";
import type { CameraConfig } from "../../../core/config";
import {
  cameraImageUrl,
  type HomeAssistant,
  type HomeAssistantApi,
} from "../../../core/home-assistant";
import "../../../ui/light-controls";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { setMediaElementMuted } from "../../../core/media-playback";
import { CameraLiveSessionController } from "../../camera-presentation/live/session.controller";
import { CameraSnapshotController } from "../../camera-presentation/snapshot.controller";
import { CameraRuntimeController } from "../../camera-presentation/runtime.controller";
import "../../camera-presentation/live/presentation";
import { previewTileStyles } from "./preview-tile.styles";
import { MediaOverlayVisibilityController } from "../../../ui/media-overlay/visibility.controller";

const presentationTag = unsafeStatic(CAMERA_LIVE_PRESENTATION_TAG);
const lightControlsTag = unsafeStatic(LIGHT_CONTROLS_TAG);

/** One physical camera. Session ownership and playback remain in shared media. */
export class PreviewTile extends LitElement {
  static properties = {
    api: { attribute: false },
    hass: { attribute: false },
    camera: { attribute: false },
    label: { attribute: false },
    live: { attribute: false },
    visible: { attribute: false },
    showMeta: { attribute: false },
    classification: { attribute: false },
    refreshRevision: { attribute: false },
    localize: { attribute: false },
    horizontalLights: { attribute: false },
  };
  private readonly _elements = new CameraElementsController(this, () => ({
    localize: this.localize,
    settings: this.camera?.home_assistant_elements,
    hass: this.hass,
    active: this.visible,
    visible: this._sourceOverlay.visible,
  }));
  public api?: HomeAssistantApi;
  public hass?: HomeAssistant;
  public camera?: CameraConfig;
  public label = "";
  public live = false;
  public visible = false;
  public showMeta = true;
  public classification?: "alert" | "detection";
  public refreshRevision = 0;
  public localize: LocalizeFunction = englishLocalize;
  public horizontalLights = false;
  private readonly _snapshot = new CameraSnapshotController(this, async () => {
    await this.renderRoot.querySelector<LitElement>(
      CAMERA_LIVE_PRESENTATION_TAG,
    )?.updateComplete;
  });
  private readonly _sourceOverlay = new MediaOverlayVisibilityController(this);
  private readonly _runtime = new CameraRuntimeController(this);
  private readonly _session = new CameraLiveSessionController(this, {
    getInitialMuted: () => true,
    onActiveVideoChanged: (video) => {
      if (video) setMediaElementMuted(video, true);
    },
  });

  protected willUpdate(): void {
    if (!this.isConnected) return;
    this._sourceOverlay.setActive(this.visible);
    const camera = this.camera;
    const source = cameraImageUrl(this.hass, camera?.entity_id);
    this._runtime.configure(
      this.visible ? this.api : undefined,
      camera?.entity_id,
    );
    const runtime = this._runtime.snapshot;
    this._session.configure(
      this.api,
      camera?.entity_id,
      this.visible &&
        this.live &&
        Boolean(this.hass?.states[camera?.entity_id ?? ""]) &&
        runtime !== undefined &&
        runtime.available &&
        !runtime.suspended,
      camera?.connection,
      camera?.low_latency_hls,
      camera?.frigate_fallback,
      !runtime?.suspended,
      false,
      camera?.frigate_stream,
    );
    this._snapshot.configure(
      camera?.entity_id,
      source,
      this.visible,
      !this.live || !this._session.selected ? this.refreshRevision : 0,
    );
  }

  protected render() {
    return html`<article
      class=${`tile ${this.classification ?? ""}${this.showMeta ? " has-meta" : ""}`}
      @pointerenter=${this._sourceOverlay.handlePointerEnter}
      @pointerleave=${this._sourceOverlay.handlePointerLeave}
      @pointerdown=${this._sourceOverlay.handlePointerDown}
      @focusin=${this._sourceOverlay.handleFocusIn}
      @focusout=${this._sourceOverlay.handleFocusOut}
    >
      <div class="picture">
        ${staticHtml`<${presentationTag} class="presentation"
          .active=${this.visible && this.live} .available=${this.visible && this.live && this._runtime.snapshot?.available !== false && !this._session.failed}
          .missing=${this._runtime.snapshot?.missing === true}
          .controlsEnabled=${false} .overlayInteractionEnabled=${false} .displayZoomEnabled=${false}
          .externalOverlayVisible=${this._sourceOverlay.visible}
          .idleSourceLabel=${!this.live || this._session.failed ? this.localize("preview.snapshot") : undefined}
          .lowLatencyHls=${this._session.effectiveLowLatencyHls}
          .posterUrl=${this._snapshot.poster} .muted=${true} .localize=${this.localize}
          .failed=${this._session.failed} .suspended=${this._runtime.snapshot?.suspended === true}
          .fallbackVideo=${this._session.fallbackVideo} .webRtcMedia=${this._session.webRtcVideo}
          .webRtcStream=${this._session.webRtcStream} .selected=${this._session.selected}
          .transport=${this._session.transport} .sessionRevision=${this._session.revision}
          @camera-webrtc-decoded=${(event: CustomEvent<HTMLVideoElement>) => this._session.handleWebRtcDecoded(event.detail)}
          @camera-webrtc-presented=${() => this._session.handleWebRtcPresented()}
        ></${presentationTag}>`}
        <button
          type="button"
          class="open-camera"
          data-dashboard-swipe-tap-surface
          aria-label=${this.label}
          @click=${this._open}
        ></button>
        ${this._elements.render()}
        ${!this._runtime.snapshot?.missing && (this._session.failed || this._snapshot.failed) ? html`<span class="status" role="status">${this.localize(this._session.failed ? "preview.live_unavailable" : "preview.snapshot_unavailable")}</span>` : nothing}
      </div>
      ${
        this.showMeta
          ? html`<div class="metadata">
              <span class="name" title=${this.label}>${this.label}</span>
              <div class="lights">
                ${
                  this.camera?.lights.length
                    ? staticHtml`<${lightControlsTag}
                  .lights=${this.camera.lights.map(({ entity_id, icon }) => ({ entityId: entity_id, icon }))}
                  .hass=${this.hass} .localize=${this.localize} .horizontal=${this.horizontalLights} presentation="metadata"
                ></${lightControlsTag}>`
                    : nothing
                }
              </div>
            </div>`
          : nothing
      }
    </article>`;
  }

  private readonly _open = (): void => {
    if (this.camera)
      this.dispatchEvent(
        new CustomEvent(PREVIEW_CAMERA_SELECT_EVENT, {
          detail: this.camera.entity_id,
          bubbles: true,
          composed: true,
        }),
      );
  };

  static styles = previewTileStyles;
}

if (!customElements.get(PREVIEW_TILE_TAG))
  customElements.define(PREVIEW_TILE_TAG, PreviewTile);
declare global {
  interface HTMLElementTagNameMap {
    [PREVIEW_TILE_TAG]: PreviewTile;
  }
}
