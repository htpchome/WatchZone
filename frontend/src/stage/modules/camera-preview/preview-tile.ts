import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import {
  CAMERA_LIVE_PRESENTATION_TAG,
  PREVIEW_TILE_TAG,
  PREVIEW_CAMERA_SELECT_EVENT,
} from "../../../core/constants";
import type { CameraConfig } from "../../../core/config";
import {
  cameraImageUrl,
  type HomeAssistant,
  type HomeAssistantApi,
} from "../../../core/home-assistant";
import { dispatchHomeAssistantAction } from "../../../core/home-assistant-actions";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { setMediaElementMuted } from "../../../core/media-playback";
import { CameraLiveSessionController } from "../../camera-presentation/live/session.controller";
import { CameraRuntimeController } from "../../camera-presentation/runtime.controller";
import "../../camera-presentation/live/presentation";
import { previewTileStyles } from "./preview-tile.styles";

const presentationTag = unsafeStatic(CAMERA_LIVE_PRESENTATION_TAG);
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
  private _poster?: string;
  private _snapshotFailed = false;
  private _snapshotRequest?: AbortController;
  private _snapshotTimeout?: ReturnType<typeof setTimeout>;
  private _snapshotSource?: string;
  private _snapshotIdentity?: string;
  private readonly _runtime = new CameraRuntimeController(this);
  private readonly _session = new CameraLiveSessionController(this, {
    getInitialMuted: () => true,
    onActiveVideoChanged: (video) => {
      if (video) setMediaElementMuted(video, true);
    },
  });

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (!this.isConnected) return;
    const camera = this.camera;
    const source = cameraImageUrl(this.hass, camera?.entity_id);
    const sourceChanged =
      this._snapshotIdentity !== camera?.entity_id ||
      this._snapshotSource !== source;
    if (sourceChanged) {
      this._clearSnapshot();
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
    if (!this.visible) this._snapshotRequest?.abort();
  }

  protected render() {
    return html`<article class=${`tile ${this.classification ?? ""}`}>
      <div class="picture">
        ${staticHtml`<${presentationTag} class="presentation"
          .active=${this.visible && this.live} .available=${this.visible && this.live && !this._session.failed}
          .controlsEnabled=${false} .overlayInteractionEnabled=${false}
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
                ${this.camera?.lights.map((light) => {
                  const entity = this.hass?.states[light.entity_id];
                  const name = String(
                    entity?.attributes.friendly_name ?? light.entity_id,
                  );
                  const on = entity?.state === "on";
                  return html`<button
                    class=${`wzc-toolbar-icon-button light${on ? " active" : ""}`}
                    type="button"
                    aria-label=${this.localize(on ? "light.turn_off" : "light.turn_on", { name })}
                    aria-pressed=${String(on)}
                    ?disabled=${!entity || ["unavailable", "unknown"].includes(entity.state)}
                    @click=${() => dispatchHomeAssistantAction(this, { action: "toggle" }, light.entity_id, "tap")}
                  >
                    <ha-icon .icon=${light.icon ?? "mdi:lightbulb"}></ha-icon>
                  </button>`;
                })}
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
      const previous = this._poster;
      this._poster = URL.createObjectURL(blob);
      this._snapshotFailed = false;
      if (previous) URL.revokeObjectURL(previous);
    } catch {
      if (!request.signal.aborted && this.isConnected)
        this._snapshotFailed = true;
    } finally {
      if (this._snapshotRequest === request) {
        clearTimeout(this._snapshotTimeout);
        this._snapshotTimeout = undefined;
        this._snapshotRequest = undefined;
      }
    }
  }

  private _clearSnapshot(): void {
    clearTimeout(this._snapshotTimeout);
    this._snapshotTimeout = undefined;
    this._snapshotRequest?.abort();
    this._snapshotRequest = undefined;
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
