import { LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_LIVE_PRESENTATION_TAG,
  CAMERA_VIEW_TAG,
} from "../../core/constants";
import type { HomeAssistantApi } from "../../core/home-assistant";
import type { CameraSessionContext } from "../camera-session-context";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../../core/config";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { cameraViewStyles } from "./camera-view.styles";
import { CameraAudioController } from "./live/audio.controller";
import type { CameraLivePresentation } from "./live/presentation";
import "./live/presentation";
import { CameraLiveSessionController } from "./live/session.controller";
import { CameraRuntimeController } from "./runtime.controller";

const presentationTag = unsafeStatic(CAMERA_LIVE_PRESENTATION_TAG);

/** Owns one camera view's live, runtime, audio, and stage presentation. */
export class CameraView extends LitElement {
  public static properties = {
    active: { attribute: false, type: Boolean },
    connect: { attribute: false, type: Boolean },
    discardSessionsOnDisconnect: { attribute: false, type: Boolean },
    api: { attribute: false },
    cameraSession: { attribute: false },
    available: { attribute: false, type: Boolean },
    connection: { attribute: false },
    entityId: { attribute: false },
    frigateFallback: { attribute: false },
    frigateStream: { attribute: false },
    interactionActive: { attribute: false, type: Boolean },
    label: { attribute: false },
    lowLatencyHls: { attribute: false, type: Boolean },
    localize: { attribute: false },
    overlayInteractionEnabled: { attribute: false, type: Boolean },
    overlayVisible: { attribute: false, type: Boolean },
    publishSession: { attribute: false, type: Boolean },
    posterUrl: { attribute: false },
    startUnmutedPcTablet: { attribute: false, type: Boolean },
    startUnmutedPhone: { attribute: false, type: Boolean },
  };

  private readonly _audio: CameraAudioController = new CameraAudioController(
    this,
    {
      getMediaState: (): {
        fallback?: HTMLVideoElement;
        selected?: "fallback" | "webrtc";
        webRtc?: HTMLVideoElement;
      } => ({
        fallback: this._session.fallbackVideo,
        selected: this._session.selected,
        webRtc: this._presentation?.webRtcVideo,
      }),
    },
  );
  private readonly _session: CameraLiveSessionController =
    new CameraLiveSessionController(this, {
      getInitialMuted: (): boolean => this._audio.muted,
      onActiveVideoChanged: (video) =>
        this._audio.handleActiveVideoChanged(video),
    });
  private readonly _runtime = new CameraRuntimeController(this);
  public active = false;
  public connect = false;
  public discardSessionsOnDisconnect = false;
  public api?: HomeAssistantApi;
  public cameraSession?: CameraSessionContext;
  public available = false;
  public connection: LiveConnectionType = "home_assistant";
  public entityId?: string;
  public frigateFallback: FrigateFallbackTransport = "mse";
  public frigateStream?: string;
  public interactionActive = false;
  public label = "";
  public lowLatencyHls = true;
  public localize: LocalizeFunction = englishLocalize;
  public overlayInteractionEnabled = true;
  public overlayVisible = false;
  public publishSession = true;
  public posterUrl?: string;
  public startUnmutedPcTablet = false;
  public startUnmutedPhone = false;

  private get _presentation(): CameraLivePresentation | undefined {
    return (
      this.renderRoot.querySelector<CameraLivePresentation>(
        CAMERA_LIVE_PRESENTATION_TAG,
      ) ?? undefined
    );
  }

  protected willUpdate(): void {
    this._runtime.configure(
      this.connect ? this.api : undefined,
      this.connect ? this.entityId : undefined,
    );
    const runtime = this._runtime.snapshot;
    const suspended = runtime?.suspended === true;
    this._audio.configure(
      this.entityId,
      this.startUnmutedPcTablet,
      this.startUnmutedPhone,
      false,
      this.active,
    );
    this._session.configure(
      this.api,
      this.entityId,
      this.connect &&
        this.available &&
        runtime?.available !== false &&
        !suspended,
      this.connection,
      this.lowLatencyHls,
      this.frigateFallback,
      !suspended,
      this.discardSessionsOnDisconnect,
      this.frigateStream,
    );
  }

  protected render() {
    const runtime = this._runtime.snapshot;
    const suspended = runtime?.suspended === true;
    return staticHtml`
      <div
        class="camera"
      >
        <${presentationTag}
                .active=${this.interactionActive}
                class="live-presentation"
                .fallbackVideo=${this._session.fallbackVideo}
                .localize=${this.localize}
                .muted=${this._audio.muted}
                .overlayInteractionEnabled=${this.overlayInteractionEnabled}
                .posterUrl=${this.posterUrl}
                .posterPriority=${this.active}
                .selected=${this._session.selected}
                .sessionRevision=${this._session.revision}
                .suspended=${suspended}
                .webRtcMedia=${this._session.webRtcVideo}
                .webRtcStream=${this._session.webRtcStream}
                .zoomKey=${this.entityId}
                @camera-media-attached=${this._handleMediaAttached}
                @camera-webrtc-decoded=${this._handleWebRtcDecoded}
                @camera-webrtc-presented=${this._handleWebRtcPresented}
              ></${presentationTag}>
      </div>
    `;
  }

  protected updated(): void {
    this._audio.syncMediaState();
    this._publishCameraSession();
    this.dispatchEvent(
      new CustomEvent("camera-view-session-changed", {
        bubbles: true,
        composed: true,
      }),
    );
  }

  public disconnectedCallback(): void {
    this.cameraSession?.clear(this);
    super.disconnectedCallback();
  }

  private _publishCameraSession(): void {
    if (!this.publishSession || !this.active || !this.entityId) {
      this.cameraSession?.clear(this);
      return;
    }
    this.cameraSession?.publish(this, {
      available:
        this.available &&
        this._runtime.snapshot?.available !== false &&
        this._runtime.snapshot?.suspended !== true,
      entityId: this.entityId,
      connection: this.connection,
      incomingStream: this._session.webRtcStream,
      label: this.label,
      muted: this._audio.muted,
      overlayVisible: this.overlayVisible,
      overlayOwner: this,
      holdOverlay: () => this._presentation?.holdOverlay() ?? (() => undefined),
      retainIncomingAudio: () => this._session.retainIncomingAudio(),
      revealOverlay: () => this._presentation?.revealOverlay(),
      setMuted: (muted) => this._audio.setUserMuted(muted),
      setTalkAudioActive: (active) => this._audio.setTalkAudioActive(active),
      zoomDisplay: (direction) => this._presentation?.zoomDisplay(direction),
    });
  }

  public getSession():
    import("../camera-session-context").ActiveCameraSession | undefined {
    if (!this.entityId) return undefined;
    return {
      available:
        this.available &&
        this._runtime.snapshot?.available !== false &&
        this._runtime.snapshot?.suspended !== true,
      entityId: this.entityId,
      connection: this.connection,
      incomingStream: this._session.webRtcStream,
      label: this.label,
      muted: this._audio.muted,
      overlayVisible: this.overlayVisible,
      overlayOwner: this,
      holdOverlay: () => this._presentation?.holdOverlay() ?? (() => undefined),
      retainIncomingAudio: () => this._session.retainIncomingAudio(),
      revealOverlay: () => this._presentation?.revealOverlay(),
      setMuted: (muted) => this._audio.setUserMuted(muted),
      setTalkAudioActive: (active) => this._audio.setTalkAudioActive(active),
      zoomDisplay: (direction) => this._presentation?.zoomDisplay(direction),
    };
  }

  public get activeVideo(): HTMLVideoElement | undefined {
    return this._presentation?.activeVideo;
  }

  public setMuted(muted: boolean): void {
    this._audio.setUserMuted(muted);
  }

  private readonly _handleMediaAttached = (): void => {
    this._audio.syncMediaState();
  };

  private readonly _handleWebRtcDecoded = (
    event: CustomEvent<HTMLVideoElement>,
  ): void => {
    this._session.handleWebRtcDecoded(event.detail);
  };

  private readonly _handleWebRtcPresented = (): void => {
    this._session.handleWebRtcPresented();
  };

  /** Returns the rendered media stage rather than the carousel-slide host. */
  public getStageRect(): DOMRectReadOnly | undefined {
    return this.renderRoot
      .querySelector<HTMLElement>(".camera")
      ?.getBoundingClientRect();
  }

  static styles = cameraViewStyles;
}

if (!customElements.get(CAMERA_VIEW_TAG)) {
  customElements.define(CAMERA_VIEW_TAG, CameraView);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_VIEW_TAG]: CameraView;
  }
}
