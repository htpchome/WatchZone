import { LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_LIVE_PRESENTATION_TAG,
  CAMERA_SUSPEND_DIALOG_TAG,
  CAMERA_VIEW_TAG,
} from "../../core/constants";
import type { HomeAssistantApi } from "../../core/home-assistant";
import type { ActiveCameraSession } from "../../core/camera-session";
import type { LivePresentationLease } from "../../core/recording-history";
import { LivePresentationContext } from "../live-presentation-context";
import type { CameraSessionContext } from "../camera-session-context";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../../core/config";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { ToastManager } from "../../ui/toast/manager";
import { renderIcon } from "../../ui/icons";
import { cameraViewStyles } from "./camera-view.styles";
import { stageResizeHandleStyles } from "./stage-resize-handle.styles";
import { CameraAudioController } from "./live/audio.controller";
import type {
  CameraLivePresentation,
  CameraMediaDimensionsDetail,
  CameraToastRequestDetail,
} from "./live/presentation";
import "./live/presentation";
import { CameraLiveSessionController } from "./live/session.controller";
import { CameraRuntimeController } from "./runtime.controller";
import {
  CameraStageResizeController,
  CameraStageSizeEventController,
  DEFAULT_CAMERA_STAGE_HEIGHT_RATIO,
  type CameraStageSize,
  type CameraStageResizeInteraction,
} from "./stage-resize.controller";
import type { CameraSuspendConfirmDetail } from "./suspend-dialog";
import "./suspend-dialog";

const presentationTag = unsafeStatic(CAMERA_LIVE_PRESENTATION_TAG);
const suspendDialogTag = unsafeStatic(CAMERA_SUSPEND_DIALOG_TAG);

/** Owns one camera view's live, runtime, audio, and stage presentation. */
export class CameraView extends LitElement {
  public static properties = {
    active: { attribute: false, type: Boolean },
    connect: { attribute: false, type: Boolean },
    controlsEnabled: { attribute: false, type: Boolean },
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
    resizeEnabled: { attribute: false, type: Boolean },
    posterUrl: { attribute: false },
    stageHeightRatio: { attribute: false, type: Number },
    stageResized: { attribute: false, type: Boolean },
    startUnmutedPcTablet: { attribute: false, type: Boolean },
    startUnmutedPhone: { attribute: false, type: Boolean },
  };

  private readonly _toasts = new ToastManager(this);
  private readonly _audio: CameraAudioController = new CameraAudioController(
    this,
    {
      dismissToast: (key) => this._toasts.dismiss(key),
      getMediaState: (): {
        fallback?: HTMLVideoElement;
        selected?: "fallback" | "webrtc";
        webRtc?: HTMLVideoElement;
      } => ({
        fallback: this._session.fallbackVideo,
        selected: this._session.selected,
        webRtc: this._presentation?.webRtcVideo,
      }),
      getAutoplayWarning: () => this.localize("camera.autoplay_blocked"),
      showWarning: (message, key) => this._toasts.warning(message, { key }),
    },
  );
  private readonly _session: CameraLiveSessionController =
    new CameraLiveSessionController(this, {
      getInitialMuted: (): boolean => this._audio.muted,
      onActiveVideoChanged: (video) =>
        this._audio.handleActiveVideoChanged(video),
    });
  private readonly _runtime = new CameraRuntimeController(this);
  private _groupPresentationScale?: number;
  private readonly _stageSizeEvents = new CameraStageSizeEventController(this);
  private readonly _stageResize = new CameraStageResizeController(
    this,
    (interaction) => this._handleStageResizeInteraction(interaction),
    (scale) => this._presentation?.setBasePresentationScale(scale),
    (size) => this._handleStageSizeChange(size),
  );
  private _suspendDialogActive = false;
  private _presentationEntityId?: string;
  private _presentationContext?: CameraSessionContext;
  private _externalPresentation?: CameraLivePresentation;
  private _releaseExternalPresentation?: () => void;

  public active = false;
  public connect = false;
  public controlsEnabled = true;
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
  public resizeEnabled = true;
  public posterUrl?: string;
  public stageHeightRatio = DEFAULT_CAMERA_STAGE_HEIGHT_RATIO;
  public stageResized = false;
  public startUnmutedPcTablet = false;
  public startUnmutedPhone = false;

  private get _presentation(): CameraLivePresentation | undefined {
    if (this._externalPresentation) return this._externalPresentation;
    return (
      this.renderRoot.querySelector<CameraLivePresentation>(
        CAMERA_LIVE_PRESENTATION_TAG,
      ) ?? undefined
    );
  }

  protected willUpdate(): void {
    this._stageResize.setActive(this.active && this.resizeEnabled);
    this._stageResize.configure(this.entityId);
    this._stageResize.setSize({
      heightRatio: this.stageHeightRatio,
      resized: this.stageResized,
    });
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
                .available=${this.connect && this.available}
                .controlsEnabled=${this.controlsEnabled}
                .failed=${this._session.failed}
                .fallbackVideo=${this._session.fallbackVideo}
                .lowLatencyHls=${this._session.effectiveLowLatencyHls}
                .localize=${this.localize}
                .muted=${this._audio.muted}
                .notices=${this._toasts.notices}
                .externalOverlayVisible=${this.overlayVisible}
                .overlayInteractionEnabled=${this.overlayInteractionEnabled}
                .posterUrl=${this.posterUrl}
                .posterPriority=${this.active}
                .selected=${this._session.selected}
                .sessionRevision=${this._session.revision}
                .sourceIntroductionRevision=${this._session.sourceIntroductionRevision}
                .suspendPending=${this._runtime.pending}
                .suspendSupported=${runtime?.supported === true}
                .suspended=${suspended}
                .transport=${this._session.transport}
                .webRtcMedia=${this._session.webRtcVideo}
                .webRtcStream=${this._session.webRtcStream}
                .zoomKey=${this.entityId}
                @camera-media-attached=${this._handleMediaAttached}
                @camera-media-dimensions=${this._handleMediaDimensions}
                @camera-mute-toggle=${this._handleMuteToggle}
                @camera-suspend-toggle=${this._handleSuspendToggle}
                @camera-toast-request=${this._handleToastRequest}
                @camera-webrtc-decoded=${this._handleWebRtcDecoded}
                @camera-webrtc-presented=${this._handleWebRtcPresented}
              ></${presentationTag}>
        <button
          class="stage-resize-handle"
          type="button"
          role="slider"
          title=${this.localize("camera.stage_resize_title")}
          aria-label=${this.localize("camera.stage_height")}
          aria-orientation="vertical"
          aria-valuemin="56"
          aria-valuemax="100"
          aria-valuenow=${String(this._stageResize.heightPercentage)}
          aria-valuetext=${this.localize("camera.stage_height_value", {
            percent: this._stageResize.heightPercentage,
          })}
          ?hidden=${
            !this.resizeEnabled || !this.active || suspended || !this.entityId
          }
          @pointerdown=${this._stageResize.handlePointerDown}
          @pointermove=${this._stageResize.handlePointerMove}
          @pointerup=${this._stageResize.handlePointerUp}
          @pointercancel=${this._stageResize.handlePointerCancel}
          @lostpointercapture=${this._stageResize.handleLostPointerCapture}
          @keydown=${this._stageResize.handleKeyDown}
        >
          ${renderIcon("chevronDown")}
        </button>
        <${suspendDialogTag}
          .active=${this._suspendDialogActive}
          .currentSuspended=${suspended}
          .pending=${this._runtime.pending}
          .localize=${this.localize}
          @camera-suspend-cancel=${this._handleSuspendCancel}
          @camera-suspend-confirm=${this._handleSuspendConfirm}
        ></${suspendDialogTag}>
      </div>
    `;
  }

  protected updated(): void {
    this._stageResize.observe(
      this.renderRoot.querySelector<HTMLElement>(".camera") ?? undefined,
      this.renderRoot.querySelector<HTMLButtonElement>(
        ".stage-resize-handle",
      ) ?? undefined,
    );
    this._presentation?.setBasePresentationScale(
      this._externalPresentation
        ? 1
        : (this._groupPresentationScale ??
            this._stageResize.mediaPresentationScale),
    );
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
    this._releaseExternalPresentation?.();
    if (this._presentationEntityId)
      this._presentationContext?.livePresentation?.clear(
        this._presentationEntityId,
        this,
      );
    this._presentationContext?.clear(this);
    this._presentationContext = undefined;
    this.cameraSession?.clear(this);
    super.disconnectedCallback();
  }

  private _publishCameraSession(): void {
    if (this._presentationContext !== this.cameraSession) {
      this._releaseExternalPresentation?.();
      if (this._presentationEntityId)
        this._presentationContext?.livePresentation?.clear(
          this._presentationEntityId,
          this,
        );
      this._presentationContext?.clear(this);
      this._presentationContext = this.cameraSession;
    }
    if (this._presentationEntityId !== this.entityId || !this.active) {
      this._releaseExternalPresentation?.();
      if (this._presentationEntityId)
        this.cameraSession?.livePresentation?.clear(
          this._presentationEntityId,
          this,
        );
      this._presentationEntityId = undefined;
    }
    if (this.active && this.entityId) {
      this._presentationEntityId = this.entityId;
      if (this.cameraSession) {
        this.cameraSession.livePresentation ??= new LivePresentationContext();
        this.cameraSession.livePresentation.register(
          this.entityId,
          this,
          this._presentLive,
        );
      }
    }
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

  private readonly _presentLive = (
    host: HTMLElement,
  ): LivePresentationLease | undefined => {
    if (
      !this.active ||
      !this.connect ||
      !this.available ||
      this._runtime.snapshot?.available === false ||
      this._runtime.snapshot?.suspended === true
    )
      return undefined;
    this._releaseExternalPresentation?.();
    const presentation = this._presentation;
    if (!presentation?.parentNode) return undefined;
    const anchor = document.createComment("live-presentation-return");
    presentation.before(anchor);
    this._externalPresentation = presentation;
    host.append(presentation);
    presentation.setBasePresentationScale(1);
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      if (anchor.parentNode) anchor.before(presentation);
      else presentation.remove();
      anchor.remove();
      if (this._externalPresentation === presentation) {
        this._externalPresentation = undefined;
        this._releaseExternalPresentation = undefined;
        this.requestUpdate();
      }
    };
    this._releaseExternalPresentation = release;
    return {
      get active() {
        return !released && presentation.parentNode === host;
      },
      release,
    };
  };

  public getSession(): ActiveCameraSession | undefined {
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

  public captureFrame(): Promise<Blob> {
    return (
      this._presentation?.captureFrame() ??
      Promise.reject(new Error("The live frame is not ready yet."))
    );
  }

  public get activeVideo(): HTMLVideoElement | undefined {
    return this._presentation?.activeVideo;
  }

  public performControl(
    action: import("./controls-overlay").CameraControlAction,
  ): void {
    this._presentation?.performControl(action);
  }

  public setMuted(muted: boolean): void {
    this._audio.setUserMuted(muted);
  }

  public setGroupPresentationScale(scale: number): void {
    this._groupPresentationScale = scale;
    this._presentation?.setBasePresentationScale(scale);
  }

  public async setSuspended(
    suspended: boolean,
    resumeAfterSeconds?: number,
  ): Promise<void> {
    await this._runtime.setSuspended(suspended, resumeAfterSeconds);
    this.requestUpdate();
  }

  public get suspendPending(): boolean {
    return this._runtime.pending;
  }

  public get suspendSupported(): boolean {
    return this._runtime.snapshot?.supported === true;
  }

  public get suspended(): boolean {
    return this._runtime.snapshot?.suspended === true;
  }

  private readonly _handleMediaAttached = (): void => {
    this._audio.syncMediaState();
  };

  private readonly _handleMediaDimensions = (
    event: CustomEvent<CameraMediaDimensionsDetail>,
  ): void => {
    this._stageResize.setMediaDimensions(
      event.detail.width,
      event.detail.height,
    );
  };

  private _handleStageResizeInteraction(
    interaction: CameraStageResizeInteraction,
  ): void {
    const presentation = this._presentation;
    if (interaction.phase === "start") {
      this._stageSizeEvents.begin();
      presentation?.beginStageResizeReturn();
    } else if (interaction.phase === "update")
      presentation?.updateStageResizeReturn(interaction.returnProgress);
    else {
      presentation?.endStageResizeReturn();
      this._stageSizeEvents.end(this._stageResize.size);
    }
  }

  private _handleStageSizeChange(size: CameraStageSize): void {
    this._stageSizeEvents.update(size);
  }

  private readonly _handleMuteToggle = (): void => {
    this._audio.toggleUserMute();
  };

  private readonly _handleSuspendToggle = (): void => {
    if (this._runtime.snapshot?.supported !== true || this._runtime.pending)
      return;
    this._suspendDialogActive = true;
    this.requestUpdate();
  };

  private readonly _handleSuspendCancel = (): void => {
    if (this._runtime.pending) return;
    this._suspendDialogActive = false;
    this.requestUpdate();
  };

  private readonly _handleSuspendConfirm = (
    event: CustomEvent<CameraSuspendConfirmDetail>,
  ): void => {
    if (this._runtime.pending) return;
    this._suspendDialogActive = false;
    this.requestUpdate();
    void this._applySuspension(event.detail);
  };

  private async _applySuspension(
    detail: CameraSuspendConfirmDetail,
  ): Promise<void> {
    try {
      await this._runtime.setSuspended(
        detail.suspended,
        detail.resumeAfterSeconds,
      );
      this._toasts.success(
        detail.suspended
          ? this.localize("camera.suspended_success")
          : this.localize("camera.resumed_success"),
        { key: "camera-runtime" },
      );
    } catch (error) {
      this._toasts.error(
        error instanceof Error
          ? error.message
          : detail.suspended
            ? this.localize("camera.suspend_failed")
            : this.localize("camera.resume_failed"),
        { key: "camera-runtime" },
      );
    }
    this.requestUpdate();
  }

  private readonly _handleToastRequest = (
    event: CustomEvent<CameraToastRequestDetail>,
  ): void => {
    this._toasts.show(event.detail.severity, event.detail.message, {
      key: event.detail.key,
    });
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

  static styles = [stageResizeHandleStyles, cameraViewStyles];
}

if (!customElements.get(CAMERA_VIEW_TAG)) {
  customElements.define(CAMERA_VIEW_TAG, CameraView);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_VIEW_TAG]: CameraView;
  }
}
