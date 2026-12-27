import {
  DEFAULT_LIVE_SNAPSHOT_INTERVAL,
  type LiveSnapshotInterval,
} from "../../core/config";
import type { HomeAssistant } from "../../core/home-assistant";
import { LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_LIVE_PRESENTATION_TAG,
  CAMERA_RECORDING_TOGGLE_EVENT,
  CAMERA_SUSPEND_DIALOG_TAG,
  CAMERA_RECORDING_DIALOG_TAG,
  CAMERA_RECORDING_CONFIRM_EVENT,
  CAMERA_RECORDING_CANCEL_EVENT,
  CAMERA_VIEW_TAG,
  CAMERA_VIEW_SESSION_CHANGE_EVENT,
  MEDIA_VOLUME_CHANGE_EVENT,
  TOAST_REGION_TAG,
} from "../../core/constants";
import type { HomeAssistantApi } from "../../core/home-assistant";
import type { ActiveCameraSession } from "../../core/camera-session";
import type {
  CameraLiveSource,
  CameraSessionContext,
} from "../camera-session-context";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../../core/config";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { ScopedToastManager as ToastManager } from "../../ui/toast/scoped-manager";
import { renderIcon } from "../../ui/icons";
import { cameraViewStyles } from "./camera-view.styles";
import { recordingLoadingStyles } from "./recording.styles";
import { stageResizeHandleStyles } from "../../ui/media-overlay/stage-resize-handle.styles";
import { CameraAudioController } from "./live/audio.controller";
import type {
  CameraLivePresentation,
  CameraMediaDimensionsDetail,
  CameraToastRequestDetail,
} from "./live/presentation";
import "./live/presentation";
import { CameraLiveSessionController } from "./live/session.controller";
import { CameraRecordingController } from "./recording.controller";
import { CameraSnapshotController } from "./snapshot.controller";
import { isSnapshotCamera } from "./snapshot-camera";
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
import "./recording-dialog";
import type { CameraRecordingConfirmDetail } from "./recording-dialog";

const volumeChangeEvent = unsafeStatic(MEDIA_VOLUME_CHANGE_EVENT);
const recordingToggleEvent = unsafeStatic(CAMERA_RECORDING_TOGGLE_EVENT);
const presentationTag = unsafeStatic(CAMERA_LIVE_PRESENTATION_TAG);
const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);
const recordingDialogTag = unsafeStatic(CAMERA_RECORDING_DIALOG_TAG);
const recordingConfirmEvent = unsafeStatic(CAMERA_RECORDING_CONFIRM_EVENT);
const recordingCancelEvent = unsafeStatic(CAMERA_RECORDING_CANCEL_EVENT);
const suspendDialogTag = unsafeStatic(CAMERA_SUSPEND_DIALOG_TAG);

/** Owns one camera view's live, runtime, audio, and stage presentation. */
export class CameraView extends LitElement {
  public hass?: HomeAssistant;
  public homeAssistantElements?: unknown;
  public static properties = {
    getFullscreenContainer: { attribute: false },
    hass: { attribute: false },
    homeAssistantElements: { attribute: false },
    active: { attribute: false, type: Boolean },
    connect: { attribute: false, type: Boolean },
    positioningPreview: { attribute: false, type: Boolean },
    stillBackdrop: { attribute: false, type: Boolean },
    controlsEnabled: { attribute: false, type: Boolean },
    sourceStatusEnabled: { attribute: false, type: Boolean },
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
    snapshotInterval: { attribute: false },
    stageResized: { attribute: false, type: Boolean },
    startUnmutedPcTablet: { attribute: false, type: Boolean },
    startUnmutedPhone: { attribute: false, type: Boolean },
  };

  private readonly _toasts = new ToastManager(this, () => this.entityId);
  private readonly _audio: CameraAudioController = new CameraAudioController(
    this,
    {
      shareCameraAudioFocus: true,
      dismissToast: (key) => this._toasts.dismiss(key),
      getMediaState: () => {
        const selected = this._session.selected;
        const video = this._presentation?.activeVideo;
        return {
          selected,
          fallback: selected === "fallback" ? video : undefined,
          webRtc: selected === "webrtc" ? video : undefined,
        };
      },
      getAutoplayWarning: () => this.localize("camera.autoplay_blocked"),
      showWarning: (message, key) => this._toasts.warning(message, { key }),
    },
  );
  private readonly _session: CameraLiveSessionController =
    new CameraLiveSessionController(this, {
      getInitialMuted: (): boolean => this._audio.muted,
    });
  private readonly _runtime = new CameraRuntimeController(this);
  private _groupPresentationScale?: number;
  private _releaseResizeOverlayHold?: () => void;
  private readonly _stageSizeEvents = new CameraStageSizeEventController(this);
  private readonly _stageResize = new CameraStageResizeController(
    this,
    (interaction) => this._handleStageResizeInteraction(interaction),
    (scale) => {
      this._presentation?.setBasePresentationScale(scale);
      this._recording.element?.setBasePresentationScale(scale);
    },
    (size) => this._handleStageSizeChange(size),
  );
  private _suspendDialogActive = false;
  private _recordingDialogActive = false;
  private _recordingDialogWasRecording = false;
  private _recordingDialogEntity?: string;
  private readonly _recording = new CameraRecordingController(this, (message) =>
    this._toasts.error(message ?? this.localize("media_player.load_failed"), {
      key: "recording-stage",
    }),
  );
  private _publishedContext?: CameraSessionContext;

  public getFullscreenContainer?: (
    prepare?: boolean,
  ) => HTMLElement | undefined;

  public active = false;
  public connect = false;
  public positioningPreview = false;
  public stillBackdrop = false;
  public controlsEnabled = true;
  public sourceStatusEnabled = true;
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
  public snapshotInterval: LiveSnapshotInterval =
    DEFAULT_LIVE_SNAPSHOT_INTERVAL;
  public stageResized = false;
  public startUnmutedPcTablet = false;
  public startUnmutedPhone = false;

  private get _presentation(): CameraLivePresentation | undefined {
    return (
      this.renderRoot.querySelector<CameraLivePresentation>(
        CAMERA_LIVE_PRESENTATION_TAG,
      ) ?? undefined
    );
  }

  private readonly _snapshot = new CameraSnapshotController(this, async () => {
    await this._presentation?.updateComplete;
  });

  private get _snapshotOnly(): boolean {
    return isSnapshotCamera(this.hass, this.entityId, this.connection);
  }

  protected willUpdate(): void {
    if (!this.active || !this.resizeEnabled) this._handleResizePointerLeave();
    if (
      this._recordingDialogActive &&
      (!this.active ||
        this._recordingDialogEntity !== this.entityId ||
        (this._recording.active && !this.recordingActive) ||
        (this._recordingDialogWasRecording && !this.recordingActive))
    )
      this._recordingDialogActive = false;
    if (this._recordingDialogActive && this.recordingActive)
      this._recordingDialogWasRecording = true;
    this._recording.configure(
      this.cameraSession,
      this.connect && this.entityId ? [this.entityId] : [],
      this.api,
      this.localize,
      this.controlsEnabled,
    );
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
    const blocked = suspended || runtime?.disabled;
    this._audio.configure(
      this.entityId,
      this.startUnmutedPcTablet,
      this.startUnmutedPhone,
      false,
      this.active,
    );
    const snapshots =
      this._snapshotOnly &&
      this.connect &&
      this.available &&
      runtime?.available !== false &&
      !blocked &&
      !this._recording.active;
    this._snapshot.configure(
      this.entityId,
      this._snapshotOnly ? this.posterUrl : undefined,
      snapshots,
      0,
      this._snapshotOnly
        ? { intervalMs: this.snapshotInterval * 1000, hass: this.hass }
        : undefined,
    );
    this._session.configure(
      this._snapshotOnly ? undefined : this.api,
      this.entityId,
      this.connect &&
        this.available &&
        runtime?.available !== false &&
        !blocked &&
        !this._snapshotOnly,
      this.connection,
      this.lowLatencyHls,
      this.frigateFallback,
      !blocked,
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
                .hass=${this.hass} .homeAssistantElements=${this.homeAssistantElements}
                .active=${this.interactionActive}
                .cameraSession=${this.publishSession && !this._recording.active ? this.cameraSession : undefined}
                class=${this._recording.element ? "live-presentation covered" : "live-presentation"}
                ?inert=${this._recording.active}
                .available=${this.connect && this.available && runtime?.available !== false && !this._snapshotOnly}
                .controlsEnabled=${this.controlsEnabled}
                .getFullscreenContainer=${this.getFullscreenContainer}
                .positioningPreview=${this.positioningPreview}
                .blurredBackdrop=${!this.positioningPreview}
                .stillBackdrop=${this.stillBackdrop}
                .failed=${this._session.failed}
                .runtime=${runtime}
                .fallbackVideo=${this._session.fallbackVideo}
                .acquireFallbackVideoOutput=${this._session.acquireFallbackVideoOutput}
                .lowLatencyHls=${this._session.effectiveLowLatencyHls}
                .localize=${this.localize}
                .muted=${this._audio.muted}
                .volume=${this._audio.volume}
                .volumeControllable=${this._audio.volumeControllable}
                @${volumeChangeEvent}=${this._handleVolumeChange}
                .notices=${this._recording.active ? [] : this._toasts.notices}
                .externalOverlayVisible=${this.overlayVisible}
                .overlayInteractionEnabled=${this.overlayInteractionEnabled}
                .posterUrl=${this._snapshotOnly && (this.connect || this.hass?.fetchWithAuth) ? this._snapshot.poster : this.posterUrl}
                .idleSourceLabel=${this.positioningPreview || this._snapshotOnly ? this.localize("preview.snapshot") : undefined}
                .posterPriority=${this.active}
                .selected=${this._session.selected}
                .sessionRevision=${this._session.revision}
                .sourceIntroductionRevision=${this._session.sourceIntroductionRevision}
                .recordingSupported=${this.recordingSupported && !this._recording.active}
                .recordingActive=${this.recordingActive}
                .recordingPending=${this.recordingPending}
                .recordingAvailable=${this.recordingAvailable}
                .suspendPending=${this._runtime.pending}
                .suspendSupported=${runtime?.supported === true}
                .transport=${this._session.transport}
                .sourceStatusEnabled=${this.sourceStatusEnabled}
                .streamSelection=${this.liveStreamSelection}
                .webRtcMedia=${this._session.webRtcVideo}
                .webRtcStream=${this._session.webRtcStream}
                .zoomKey=${this.entityId}
                .onActiveVideoChanged=${this._handleActiveVideoChanged}
                @camera-media-dimensions=${this._handleMediaDimensions}
                @camera-mute-toggle=${this._handleMuteToggle}
                @${recordingToggleEvent}=${this._handleRecordingToggle}
                @camera-suspend-toggle=${this._handleSuspendToggle}
                @camera-toast-request=${this._handleToastRequest}
                @camera-webrtc-decoded=${this._session.onWebRtcDecoded}
                @camera-webrtc-presented=${this._session.handleWebRtcPresented}
              ></${presentationTag}>
        ${this._recording.element}
      ${this._recording.renderLoading()}
      ${this._recording.active ? staticHtml`<${toastRegionTag} .notices=${this._toasts.notices}></${toastRegionTag}>` : null}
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
          @pointerenter=${this._handleResizePointerEnter}
          @pointerleave=${this._handleResizePointerLeave}
          @pointerdown=${this._stageResize.handlePointerDown}
          @pointermove=${this._stageResize.handlePointerMove}
          @pointerup=${this._stageResize.handlePointerUp}
          @pointercancel=${this._stageResize.handlePointerCancel}
          @lostpointercapture=${this._stageResize.handleLostPointerCapture}
          @keydown=${this._stageResize.handleKeyDown}
        >
          ${renderIcon("chevronDown")}
        </button>
        <${recordingDialogTag} .active=${this._recordingDialogActive} .currentRecording=${this.recordingActive}
          .pending=${this.recordingPending} .localize=${this.localize} .locale=${this.api?.locale} .timers=${this.recordingTimers}
          @${recordingConfirmEvent}=${this._confirmRecording} @${recordingCancelEvent}=${this._cancelRecording}></${recordingDialogTag}>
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
      this._groupPresentationScale ?? this._stageResize.mediaPresentationScale,
    );
    this._recording.element?.setBasePresentationScale(
      this._groupPresentationScale ?? this._stageResize.mediaPresentationScale,
    );
    this._audio.syncMediaState();
    this._publishCameraSession();
    this.dispatchEvent(
      new CustomEvent(CAMERA_VIEW_SESSION_CHANGE_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  }

  public disconnectedCallback(): void {
    this._handleResizePointerLeave();
    this._publishedContext?.clear(this);
    this._publishedContext = undefined;
    this.cameraSession?.clear(this);
    super.disconnectedCallback();
  }

  private readonly _handleResizePointerEnter = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._releaseResizeOverlayHold ??= this._presentation?.holdOverlay();
  };

  private readonly _handleResizePointerLeave = (): void => {
    this._releaseResizeOverlayHold?.();
    this._releaseResizeOverlayHold = undefined;
  };

  private _publishCameraSession(): void {
    if (this._publishedContext !== this.cameraSession) {
      this._publishedContext?.clear(this);
      this._publishedContext = this.cameraSession;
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
      recordedPlayback: this._recording.active,
      overlayVisible: this.overlayVisible,
      overlayOwner: this,
      getViewportRect: () => this.getBoundingClientRect(),
      holdOverlay: () => this._presentation?.holdOverlay() ?? (() => undefined),
      retainIncomingAudio: () => this._session.retainIncomingAudio(),
      revealOverlay: () => this._presentation?.revealOverlay(),
      setMuted: (muted) => this._audio.setUserMuted(muted),
      setTalkAudioActive: (active) => this._audio.setTalkAudioActive(active),
      zoomDisplay: (direction) =>
        this._recording.element
          ? this._recording.element.zoomDisplay(direction)
          : this._presentation?.zoomDisplay(direction),
    });
  }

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
      recordedPlayback: this._recording.active,
      overlayVisible: this.overlayVisible,
      overlayOwner: this,
      getViewportRect: () => this.getBoundingClientRect(),
      holdOverlay: () => this._presentation?.holdOverlay() ?? (() => undefined),
      retainIncomingAudio: () => this._session.retainIncomingAudio(),
      revealOverlay: () => this._presentation?.revealOverlay(),
      setMuted: (muted) => this._audio.setUserMuted(muted),
      setTalkAudioActive: (active) => this._audio.setTalkAudioActive(active),
      zoomDisplay: (direction) =>
        this._recording.element
          ? this._recording.element.zoomDisplay(direction)
          : this._presentation?.zoomDisplay(direction),
    };
  }

  public captureFrame(): Promise<Blob> {
    return (
      this._recording.element?.captureFrame() ??
      this._presentation?.captureFrame() ??
      Promise.reject(new Error("The live frame is not ready yet."))
    );
  }

  public get activeVideo(): HTMLVideoElement | undefined {
    return (
      this._recording.element?.activeVideo ?? this._presentation?.activeVideo
    );
  }

  public performControl(
    action: import("./controls-overlay").CameraControlAction,
  ): void {
    if (action === "recording") {
      if (!this._recording.active) this._handleRecordingToggle();
      return;
    }
    if (this._recording.element && action !== "suspend")
      this._recording.element.performControl(action);
    else this._presentation?.performControl(action);
  }

  public setMuted(muted: boolean): void {
    if (this._recording.element) this._recording.element.setMuted(muted);
    else this._audio.setUserMuted(muted);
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

  public get sourceStatus() {
    return this._presentation?.sourceStatus;
  }

  public get liveSource(): CameraLiveSource | undefined {
    const status = this.sourceStatus;
    if (!status || this._recording.active) return undefined;
    return { status, selection: this.liveStreamSelection };
  }

  public get liveStreamSelection() {
    return this.positioningPreview ? undefined : this._session.streamSelection;
  }
  public get recordingSupported(): boolean {
    return this._runtime.snapshot?.recording_supported === true;
  }
  public get recordingActive(): boolean {
    return this._runtime.snapshot?.recording === true;
  }
  public get recordingAvailable(): boolean {
    return this._runtime.snapshot?.recording_available === true;
  }
  public get recordingTimers() {
    const endsAt =
      this.recordingActive && this._runtime.snapshot?.recording_ends_at;
    return endsAt ? [{ endsAt }] : [];
  }
  public openRecordingDialog(): void {
    if (this.recordingActive) this._handleRecordingToggle();
  }
  public get recordingPending(): boolean {
    return this._runtime.recordingPending;
  }
  public async setRecording(
    recording: boolean,
    durationSeconds?: number,
  ): Promise<void> {
    if (
      !this.recordingSupported ||
      !this.recordingAvailable ||
      this.recordingPending
    )
      return;
    const entityId = this.entityId;
    try {
      await this._runtime.setRecording(recording, durationSeconds);
      if (entityId !== this.entityId) return;
      this._toasts.success(
        this.localize(
          recording ? "camera.recording_started" : "camera.recording_stopped",
        ),
        { key: "camera-recording" },
      );
    } catch {
      if (entityId !== this.entityId) return;
      this._toasts.error(this.localize("camera.recording_failed"), {
        key: "camera-recording",
      });
    }
  }
  private readonly _handleRecordingToggle = (): void => {
    if (
      !this.recordingSupported ||
      !this.recordingAvailable ||
      this.recordingPending
    )
      return;
    this._recordingDialogEntity = this.entityId;
    this._recordingDialogWasRecording = this.recordingActive;
    this._recordingDialogActive = true;
    this.requestUpdate();
  };

  private readonly _cancelRecording = (): void => {
    if (this.recordingPending) return;
    this._recordingDialogActive = false;
    this.requestUpdate();
  };
  private readonly _confirmRecording = (
    event: CustomEvent<CameraRecordingConfirmDetail>,
  ): void => {
    if (this.recordingPending) return;
    this._recordingDialogActive = false;
    this.requestUpdate();
    void this.setRecording(
      event.detail.recording,
      event.detail.durationSeconds,
    );
  };

  public get suspendPending(): boolean {
    return this._runtime.pending;
  }

  public get suspendSupported(): boolean {
    return this._runtime.snapshot?.supported === true;
  }

  public get suspended(): boolean {
    return this._runtime.snapshot?.suspended === true;
  }

  private readonly _handleActiveVideoChanged = (
    video: HTMLVideoElement | undefined,
  ): void => {
    this._audio.handleActiveVideoChanged(video);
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
      this._recording.element?.beginStageResizeReturn();
    } else if (interaction.phase === "update") {
      presentation?.updateStageResizeReturn(interaction.returnProgress);
      this._recording.element?.updateStageResizeReturn(
        interaction.returnProgress,
      );
    } else {
      presentation?.endStageResizeReturn();
      this._recording.element?.endStageResizeReturn();
      this._stageSizeEvents.end(this._stageResize.size);
    }
  }

  private _handleStageSizeChange(size: CameraStageSize): void {
    this._stageSizeEvents.update(size);
  }

  public get volume(): number {
    return this._audio.volume;
  }
  public get volumeControllable(): boolean {
    return this._audio.volumeControllable;
  }
  public setVolume(volume: number): void {
    this._audio.setUserVolume(volume);
  }
  private readonly _handleVolumeChange = (event: CustomEvent<number>): void => {
    event.stopPropagation();
    this.setVolume(event.detail);
  };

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

  /** Returns the rendered media stage rather than the carousel-slide host. */
  public getStageRect(): DOMRectReadOnly | undefined {
    return this.renderRoot
      .querySelector<HTMLElement>(".camera")
      ?.getBoundingClientRect();
  }

  static styles = [
    recordingLoadingStyles,
    stageResizeHandleStyles,
    cameraViewStyles,
  ];
}

if (!customElements.get(CAMERA_VIEW_TAG)) {
  customElements.define(CAMERA_VIEW_TAG, CameraView);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_VIEW_TAG]: CameraView;
  }
}
