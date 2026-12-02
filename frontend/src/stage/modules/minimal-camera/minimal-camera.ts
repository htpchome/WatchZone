import { html, LitElement, nothing } from "lit";

import { MINIMAL_CAMERA_TAG } from "../../../core/constants";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../../../core/config";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  observeMediaElementAdvance,
  playMediaElement,
  setMediaElementMuted,
} from "../../../core/media-playback";
import {
  refreshNativePictureInPictureSuppression,
  suppressNativePictureInPicture,
} from "../../../core/picture-in-picture";
import { CameraAudioController } from "../../camera-presentation/live/audio.controller";
import { CameraLiveSessionController } from "../../camera-presentation/live/session.controller";
import { CameraRuntimeController } from "../../camera-presentation/runtime.controller";
import { minimalCameraStyles } from "./minimal-camera.styles";

interface MinimalCameraConfig {
  readonly connection: LiveConnectionType;
  readonly entityId: string;
  readonly frigateFallback: FrigateFallbackTransport;
  readonly frigateStream?: string;
  readonly lowLatencyHls: boolean;
  readonly posterUrl?: string;
  readonly startUnmutedPcTablet: boolean;
  readonly startUnmutedPhone: boolean;
  readonly title: string;
}

/** Lightweight media-only live camera presentation. */
export class MinimalCameraModule extends LitElement {
  public static properties = {
    api: { attribute: false },
    available: { attribute: false, type: Boolean },
    camera: { attribute: false },
  };

  private _attachedWebRtcVideo?: HTMLVideoElement;
  private _webRtcAdvanceCleanup?: () => void;
  private readonly _audio: CameraAudioController = new CameraAudioController(
    this,
    {
      getMediaState: () => ({
        fallback: this._session.fallbackVideo,
        selected: this._session.selected,
        webRtc: this._session.webRtcVideo,
      }),
    },
  );
  private readonly _session: CameraLiveSessionController =
    new CameraLiveSessionController(this, {
      getInitialMuted: () => this._audio.muted,
      onActiveVideoChanged: (video) =>
        this._audio.handleActiveVideoChanged(video),
    });
  private readonly _runtime = new CameraRuntimeController(this);

  public api?: HomeAssistantApi;
  public available = false;
  public camera?: MinimalCameraConfig;

  protected willUpdate(): void {
    const camera = this.camera;
    this._runtime.configure(this.api, camera?.entityId);
    const suspended = this._runtime.snapshot?.suspended === true;
    this._audio.configure(
      camera?.entityId,
      camera?.startUnmutedPcTablet ?? false,
      camera?.startUnmutedPhone ?? false,
      false,
      true,
    );
    this._session.configure(
      this.api,
      camera?.entityId,
      this.available &&
        this._runtime.snapshot !== undefined &&
        this._runtime.snapshot.available !== false &&
        !suspended,
      camera?.connection,
      camera?.lowLatencyHls,
      camera?.frigateFallback,
      !suspended,
      false,
      camera?.frigateStream,
    );
  }

  protected render() {
    const selected = this._session.selected;
    return html`<div class="viewport">
      <div class="media">
        ${
          !selected
            ? this.camera?.posterUrl
              ? html`<img src=${this.camera.posterUrl} alt="" />`
              : html`<div class="placeholder" aria-hidden="true"></div>`
            : nothing
        }
        <div
          class="video-host fallback"
          ?hidden=${selected !== "fallback"}
        ></div>
        <div
          class=${`video-host webrtc${selected === "webrtc" ? " selected" : ""}`}
        ></div>
      </div>
    </div>`;
  }

  protected updated(): void {
    this._attachMedia();
    this._audio.syncMediaState();
  }

  public disconnectedCallback(): void {
    this._detachWebRtcVideo();
    super.disconnectedCallback();
  }

  private _attachMedia(): void {
    const fallback = this._session.fallbackVideo;
    const fallbackHost = this.renderRoot.querySelector<HTMLElement>(
      ".video-host.fallback",
    );
    if (fallback && fallbackHost && fallback.parentElement !== fallbackHost) {
      fallback.autoplay = true;
      fallback.playsInline = true;
      suppressNativePictureInPicture(fallback);
      setMediaElementMuted(fallback, this._audio.muted);
      fallbackHost.append(fallback);
      void playMediaElement(fallback).catch(() => undefined);
    }

    const webRtc = this._session.webRtcVideo;
    if (this._attachedWebRtcVideo !== webRtc) {
      this._detachWebRtcVideo();
      this._attachedWebRtcVideo = webRtc;
    }
    const webRtcHost =
      this.renderRoot.querySelector<HTMLElement>(".video-host.webrtc");
    if (webRtc && webRtcHost && webRtc.parentElement !== webRtcHost) {
      webRtc.autoplay = true;
      webRtc.playsInline = true;
      suppressNativePictureInPicture(webRtc);
      setMediaElementMuted(webRtc, this._audio.muted);
      webRtcHost.append(webRtc);
      void playMediaElement(webRtc).catch(() => undefined);
    }
    if (webRtc && this._session.webRtcStream && !this._webRtcAdvanceCleanup) {
      this._webRtcAdvanceCleanup = observeMediaElementAdvance(
        webRtc,
        () => {
          this._webRtcAdvanceCleanup = undefined;
          if (webRtc === this._session.webRtcVideo) {
            refreshNativePictureInPictureSuppression(webRtc);
            this._session.handleWebRtcDecoded(webRtc);
          }
        },
        true,
      );
    }
    if (this._session.selected === "webrtc") {
      this._session.handleWebRtcPresented();
    }
  }

  private _detachWebRtcVideo(): void {
    this._webRtcAdvanceCleanup?.();
    this._webRtcAdvanceCleanup = undefined;
    this._attachedWebRtcVideo?.remove();
    this._attachedWebRtcVideo = undefined;
  }

  static styles = minimalCameraStyles;
}

if (!customElements.get(MINIMAL_CAMERA_TAG)) {
  customElements.define(MINIMAL_CAMERA_TAG, MinimalCameraModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [MINIMAL_CAMERA_TAG]: MinimalCameraModule;
  }
}
