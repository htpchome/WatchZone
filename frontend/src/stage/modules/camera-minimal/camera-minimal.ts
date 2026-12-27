import type { HomeAssistant } from "../../../core/home-assistant";
import { isSnapshotCamera } from "../../camera-presentation/snapshot-camera";
import { CameraElementsController } from "../../../ui/home-assistant-elements";
import { html, LitElement, nothing } from "lit";

import { CAMERA_MINIMAL_TAG } from "../../../core/constants";
import type {
  ActivityHighlightMode,
  CameraLiveMode,
  CameraSnapshotInterval,
  FrigateFallbackTransport,
  HomeAssistantActionConfig,
  LiveConnectionType,
  CameraActivitySensors,
  MinimalCameraMenuPosition,
} from "../../../core/config";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  dispatchHomeAssistantAction,
  type HomeAssistantActionGesture,
} from "../../../core/home-assistant-actions";
import {
  dispatchCameraNativeFullscreenChange,
  isMediaFullscreenActive,
  mediaFullscreenSupported,
  toggleMediaFullscreen,
} from "../../../core/fullscreen";
import {
  isPictureInPictureActive,
  pictureInPictureMethod,
  refreshNativePictureInPictureSuppression,
  suppressNativePictureInPicture,
  togglePictureInPicture,
} from "../../../core/picture-in-picture";
import {
  observeMediaElementAdvance,
  playMediaElement,
  setMediaElementMuted,
} from "../../../core/media-playback";
import { renderIcon } from "../../../ui/icons";
import "../../../ui/badge";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { CameraAudioController } from "../../camera-presentation/live/audio.controller";
import { CameraLiveSessionController } from "../../camera-presentation/live/session.controller";
import { canAttachLiveVideo } from "../../camera-presentation/live/video-attachment";
import {
  captureVideoFrame,
  downloadSnapshot,
} from "../../../ui/media-overlay/frame-capture";
import { mediaTransportLabel } from "../../camera-presentation/live/source-label";
import { renderLiveStreamPicker } from "../../../ui/live-stream-picker";
import { CameraSnapshotController } from "../../camera-presentation/snapshot.controller";
import { CameraActivityHighlightController } from "../../camera-presentation/activity-highlight.controller";
import { CameraRuntimeController } from "../../camera-presentation/runtime.controller";
import {
  renderCameraMissingPresentation,
  renderCameraSuspendedPresentation,
} from "../../camera-presentation/suspended-presentation";
import { cameraMinimalStyles } from "./camera-minimal.styles";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
} from "../../../ui/motion";
import { MinimalLiveDialogController } from "./minimal-live-dialog.controller";
import { MediaOverlayVisibilityController } from "../../../ui/media-overlay/visibility.controller";

interface MinimalCameraConfig {
  readonly activitySensors?: CameraActivitySensors;
  readonly connection: LiveConnectionType;
  readonly entityId: string;
  readonly homeAssistantElements?: unknown;
  readonly frigateFallback: FrigateFallbackTransport;
  readonly frigateStream?: string;
  readonly lowLatencyHls: boolean;
  readonly posterUrl?: string;
  readonly startUnmutedPcTablet: boolean;
  readonly startUnmutedPhone: boolean;
  readonly title: string;
}

const HOLD_DELAY_MS = 500;
const DOUBLE_TAP_DELAY_MS = 250;

export class CameraMinimalModule extends LitElement {
  public static properties = {
    positioningPreview: { attribute: false, type: Boolean },
    api: { attribute: false },
    hass: { attribute: false },
    available: { attribute: false, type: Boolean },
    camera: { attribute: false },
    doubleTapAction: { attribute: false },
    holdAction: { attribute: false },
    activityHighlightMode: { attribute: false },
    localize: { attribute: false },
    menuPosition: { attribute: false },
    liveMode: { attribute: false },
    snapshotInterval: { attribute: false },
    _snapshotRevision: { state: true },
    _visible: { state: true },
    showFullscreenButton: { attribute: false, type: Boolean },
    showMuteButton: { attribute: false, type: Boolean },
    showPictureInPictureButton: { attribute: false, type: Boolean },
    showSourceLabel: { attribute: false, type: Boolean },
    showSnapshotButton: { attribute: false, type: Boolean },
    tapAction: { attribute: false },
    _snapshotError: { state: true },
    _snapshotPending: { state: true },
  };

  private _snapshotRevision = 0;
  public positioningPreview = false;
  private _visible = true;
  private _visibilityObserver?: IntersectionObserver;
  private _snapshotTimer?: ReturnType<typeof setTimeout>;
  private readonly _snapshot = new CameraSnapshotController(this);
  private _activeVideo?: HTMLVideoElement;
  private _attachedWebRtcVideo?: HTMLVideoElement;
  private _webRtcAdvanceCleanup?: () => void;
  private _holdFired = false;
  private _holdTimer?: ReturnType<typeof setTimeout>;
  private readonly _menuVisibility = new MediaOverlayVisibilityController(
    this,
    { revealOnPointerDown: false },
  );
  private _menuTouch = false;
  private readonly _holdStreamPickerOverlay = () => this._menuVisibility.hold();
  private get _controlsExpanded(): boolean {
    return this.positioningPreview || this._menuVisibility.visible;
  }
  private _snapshotError?: string;
  private _snapshotPending = false;
  private _nativeFullscreenActive = false;
  private _tapTimer?: ReturnType<typeof setTimeout>;
  private readonly _audioControlMotion = new OwnedMotion();
  private readonly _volumeMotion = new OwnedMotion();
  private _renderedAudioExpanded?: boolean;
  private readonly _activity = new CameraActivityHighlightController(this);
  private readonly _runtime = new CameraRuntimeController(this);
  private readonly _dialog = new MinimalLiveDialogController(this, {
    getAspectRatio: () => this._dialogMediaAspectRatio(),
    getChromeHeight: () =>
      [".live-dialog-header", ".live-dialog-footer"].reduce(
        (height, selector) =>
          height +
          (this.renderRoot.querySelector<HTMLElement>(selector)?.offsetHeight ??
            0),
        0,
      ),
    getDialog: () =>
      this.renderRoot.querySelector<HTMLDialogElement>(".live-dialog"),
  });
  private readonly _audio: CameraAudioController = new CameraAudioController(
    this,
    {
      dismissToast: () => undefined,
      getAutoplayWarning: () => this.localize("camera.autoplay_blocked"),
      getMediaState: (): {
        fallback?: HTMLVideoElement;
        selected?: "fallback" | "webrtc";
        webRtc?: HTMLVideoElement;
      } => ({
        fallback: this._session.fallbackVideo,
        selected: this._session.selected,
        webRtc: this._session.webRtcVideo,
      }),
      showWarning: () => undefined,
    },
  );
  private readonly _session: CameraLiveSessionController =
    new CameraLiveSessionController(this, {
      getInitialMuted: (): boolean => this._audio.muted,
      onActiveVideoChanged: (video) => {
        for (const event of [
          "enterpictureinpicture",
          "leavepictureinpicture",
          "webkitbeginfullscreen",
          "webkitendfullscreen",
        ]) {
          this._activeVideo?.removeEventListener(
            event,
            this._handleMediaModeChange,
          );
        }
        this._activeVideo = video;
        suppressNativePictureInPicture(video);
        for (const event of [
          "enterpictureinpicture",
          "leavepictureinpicture",
          "webkitbeginfullscreen",
          "webkitendfullscreen",
        ]) {
          video?.addEventListener(event, this._handleMediaModeChange);
        }
        this._audio.handleActiveVideoChanged(video);
      },
    });

  public hass?: HomeAssistant;
  private readonly _elements = new CameraElementsController(this, () => ({
    localize: this.localize,
    settings: this.camera?.homeAssistantElements,
    hass: this.hass,
    active: this._visible,
    visible: this._menuVisibility.visible,
  }));
  public api?: HomeAssistantApi;
  public available = false;
  public camera?: MinimalCameraConfig;
  public activityHighlightMode: ActivityHighlightMode = "both";
  public liveMode: CameraLiveMode = "always";
  public snapshotInterval: CameraSnapshotInterval = 10;
  public localize: LocalizeFunction = englishLocalize;
  public menuPosition: MinimalCameraMenuPosition = "top_left";
  public showFullscreenButton = true;
  public showMuteButton = true;
  public showPictureInPictureButton = true;
  public showSourceLabel = true;
  public showSnapshotButton = true;
  public tapAction: HomeAssistantActionConfig = { action: "open-live-view" };
  public holdAction: HomeAssistantActionConfig = { action: "none" };
  public doubleTapAction: HomeAssistantActionConfig = { action: "none" };

  public connectedCallback(): void {
    super.connectedCallback();
    this._closeControlMenu();
    this._menuTouch = false;
    document.addEventListener("visibilitychange", this._visibilityChanged);
    if (typeof IntersectionObserver === "function") {
      this._visibilityObserver = new IntersectionObserver(([entry]) => {
        this._visible = entry?.isIntersecting ?? false;
      });
      this._visibilityObserver.observe(this);
    }
    document.addEventListener("fullscreenchange", this._handleFullscreenChange);
    document.addEventListener(
      "webkitfullscreenchange",
      this._handleFullscreenChange,
    );
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    const camera = this.camera;
    this._runtime.configure(
      this.positioningPreview ? undefined : this.api,
      camera?.entityId,
    );
    const runtime = this._runtime.snapshot;
    const blocked = runtime?.suspended || runtime?.disabled;
    this._activity.configure(
      this.api,
      camera?.entityId,
      this.activityHighlightMode,
      this.liveMode !== "always",
      camera?.activitySensors,
    );
    const live = this._liveRequested;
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
      !this.positioningPreview &&
        this.available &&
        live &&
        runtime !== undefined &&
        runtime.available !== false &&
        !blocked,
      camera?.connection,
      camera?.lowLatencyHls,
      camera?.frigateFallback,
      !blocked,
      false,
      camera?.frigateStream,
    );
    const visible =
      this._visible && document.visibilityState !== "hidden" && !blocked;
    const snapshots =
      !this.positioningPreview &&
      (this.liveMode !== "always" || this._snapshotOnly) &&
      visible &&
      (!live || !this._session.selected);
    this._snapshot.configure(
      camera?.entityId,
      camera?.posterUrl,
      snapshots,
      this._snapshotRevision,
      this._snapshotOnly ? { hass: this.hass } : undefined,
    );
    if (changed.has("snapshotInterval") || !snapshots) {
      clearTimeout(this._snapshotTimer);
      this._snapshotTimer = undefined;
    }
    if (snapshots && this._snapshotTimer === undefined) {
      this._snapshotTimer = setTimeout(() => {
        this._snapshotTimer = undefined;
        this._snapshotRevision++;
      }, this.snapshotInterval * 1000);
    }
  }

  protected render() {
    const selected = this._session.selected;
    const runtime = this._runtime.snapshot;
    const blocked = runtime?.suspended || runtime?.disabled;
    const showFullscreen =
      !blocked &&
      this.showFullscreenButton &&
      mediaFullscreenSupported(this._viewport ?? this, this._activeVideo);
    const showPictureInPicture =
      !blocked &&
      this.showPictureInPictureButton &&
      (this.positioningPreview ||
        pictureInPictureMethod(this._activeVideo) !== undefined);
    const controls = {
      snapshot: !blocked && this.showSnapshotButton,
      fullscreen: showFullscreen,
      mute: !blocked && this._liveRequested && this.showMuteButton,
      pictureInPicture: showPictureInPicture,
      source:
        !blocked &&
        this.showSourceLabel &&
        (this.positioningPreview || !this._liveRequested)
          ? this.localize("preview.snapshot")
          : !blocked && this.showSourceLabel && this._session.transport
            ? mediaTransportLabel(
                this._session.transport,
                this._session.effectiveLowLatencyHls,
              )
            : !blocked && this.showSourceLabel && this._session.failed
              ? this.localize("editor.frigate_stream")
              : undefined,
    };
    const videoAspectRatio =
      this._activeVideo?.videoWidth && this._activeVideo.videoHeight
        ? this._activeVideo.videoWidth / this._activeVideo.videoHeight
        : undefined;
    const poster =
      this._snapshot.poster ??
      (this.liveMode === "always" &&
      !(this._snapshotOnly && this.hass?.fetchWithAuth)
        ? this.camera?.posterUrl
        : undefined);
    return html`<div
        class=${`viewport${this._activity.classification ? ` activity-${this._activity.classification}` : ""}`}
        @pointerleave=${this._menuVisibility.handlePointerLeave}
      >
        ${this._dialog.openState ? nothing : this._elements.render()}
        <div class="media">
          ${!selected && !blocked && this._runtime.snapshot?.missing ? renderCameraMissingPresentation(this.localize) : nothing}
          ${
            blocked
              ? renderCameraSuspendedPresentation(
                  this.localize,
                  runtime?.disabled,
                )
              : !selected
                ? poster
                  ? html`<img src=${poster} alt="" />`
                  : html`<div class="placeholder" aria-hidden="true">
                      ${renderIcon("camera")}
                    </div>`
                : nothing
          }
          ${
            blocked
              ? nothing
              : html`<div
                    class="video-host fallback"
                    ?hidden=${selected !== "fallback"}
                  ></div>
                  <div
                    class=${`video-host webrtc${selected === "webrtc" ? " selected" : ""}`}
                  ></div>`
          }
        </div>
        ${
          blocked
            ? nothing
            : html`<button
                  class="interaction-surface"
                  type="button"
                  aria-label=${
                    this.camera?.title ||
                    this.camera?.entityId ||
                    this.localize("camera.live")
                  }
                  @pointerdown=${this._handlePointerDown}
                  @pointerup=${this._handlePointerUp}
                  @pointercancel=${this._cancelHold}
                  @dblclick=${this._handleDoubleTap}
                  @click=${this._handleClick}
                ></button>
                ${
                  !this._dialog.openState
                    ? this._renderControlMenu(controls)
                    : nothing
                }`
        }
      </div>
      <dialog
        class="live-dialog"
        aria-label=${this.camera?.title || this.localize("camera.live")}
        @cancel=${this._dialog.close}
        @close=${this._dialog.handleClosed}
        @click=${this._dialog.handleBackdropClick}
      >
        <header
          class="live-dialog-header"
          @pointerdown=${this._dialog.startDrag}
          @pointermove=${this._dialog.moveDrag}
          @pointerup=${this._dialog.endDrag}
          @pointercancel=${this._dialog.endDrag}
        >
          <button
            class="dialog-close"
            type="button"
            aria-label=${this.localize("camera.close_live_view")}
            @pointerdown=${this._stopControlEvent}
            @click=${this._dialog.close}
          >
            <ha-icon icon="mdi:close"></ha-icon>
          </button>
          <span>${this.camera?.title || this.camera?.entityId}</span>
        </header>
        <div
          class=${`live-dialog-media${this._activity.classification ? ` activity-${this._activity.classification}` : ""}`}
          @pointerleave=${this._menuVisibility.handlePointerLeave}
          style=${
            videoAspectRatio
              ? `--wzc-minimal-live-dialog-aspect-ratio: ${videoAspectRatio}`
              : nothing
          }
        >
          ${this._dialog.openState ? this._elements.render() : nothing}
          ${
            blocked
              ? renderCameraSuspendedPresentation(
                  this.localize,
                  runtime?.disabled,
                )
              : html`<div class="dialog-video-host fallback"></div>
                  <div
                    class=${`dialog-video-host webrtc${selected === "webrtc" ? " selected" : ""}`}
                  ></div>
                  ${this._renderControlMenu(controls)}`
          }
        </div>
        <footer class="live-dialog-footer">
          <span class="snapshot-status" role="status" aria-live="polite">
            ${
              this._snapshotError ??
              (this._snapshotPending
                ? this.localize("camera.saving_snapshot")
                : nothing)
            }
          </span>
          <ha-button
            appearance="accent"
            variant="brand"
            size="m"
            type="button"
            .disabled=${this._snapshotPending || !this._activeVideo}
            @click=${this._downloadLiveSnapshot}
          >
            ${this.localize("media_player.download_snapshot")}
          </ha-button>
        </footer>
        <button
          class="resize-handle"
          type="button"
          aria-label=${this.localize("media_player.resize")}
          @pointerdown=${this._dialog.startResize}
          @pointermove=${this._dialog.moveResize}
          @pointerup=${this._dialog.endResize}
          @pointercancel=${this._dialog.endResize}
          @lostpointercapture=${this._dialog.endResize}
          @keydown=${this._dialog.handleResizeKey}
        >
          ${renderIcon("resizeGrip")}
        </button>
      </dialog>`;
  }

  protected updated(): void {
    this._dialog.sync();
    this._attachMedia();
    this._audio.syncMediaState();
    const audioControl =
      this.renderRoot.querySelector<HTMLElement>(".audio-control") ?? undefined;
    const volume =
      this.renderRoot.querySelector<HTMLElement>(".volume-slider") ?? undefined;
    const expanded = audioControl?.classList.contains("expanded") ?? false;
    if (
      audioControl &&
      volume &&
      this._renderedAudioExpanded !== undefined &&
      this._renderedAudioExpanded !== expanded
    ) {
      this._audioControlMotion.start(
        audioControl,
        {
          inlineSize: expanded
            ? "calc(var(--wzc-control-size) + 5rem)"
            : "var(--wzc-control-size)",
        },
        { duration: motionDurations.overlay, ease: motionEasings.standard },
      );
      this._volumeMotion.start(
        volume,
        { opacity: expanded ? 1 : 0 },
        { duration: motionDurations.overlay, ease: motionEasings.standard },
      );
    }
    this._renderedAudioExpanded = expanded;
  }

  public disconnectedCallback(): void {
    clearTimeout(this._snapshotTimer);
    this._snapshotTimer = undefined;
    this._visibilityObserver?.disconnect();
    this._visibilityObserver = undefined;
    document.removeEventListener("visibilitychange", this._visibilityChanged);
    this._audioControlMotion.cancel();
    this._volumeMotion.cancel();
    this._cancelHold();
    this._closeControlMenu();
    if (this._tapTimer !== undefined) clearTimeout(this._tapTimer);
    this._detachWebRtcVideo();
    document.removeEventListener(
      "fullscreenchange",
      this._handleFullscreenChange,
    );
    document.removeEventListener(
      "webkitfullscreenchange",
      this._handleFullscreenChange,
    );
    super.disconnectedCallback();
  }

  private get _snapshotOnly(): boolean {
    return isSnapshotCamera(
      this.hass,
      this.camera?.entityId,
      this.camera?.connection,
    );
  }

  private get _liveRequested(): boolean {
    return (
      !this._snapshotOnly &&
      (this._dialog.openState ||
        isPictureInPictureActive(this._activeVideo) ||
        this._nativeFullscreenActive ||
        this._activity.hasActivity(this.liveMode))
    );
  }

  private readonly _visibilityChanged = (): void => {
    this.requestUpdate();
  };

  private get _viewport(): HTMLElement | undefined {
    return (
      this.renderRoot.querySelector<HTMLElement>(
        this._dialog.openState ? ".live-dialog-media" : ".viewport",
      ) ?? undefined
    );
  }

  private _attachMedia(force = false): void {
    const fallback = this._session.fallbackVideo;
    const fallbackHost = this.renderRoot.querySelector<HTMLElement>(
      this._dialog.openState
        ? ".dialog-video-host.fallback"
        : ".video-host.fallback",
    );
    if (
      fallback &&
      fallbackHost &&
      (force || fallback.parentElement !== fallbackHost) &&
      canAttachLiveVideo(fallback, fallbackHost)
    ) {
      fallback.autoplay = true;
      fallback.playsInline = true;
      setMediaElementMuted(fallback, this._audio.muted);
      fallbackHost.append(fallback);
      refreshNativePictureInPictureSuppression(fallback);
      void playMediaElement(fallback).catch(() => undefined);
    }

    const webRtc = this._session.webRtcVideo;
    if (this._attachedWebRtcVideo !== webRtc) {
      this._detachWebRtcVideo();
      this._attachedWebRtcVideo = webRtc;
    }
    const webRtcHost = this.renderRoot.querySelector<HTMLElement>(
      this._dialog.openState
        ? ".dialog-video-host.webrtc"
        : ".video-host.webrtc",
    );
    if (
      webRtc &&
      webRtcHost &&
      (force || webRtc.parentElement !== webRtcHost) &&
      canAttachLiveVideo(webRtc, webRtcHost)
    ) {
      webRtc.autoplay = true;
      webRtc.playsInline = true;
      setMediaElementMuted(webRtc, this._audio.muted);
      webRtcHost.append(webRtc);
      refreshNativePictureInPictureSuppression(webRtc);
      void playMediaElement(webRtc).catch(() => undefined);
    }
    if (webRtc && this._session.webRtcStream && !this._webRtcAdvanceCleanup) {
      this._webRtcAdvanceCleanup = observeMediaElementAdvance(
        webRtc,
        () => {
          this._webRtcAdvanceCleanup = undefined;
          if (webRtc === this._session.webRtcVideo) {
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
    this._attachedWebRtcVideo = undefined;
  }

  private readonly _handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this._holdFired = false;
    this._cancelHold();
    this._holdTimer = setTimeout(() => {
      this._holdTimer = undefined;
      this._holdFired = true;
      this._perform(this.holdAction, "hold");
    }, HOLD_DELAY_MS);
  };

  private readonly _handlePointerUp = (): void => this._cancelHold();

  private readonly _cancelHold = (): void => {
    if (this._holdTimer !== undefined) clearTimeout(this._holdTimer);
    this._holdTimer = undefined;
  };

  private readonly _handleClick = (): void => {
    if (this._holdFired) {
      this._holdFired = false;
      return;
    }
    if (this._tapTimer !== undefined) {
      clearTimeout(this._tapTimer);
      this._tapTimer = undefined;
      this._perform(this.doubleTapAction, "double_tap");
      return;
    }
    this._tapTimer = setTimeout(() => {
      this._tapTimer = undefined;
      this._perform(this.tapAction, "tap");
    }, DOUBLE_TAP_DELAY_MS);
  };

  private readonly _handleDoubleTap = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private _perform(
    config: HomeAssistantActionConfig,
    gesture: HomeAssistantActionGesture,
  ): void {
    if (!this.camera || config.action === "none") return;
    if (config.action === "open-live-view") {
      this._openLiveDialog();
      return;
    }
    dispatchHomeAssistantAction(this, config, this.camera.entityId, gesture);
  }

  private readonly _stopControlEvent = (event: Event): void => {
    event.stopPropagation();
    if (event instanceof PointerEvent) {
      this._menuTouch = event.pointerType === "touch";
      if (this._menuTouch && this._controlsExpanded)
        this._menuVisibility.revealFromTouch();
    }
  };

  private readonly _toggleMute = (event: Event): void => {
    event.stopPropagation();
    this._audio.toggleUserMute();
  };

  private readonly _setVolume = (event: Event): void => {
    event.stopPropagation();
    if (this._menuTouch) this._menuVisibility.revealFromTouch();
    const input = event.currentTarget as HTMLInputElement;
    const volume = Number(input.value);
    this._audio.setUserVolume(volume);
    input.style.setProperty(
      "--wzc-media-volume-progress",
      `${this._audio.volume * 100}%`,
    );
  };

  private readonly _downloadLiveSnapshot = async (
    event: Event,
  ): Promise<void> => {
    event.stopPropagation();
    if ((!this._activeVideo && !this._snapshot.poster) || this._snapshotPending)
      return;
    this._snapshotPending = true;
    this._snapshotError = undefined;
    try {
      downloadSnapshot(
        this._activeVideo
          ? await captureVideoFrame(this._activeVideo)
          : await (await fetch(this._snapshot.poster!)).blob(),
        this.camera?.entityId,
      );
    } catch {
      this._snapshotError = this.localize("camera.snapshot_failed");
    } finally {
      this._snapshotPending = false;
    }
  };

  private _renderControlMenu(controls: {
    readonly snapshot: boolean;
    readonly fullscreen: boolean;
    readonly mute: boolean;
    readonly pictureInPicture: boolean;
    readonly source?: string;
  }) {
    const streamSelection =
      this._controlsExpanded && !this.positioningPreview
        ? this._session.streamSelection
        : undefined;
    if (
      !controls.snapshot &&
      !controls.fullscreen &&
      !controls.mute &&
      !controls.pictureInPicture &&
      !controls.source
    ) {
      return nothing;
    }
    return html`<div
      class=${`control-menu ${this.menuPosition === "top_right" ? "right" : "left"}`}
    >
      <button
        class="control-button round menu-toggle"
        type="button"
        aria-label=${this.localize("camera.controls")}
        aria-expanded=${String(this._controlsExpanded)}
        @pointerdown=${this._stopControlEvent}
        @click=${this._toggleControlMenu}
      >
        ${renderIcon("menu")}
      </button>
      <div class="controls" ?hidden=${!this._controlsExpanded}>
        ${
          controls.snapshot
            ? html`<button
                class="control-button round snapshot-control"
                type="button"
                aria-label=${this.localize("camera.take_snapshot")}
                title=${this._snapshotError ?? this.localize("camera.take_snapshot")}
                ?disabled=${this._snapshotPending || (!this._activeVideo && !this._snapshot.poster)}
                @pointerdown=${this._stopControlEvent}
                @click=${this._downloadLiveSnapshot}
              >
                ${renderIcon("takeSnapshot")}
              </button>`
            : nothing
        }
        ${
          controls.fullscreen
            ? html`<button
                class="control-button round"
                type="button"
                aria-label=${this.localize(
                  isMediaFullscreenActive(this._activeVideo)
                    ? "media_player.exit_fullscreen"
                    : "media_player.enter_fullscreen",
                )}
                @pointerdown=${this._stopControlEvent}
                @click=${this._toggleFullscreen}
              >
                ${renderIcon(
                  isMediaFullscreenActive(this._activeVideo)
                    ? "fullscreenExit"
                    : "fullscreen",
                )}
              </button>`
            : nothing
        }
        ${
          controls.pictureInPicture
            ? html`<button
                class="control-button round"
                type="button"
                aria-label=${this.localize(
                  isPictureInPictureActive(this._activeVideo)
                    ? "media_player.exit_pip"
                    : "media_player.enter_pip",
                )}
                @pointerdown=${this._stopControlEvent}
                @click=${this._togglePictureInPicture}
              >
                ${renderIcon("pipPopOut")}
              </button>`
            : nothing
        }
        ${
          controls.mute
            ? html`<div
                class=${`audio-control${this._audio.muted ? "" : " expanded"}`}
              >
                <button
                  class="control-button volume-toggle"
                  type="button"
                  aria-label=${
                    this._audio.muted
                      ? this.localize("camera.unmute")
                      : this.localize("camera.mute")
                  }
                  @pointerdown=${this._stopControlEvent}
                  @click=${this._toggleMute}
                >
                  ${renderIcon(this._audio.muted ? "volumeOff" : "volumeOn")}
                </button>
                <input
                  class="volume-slider"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  .value=${String(this._audio.volume)}
                  style=${`--wzc-media-volume-progress: ${this._audio.volume * 100}%`}
                  aria-label=${this.localize("camera.volume")}
                  aria-hidden=${String(this._audio.muted)}
                  tabindex=${this._audio.muted ? "-1" : "0"}
                  @pointerdown=${this._stopControlEvent}
                  @click=${this._stopControlEvent}
                  @input=${this._setVolume}
                />
              </div>`
            : nothing
        }
        ${
          controls.source
            ? html`<wzc-badge
                class="source-control source-indicator"
                role=${streamSelection ? nothing : "status"}
                shape="pill"
                size="small"
                variant="neutral"
                >${
                  streamSelection
                    ? renderLiveStreamPicker(
                        controls.source,
                        streamSelection,
                        this.localize,
                        this._holdStreamPickerOverlay,
                      )
                    : controls.source
                }</wzc-badge
              >`
            : nothing
        }
      </div>
    </div>`;
  }

  private readonly _toggleControlMenu = (event: Event): void => {
    event.stopPropagation();
    if (this._controlsExpanded) {
      this._closeControlMenu();
      return;
    }
    if (this._menuTouch) this._menuVisibility.revealFromTouch();
    else {
      this._menuVisibility.handlePointerEnter(event as PointerEvent);
      this._menuVisibility.reveal();
    }
  };

  private _closeControlMenu(): void {
    this._menuVisibility.hide();
  }

  private _openLiveDialog(): void {
    if (this._runtime.snapshot?.suspended || this._runtime.snapshot?.disabled)
      return;
    this._dialog.open();
  }

  private _dialogMediaAspectRatio(): number {
    return this._activeVideo?.videoWidth && this._activeVideo.videoHeight
      ? this._activeVideo.videoWidth / this._activeVideo.videoHeight
      : 16 / 9;
  }

  private readonly _toggleFullscreen = (event: Event): void => {
    event.stopPropagation();
    void toggleMediaFullscreen(this._viewport, this._activeVideo).catch(
      () => undefined,
    );
  };

  private readonly _togglePictureInPicture = (event: Event): void => {
    event.stopPropagation();
    const video = this._activeVideo;
    if (!video) return;
    void togglePictureInPicture(video)
      .then(() => this.requestUpdate())
      .catch(() => undefined);
  };

  private readonly _handleMediaModeChange = (event: Event): void => {
    this._syncNativeFullscreenState(
      event.type === "webkitbeginfullscreen"
        ? true
        : event.type === "webkitendfullscreen"
          ? false
          : undefined,
    );
    this.requestUpdate();
  };

  private readonly _handleFullscreenChange = (): void => {
    this._syncNativeFullscreenState();
    this.requestUpdate();
  };

  private _syncNativeFullscreenState(forced?: boolean): void {
    const active = forced ?? isMediaFullscreenActive(this._activeVideo);
    if (active === this._nativeFullscreenActive) return;
    const exited = this._nativeFullscreenActive && !active;
    this._nativeFullscreenActive = active;
    if (exited) this._attachMedia(true);
    dispatchCameraNativeFullscreenChange(this, active);
  }

  static styles = cameraMinimalStyles;
}

if (!customElements.get(CAMERA_MINIMAL_TAG)) {
  customElements.define(CAMERA_MINIMAL_TAG, CameraMinimalModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_MINIMAL_TAG]: CameraMinimalModule;
  }
}
