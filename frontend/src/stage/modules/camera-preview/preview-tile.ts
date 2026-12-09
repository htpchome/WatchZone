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
import { CameraRuntimeController } from "../../camera-presentation/runtime.controller";
import "../../camera-presentation/live/presentation";
import { previewTileStyles } from "./preview-tile.styles";
import { MediaOverlayVisibilityController } from "../../../ui/media-overlay/visibility.controller";

const presentationTag = unsafeStatic(CAMERA_LIVE_PRESENTATION_TAG);
const lightControlsTag = unsafeStatic(LIGHT_CONTROLS_TAG);
const SNAPSHOT_REQUEST_TIMEOUT_MS = 15_000;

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
    _poster: { state: true },
    _snapshotFailed: { state: true },
  };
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
  private _poster?: string;
  private _retiredPoster?: string;
  private _snapshotFailed = false;
  private _snapshotRequest?: AbortController;
  private _snapshotTimeout?: ReturnType<typeof setTimeout>;
  private _snapshotSource?: string;
  private _snapshotIdentity?: string;
  private readonly _sourceOverlay = new MediaOverlayVisibilityController(this);
  private readonly _runtime = new CameraRuntimeController(this);
  private readonly _session = new CameraLiveSessionController(this, {
    getInitialMuted: () => true,
    onActiveVideoChanged: (video) => {
      if (video) setMediaElementMuted(video, true);
    },
  });

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (!this.isConnected) return;
    this._sourceOverlay.setActive(this.visible);
    const camera = this.camera;
    const source = cameraImageUrl(this.hass, camera?.entity_id);
    const sourceChanged =
      this._snapshotIdentity !== camera?.entity_id ||
      this._snapshotSource !== source;
    if (sourceChanged) {
      if (this._snapshotIdentity !== camera?.entity_id) this._clearSnapshot();
      else this._abortSnapshot();
      this._snapshotIdentity = camera?.entity_id;
      this._snapshotSource = source;
    }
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
    if (
      this.visible &&
      source &&
      (sourceChanged ||
        changed.has("visible") ||
        ((!this.live || !this._session.selected) &&
          changed.has("refreshRevision")))
    )
      void this._refreshSnapshot(source);
    if (!this.visible) this._abortSnapshot();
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
          .active=${this.visible && this.live} .available=${this.visible && this.live && !this._session.failed}
          .controlsEnabled=${false} .overlayInteractionEnabled=${false} .displayZoomEnabled=${false}
          .externalOverlayVisible=${this._sourceOverlay.visible}
          .idleSourceLabel=${!this.live || this._session.failed ? this.localize("preview.snapshot") : undefined}
          .lowLatencyHls=${this._session.effectiveLowLatencyHls}
          .posterUrl=${this._poster} .muted=${true} .localize=${this.localize}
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
          aria-label=${this.label}
          @click=${this._open}
        ></button>
        ${this._session.failed || this._snapshotFailed ? html`<span class="status" role="status">${this.localize(this._session.failed ? "preview.live_unavailable" : "preview.snapshot_unavailable")}</span>` : nothing}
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

  public disconnectedCallback(): void {
    queueMicrotask(() => {
      if (!this.isConnected) this._clearSnapshot();
    });
    super.disconnectedCallback();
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

  private async _refreshSnapshot(source: string): Promise<void> {
    if (this._snapshotRequest) return;
    const request = new AbortController();
    this._snapshotRequest = request;
    this._snapshotTimeout = setTimeout(() => {
      this._snapshotFailed = true;
      request.abort();
    }, SNAPSHOT_REQUEST_TIMEOUT_MS);
    let candidate: string | undefined;
    try {
      const response = await fetch(source, {
        cache: "no-store",
        signal: request.signal,
      });
      if (!response.ok) throw new Error("Snapshot unavailable");
      const blob = await response.blob();
      if (
        request.signal.aborted ||
        !this.isConnected ||
        this._snapshotSource !== source
      )
        return;
      // A rapid visibility/source change can cancel a previous request while
      // its committed image is still reaching the child. Finish that handoff
      // before allocating another candidate URL.
      await this._retirePosterAfterCommit();
      if (
        request.signal.aborted ||
        !this.isConnected ||
        this._snapshotSource !== source
      )
        return;
      candidate = URL.createObjectURL(blob);
      const decoded = new Image();
      const abortDecode = () => decoded.removeAttribute("src");
      request.signal.addEventListener("abort", abortDecode, { once: true });
      decoded.src = candidate;
      try {
        await decoded.decode();
        if (!decoded.naturalWidth || !decoded.naturalHeight)
          throw new Error("Snapshot unavailable");
      } finally {
        request.signal.removeEventListener("abort", abortDecode);
        decoded.removeAttribute("src");
      }
      if (
        request.signal.aborted ||
        !this.isConnected ||
        this._snapshotSource !== source
      )
        return;
      this._revokeRetiredPoster();
      this._retiredPoster = this._poster;
      this._poster = candidate;
      candidate = undefined;
      this._snapshotFailed = false;
      // Keep the currently painted URL alive until the child has committed the
      // decoded replacement. Source/credential refresh never clears a good still.
      await this._retirePosterAfterCommit();
    } catch {
      if (!request.signal.aborted && this.isConnected)
        this._snapshotFailed = true;
    } finally {
      if (candidate) URL.revokeObjectURL(candidate);
      if (this._snapshotRequest === request) {
        clearTimeout(this._snapshotTimeout);
        this._snapshotTimeout = undefined;
        this._snapshotRequest = undefined;
      }
    }
  }

  private _abortSnapshot(): void {
    clearTimeout(this._snapshotTimeout);
    this._snapshotTimeout = undefined;
    this._snapshotRequest?.abort();
    this._snapshotRequest = undefined;
  }

  private async _retirePosterAfterCommit(): Promise<void> {
    const retired = this._retiredPoster;
    if (!retired) return;
    await this.updateComplete;
    const presentation = this.renderRoot.querySelector<LitElement>(
      CAMERA_LIVE_PRESENTATION_TAG,
    );
    await presentation?.updateComplete;
    if (this._retiredPoster === retired) this._revokeRetiredPoster();
  }

  private _revokeRetiredPoster(): void {
    if (this._retiredPoster) URL.revokeObjectURL(this._retiredPoster);
    this._retiredPoster = undefined;
  }

  private _clearSnapshot(): void {
    this._abortSnapshot();
    this._revokeRetiredPoster();
    if (this._poster) URL.revokeObjectURL(this._poster);
    this._poster = undefined;
    this._snapshotFailed = false;
  }
  static styles = previewTileStyles;
}

if (!customElements.get(PREVIEW_TILE_TAG))
  customElements.define(PREVIEW_TILE_TAG, PreviewTile);
declare global {
  interface HTMLElementTagNameMap {
    [PREVIEW_TILE_TAG]: PreviewTile;
  }
}
