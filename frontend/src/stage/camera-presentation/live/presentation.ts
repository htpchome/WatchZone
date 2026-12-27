import type { CameraRuntimeSnapshot } from "../../../api/camera-runtime";
import { CameraElementsController } from "../../../ui/home-assistant-elements";
import type { HomeAssistant } from "../../../core/home-assistant";
import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_SURFACE_ACTIVATION_EVENT,
  CAMERA_CONTROLS_TAG,
  CAMERA_RECORDING_TOGGLE_EVENT,
  CAMERA_GESTURE_LOCK_EVENT,
  CAMERA_LIVE_PRESENTATION_TAG,
  CAMERA_OVERLAY_VISIBILITY_EVENT,
  MEDIA_OVERLAY_INTERACTION_EVENT,
  TOAST_REGION_TAG,
} from "../../../core/constants";
import {
  observeMediaElementAdvance,
  playMediaElement,
  setMediaElementMuted,
} from "../../../core/media-playback";
import type { CameraSessionContext } from "../../camera-session-context";
import type { MediaTransport } from "../../../core/media-session-manager";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import { PresentationLayerController } from "../../../ui/presentation-layer.controller";
import { DeviceProfileController } from "../../../core/device-profile";
import type { ToastNotice, ToastSeverity } from "../../../ui/toast/manager";
import "../../../ui/badge";
import {
  CAMERA_COMPANION_FULLSCREEN_TOGGLE_EVENT,
  type CameraControlAction,
  type CameraControlEventDetail,
} from "../controls-overlay";
import {
  MediaSourceStatusController,
  type MediaSourceStatus,
} from "../../../ui/media-source-status.controller";
import { mediaSourceStatusStyles } from "../../../ui/media-source-status.styles";
import { cameraLiveViewStyles } from "../live-view.styles";
import {
  isPictureInPictureActive,
  refreshNativePictureInPictureSuppression,
  suppressNativePictureInPicture,
} from "../../../core/picture-in-picture";
import { ZoomController } from "../../../ui/zoom";
import { MediaOverlayVisibilityController } from "../../../ui/media-overlay/visibility.controller";
import type { PresentedSource } from "./session.controller";
import {
  MediaBackdropController,
  mediaBackdrop,
} from "../../../ui/media-overlay/backdrop.controller";
import { CameraLiveControlController } from "./control.controller";
import { captureVideoFrame } from "../../../ui/media-overlay/frame-capture";
import { mediaTransportLabel } from "./source-label";
import { canAttachLiveVideo, LiveVideoAttachment } from "./video-attachment";
import type { LiveStreamSelection } from "../../../ui/live-stream-picker";
import {
  renderCameraMissingPresentation,
  renderCameraSuspendedPresentation,
} from "../suspended-presentation";

interface MediaDimensions {
  readonly height: number;
  readonly width: number;
}

export type CameraMediaDimensionsDetail = MediaDimensions;

export interface CameraToastRequestDetail {
  readonly key: string;
  readonly message: string;
  readonly severity: ToastSeverity;
}

export interface CameraGestureLockDetail {
  readonly key?: string;
  readonly locked: boolean;
}

export interface CameraOverlayVisibilityDetail {
  readonly key: string;
  readonly visible: boolean;
}

const controlsTag = unsafeStatic(CAMERA_CONTROLS_TAG);
const mediaOverlayInteractionEvent = unsafeStatic(
  MEDIA_OVERLAY_INTERACTION_EVENT,
);
const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);

/** Renders one camera's live presentation and owns browser presentation APIs. */
export class CameraLivePresentation extends LitElement {
  private readonly _elements = new CameraElementsController(this, () => ({
    localize: this.localize,
    settings: this.homeAssistantElements,
    hass: this.hass,
    active: this.active,
    visible: this.externalOverlayVisible || this._overlay.visible,
  }));
  public hass?: HomeAssistant;
  public homeAssistantElements?: unknown;
  public static properties = {
    getFullscreenContainer: { attribute: false },
    hass: { attribute: false },
    homeAssistantElements: { attribute: false },
    cameraSession: { attribute: false },
    active: { attribute: false, type: Boolean },
    runtime: { attribute: false },
    available: { attribute: false, type: Boolean },
    controlsEnabled: { attribute: false, type: Boolean },
    positioningPreview: { attribute: false, type: Boolean },
    blurredBackdrop: { attribute: false, type: Boolean },
    stillBackdrop: { attribute: false, type: Boolean },
    displayZoomEnabled: { attribute: false, type: Boolean },
    externalOverlayVisible: { attribute: false, type: Boolean },
    idleSourceLabel: { attribute: false },
    sourceStatusEnabled: { attribute: false, type: Boolean },
    streamSelection: { attribute: false },
    failed: { attribute: false, type: Boolean },
    fallbackVideo: { attribute: false },
    acquireFallbackVideoOutput: { attribute: false },
    onActiveVideoChanged: { attribute: false },
    lowLatencyHls: { attribute: false, type: Boolean },
    localize: { attribute: false },
    muted: { attribute: false, type: Boolean },
    volume: { attribute: false },
    volumeControllable: { attribute: false },
    notices: { attribute: false },
    overlayInteractionEnabled: { attribute: false, type: Boolean },
    posterUrl: { attribute: false },
    posterPriority: { attribute: false, type: Boolean },
    selected: { attribute: false },
    sessionRevision: { attribute: false, type: Number },
    sourceIntroductionRevision: { attribute: false, type: Number },
    recordingSupported: { attribute: false, type: Boolean },
    recordingActive: { attribute: false, type: Boolean },
    recordingPending: { attribute: false, type: Boolean },
    recordingAvailable: { attribute: false, type: Boolean },
    suspendPending: { attribute: false, type: Boolean },
    suspendSupported: { attribute: false, type: Boolean },
    transport: { attribute: false },
    webRtcMedia: { attribute: false },
    webRtcStream: { attribute: false },
    zoomKey: { attribute: false },
  };

  public getFullscreenContainer?: (
    prepare?: boolean,
  ) => HTMLElement | undefined;

  public cameraSession?: CameraSessionContext;
  public onCompanionFullscreenChanged?: () => void;

  public get companionFullscreen(): boolean {
    return Boolean(this._expandedViewport);
  }

  private _expandedViewport?: HTMLElement;
  private _fullscreenOrientation?: MediaQueryList;
  private readonly _fullscreenLayer = new PresentationLayerController(
    this,
    () => this._syncFullscreenFit(),
  );

  private _activeVideo?: HTMLVideoElement;
  private _attachedWebRtcVideo?: HTMLVideoElement;
  private readonly _webRtcAttachment = new LiveVideoAttachment();
  private readonly _fallbackAttachment = new LiveVideoAttachment();
  private _attachedFallbackVideo?: HTMLVideoElement;
  private _disconnectGeneration = 0;
  private _posterDimensions?: MediaDimensions;
  private _posterFailed = false;
  private _presentedSourceIntroductionRevision = 0;
  private _reportedGestureLocked = false;
  private _webRtcAdvanceCleanup?: () => void;
  private readonly _backdrop = new MediaBackdropController();
  private readonly _sourceStatus = new MediaSourceStatusController(this);
  private readonly _deviceProfile = new DeviceProfileController(this);
  private readonly _overlay = new MediaOverlayVisibilityController(this, {
    dismissOnOutsidePointer: true,
    revealOnPointerDown: false,
    onVisibilityChange: (visible) => this._emitOverlayVisibility(visible),
  });
  private readonly _zoom = new ZoomController(this, {
    deferSingleActivation: true,
    onActivation: (input, doubleActivation) => {
      if (!this.overlayInteractionEnabled) {
        this.dispatchEvent(
          new CustomEvent(CAMERA_SURFACE_ACTIVATION_EVENT, {
            bubbles: true,
            composed: true,
            detail: { input, doubleActivation },
          }),
        );
        return;
      }
      if (doubleActivation) this._overlay.dismissFromSurface();
      else this._overlay.toggleFromSurface(input);
    },
    onTouchInteraction: () => {
      if (this.overlayInteractionEnabled)
        this._overlay.revealFromTouchGesture();
    },
  });
  private readonly _controls = new CameraLiveControlController(this, {
    captureFrame: () => this.captureFrame(),
    getFullscreenTarget: (prepare) =>
      this.getFullscreenContainer?.(prepare) ??
      this.renderRoot.querySelector<HTMLElement>(".viewport") ??
      undefined,
    getLocalize: () => this.localize,
    getSnapshotKey: () => this.zoomKey,
    onFullscreenExit: () => this._restoreActiveVideoAfterFullscreen(),
    onMuteToggle: () =>
      this.dispatchEvent(
        new CustomEvent("camera-mute-toggle", {
          bubbles: true,
          composed: true,
        }),
      ),
    onSuspendToggle: () =>
      this.dispatchEvent(
        new CustomEvent("camera-suspend-toggle", {
          bubbles: true,
          composed: true,
        }),
      ),
    requestToast: (severity, message, key) =>
      this._requestToast(severity, message, key),
  });

  public active = true;
  public available = false;
  public controlsEnabled = true;
  public positioningPreview = false;
  public blurredBackdrop = false;
  public stillBackdrop = false;
  public displayZoomEnabled = true;
  public externalOverlayVisible = false;
  public idleSourceLabel?: string;
  public sourceStatusEnabled = true;
  public streamSelection?: LiveStreamSelection;
  public failed = false;
  public fallbackVideo?: HTMLVideoElement;
  public acquireFallbackVideoOutput?: (video: HTMLVideoElement) => void;
  public onActiveVideoChanged?: (video: HTMLVideoElement | undefined) => void;
  public lowLatencyHls = true;
  public localize: LocalizeFunction = englishLocalize;
  public muted = true;
  public volume = 1;
  public volumeControllable = false;
  public notices: readonly ToastNotice[] = [];
  public overlayInteractionEnabled = true;
  public posterUrl?: string;
  public posterPriority = false;
  public selected?: PresentedSource;
  public sessionRevision = 0;
  public sourceIntroductionRevision = 0;
  public recordingSupported = false;
  public recordingActive = false;
  public recordingPending = false;
  public recordingAvailable = false;
  public suspendPending = false;
  public suspendSupported = false;
  public runtime?: Pick<
    CameraRuntimeSnapshot,
    "missing" | "disabled" | "suspended"
  >;
  public transport?: MediaTransport;
  public webRtcMedia?: HTMLVideoElement;
  public webRtcStream?: MediaStream;
  public zoomKey?: string;

  public get webRtcVideo(): HTMLVideoElement | undefined {
    return this._attachedWebRtcVideo ?? this.webRtcMedia;
  }

  public get activeVideo(): HTMLVideoElement | undefined {
    const video = this._activeVideo;
    return video?.getRootNode() === this.renderRoot ? video : undefined;
  }

  public get snapshotPending(): boolean {
    return this._controls.snapshotPending;
  }

  public captureFrame(): Promise<Blob> {
    if (!this._activeVideo) {
      return Promise.reject(new Error("The live frame is not ready yet."));
    }
    return captureVideoFrame(this._activeVideo);
  }

  public performControl(action: CameraControlAction): void {
    if (action === "recording") {
      this.dispatchEvent(
        new CustomEvent(CAMERA_RECORDING_TOGGLE_EVENT, {
          bubbles: true,
          composed: true,
        }),
      );
    } else this._controls.perform(action);
  }

  public beginStageResizeReturn(): void {
    this._zoom.beginStageResizeReturn();
  }

  public updateStageResizeReturn(progress: number): void {
    this._zoom.updateStageResizeReturn(progress);
  }

  public endStageResizeReturn(): void {
    this._zoom.endStageResizeReturn();
    this._overlay.hide();
  }

  public setBasePresentationScale(scale: number): void {
    this._zoom.setBasePresentationScale(scale);
  }

  public revealOverlay(): void {
    this._overlay.reveal();
  }

  public readonly holdOverlay = (): (() => void) => this._overlay.hold();

  public zoomDisplay(direction: "in" | "out"): void {
    this._zoom.zoomBy(direction);
  }

  public connectedCallback(): void {
    this._disconnectGeneration += 1;
    super.connectedCallback();
    this._controls.setActiveVideo(this._activeVideo);
    document.addEventListener("visibilitychange", this._handleVisibilityChange);
  }

  private get _companionFullscreenSupported(): boolean {
    return (
      CLIENT_PROFILE.isCompanionApp &&
      (CLIENT_PROFILE.isIOS || CLIENT_PROFILE.isAndroid) &&
      CLIENT_PROFILE.isMobile &&
      this.overlayInteractionEnabled &&
      !this.positioningPreview &&
      "showPopover" in HTMLElement.prototype
    );
  }

  private readonly _toggleCompanionFullscreen = (
    event: CustomEvent<boolean>,
  ): void => {
    if (this._expandedViewport) {
      this._closeCompanionFullscreen();
      return;
    }
    if (!this.active || !this._companionFullscreenSupported) return;
    const viewport = this.renderRoot.querySelector<HTMLElement>(".viewport");
    if (!viewport) return;
    viewport.setAttribute("popover", "manual");
    viewport.showPopover();
    this._expandedViewport = viewport;
    this._fullscreenLayer.activate(viewport);
    this._fullscreenOrientation = window.matchMedia("(orientation: portrait)");
    this._fullscreenOrientation.addEventListener(
      "change",
      this._syncFullscreenFit,
    );
    document.addEventListener("keydown", this._handleFullscreenEscape, true);
    this._syncFullscreenFit();
    if (event.detail) this._overlay.revealFromTouch();
    else this._overlay.reveal();
    this.onCompanionFullscreenChanged?.();
    this.requestUpdate();
  };

  private readonly _handleFullscreenEscape = (event: KeyboardEvent): void => {
    if (
      event.key !== "Escape" ||
      event
        .composedPath()
        .some(
          (target) =>
            target instanceof HTMLElement &&
            target.matches('[role="menu"]:popover-open, ha-dropdown[open]'),
        )
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    this._closeCompanionFullscreen();
  };

  private readonly _syncFullscreenFit = (): void => {
    this._zoom.setFullscreenFit(
      this._expandedViewport
        ? this._fullscreenOrientation?.matches
          ? "cover"
          : "contain"
        : undefined,
    );
  };

  private _closeCompanionFullscreen(): void {
    const viewport = this._expandedViewport;
    if (!viewport) return;
    this._expandedViewport = undefined;
    this._fullscreenLayer.deactivate();
    this._fullscreenOrientation?.removeEventListener(
      "change",
      this._syncFullscreenFit,
    );
    this._fullscreenOrientation = undefined;
    document.removeEventListener("keydown", this._handleFullscreenEscape, true);
    if (viewport.matches(":popover-open")) viewport.hidePopover();
    viewport.removeAttribute("popover");
    this._syncFullscreenFit();
    this.onCompanionFullscreenChanged?.();
    this.requestUpdate();
  }

  public disconnectedCallback(): void {
    document.removeEventListener(
      "visibilitychange",
      this._handleVisibilityChange,
    );
    const generation = ++this._disconnectGeneration;
    // Preserve the decoded WebRTC frame across a synchronous DOM reparent.
    // A presentation that remains disconnected still detaches immediately
    // after the current task, so route changes retain no element-owned work.
    queueMicrotask(() => {
      if (this.isConnected || generation !== this._disconnectGeneration) return;
      this._closeCompanionFullscreen();
      this._cancelWebRtcAdvanceObserver();
      this._detachWebRtcVideo();
      this._webRtcAttachment.release();
      this._fallbackAttachment.release();
      this._attachedFallbackVideo = undefined;
      this._setActiveVideo(undefined);
      this._backdrop.attach();
    });
    super.disconnectedCallback();
  }

  private readonly _handleVisibilityChange = (): void => {
    if (document.visibilityState !== "visible" || !this._activeVideo) return;
    void playMediaElement(this._activeVideo).catch(() => undefined);
  };

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (
      this._expandedViewport &&
      (!this.active || !this._companionFullscreenSupported)
    )
      this._closeCompanionFullscreen();
    if (changed.has("active") || changed.has("displayZoomEnabled"))
      this._zoom.setActive(this.active && this.displayZoomEnabled);
    if (changed.has("posterUrl")) {
      this._posterDimensions = undefined;
      this._posterFailed = false;
    }
    if (
      (changed.has("sourceIntroductionRevision") || changed.has("active")) &&
      this.active &&
      this.sourceIntroductionRevision >
        this._presentedSourceIntroductionRevision
    ) {
      this._presentedSourceIntroductionRevision =
        this.sourceIntroductionRevision;
      this._overlay.revealSource();
    }
    if (changed.has("zoomKey")) this._zoom.configure(this.zoomKey);
    if (changed.has("runtime") && this._liveBlocked) this._zoom.resetZoom();
    if (changed.has("active") || changed.has("overlayInteractionEnabled")) {
      this._overlay.setActive(this.active && this.overlayInteractionEnabled);
    }
  }

  public get sourceStatus(): MediaSourceStatus | undefined {
    if (this.runtime?.missing) return undefined;
    const connecting =
      !this._liveBlocked && this.available && !this.failed && !this.selected;
    const resolved = !this._liveBlocked && this.selected && this.transport;
    const idle =
      !this._liveBlocked && !this.available && Boolean(this.idleSourceLabel);
    const canSwitch = !this._liveBlocked && this.failed && this.streamSelection;
    if (!connecting && !resolved && !idle && !canSwitch) return undefined;
    return {
      label:
        mediaTransportLabel(this.transport, this.lowLatencyHls) ??
        this.idleSourceLabel ??
        (canSwitch ? this.localize("editor.frigate_stream") : "HLS"),
      connecting,
      idle,
    };
  }
  private get _liveBlocked(): boolean {
    return Boolean(this.runtime?.suspended || this.runtime?.disabled);
  }

  protected render() {
    const sourceVisible =
      (this.failed && Boolean(this.streamSelection)) ||
      this.externalOverlayVisible ||
      this._overlay.sourceVisible ||
      this._overlay.visible;
    return staticHtml`
      <div
        class="viewport media-overlay-layout ${this._expandedViewport ? "swiper-no-swiping" : ""}"
        tabindex=${this.displayZoomEnabled ? "0" : nothing}
        aria-label=${
          this.displayZoomEnabled
            ? this.localize("camera.live_view_zoom", {
                percent: Math.round(this._zoom.scale * 100),
              })
            : nothing
        }
        aria-keyshortcuts=${
          this.displayZoomEnabled
            ? "Enter Space + - 0 Escape ArrowLeft ArrowRight ArrowUp ArrowDown"
            : nothing
        }
        @pointerenter=${this._handlePointerEnter}
        @pointerleave=${this._handlePointerLeave}
        @pointerdown=${this._handlePointerDown}
        @pointermove=${this._handlePointerMove}
        @pointerup=${this._handlePointerEnd}
        @pointercancel=${this._handlePointerEnd}
        @focusin=${this._handleFocusIn}
        @focusout=${this._handleFocusOut}
      >
        ${this.blurredBackdrop ? mediaBackdrop : nothing}
        <div class=${this.displayZoomEnabled ? "media-surface zoomable" : "media-surface"}>
          ${
            this._liveBlocked
              ? renderCameraSuspendedPresentation(
                  this.localize,
                  this.runtime?.disabled,
                )
              : html`${!this.selected ? this._renderFallback() : nothing}
                  <div
                    class=${
                      this.selected === "fallback"
                        ? "fallback-host"
                        : "fallback-host candidate"
                    }
                    ?hidden=${this.selected === "webrtc"}
                    aria-hidden=${this.selected === "fallback" ? "false" : "true"}
                  ></div>
                  <div class="webrtc-host"></div>`
          }
        </div>
        ${this._elements.render()}
        ${this.sourceStatusEnabled ? this._sourceStatus.render(this.sourceStatus, sourceVisible, this.localize, this.streamSelection, this.holdOverlay) : nothing}
        ${
          this.controlsEnabled &&
          !this.runtime?.disabled &&
          (this.selected || this.runtime?.suspended || this.cameraSession)
            ? staticHtml`<${controlsTag}
                class="player-tools swiper-no-swiping"
                .cameraSession=${this.cameraSession}
                .entityId=${this.zoomKey}
                .mediaAvailable=${this.positioningPreview || this.selected !== undefined}
                .visible=${this.runtime?.suspended || this.externalOverlayVisible || this._overlay.visible}
                .companionFullscreenActive=${this.companionFullscreen}
                .companionFullscreenSupported=${this._companionFullscreenSupported}
                .fullscreenActive=${this._controls.fullscreenActive}
                .fullscreenSupported=${this._controls.fullscreenSupported()}
                .muted=${this.muted}
                .volume=${this.volume}
                .volumeControllable=${this.volumeControllable}
                .holdOverlay=${this.holdOverlay}
                .localize=${this.localize}
                .pictureInPictureActive=${this._controls.pictureInPictureActive}
                .pictureInPictureSupported=${this._controls.pictureInPictureSupported(
                  this._selectedVideoForRender,
                )}
                .recordingSupported=${this.recordingSupported}
                .recordingActive=${this.recordingActive}
                .recordingPending=${this.recordingPending}
                .recordingAvailable=${this.recordingAvailable}
                .snapshotPending=${this._controls.snapshotPending}
                .suspendPending=${this.suspendPending}
                .suspendSupported=${this.suspendSupported}
                .suspended=${this.runtime?.suspended}
                @camera-control=${this._handleCameraControl}
                @${unsafeStatic(CAMERA_COMPANION_FULLSCREEN_TOGGLE_EVENT)}=${this._toggleCompanionFullscreen}
                @${mediaOverlayInteractionEvent}=${this._handleOverlayControlInteraction}
              ></${controlsTag}>`
            : nothing
        }
        <${toastRegionTag} .notices=${this.notices}></${toastRegionTag}>
      </div>
    `;
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    const viewport =
      this.renderRoot.querySelector<HTMLElement>(".viewport") ?? undefined;
    this._zoom.attach(
      this.displayZoomEnabled ? viewport : undefined,
      this.displayZoomEnabled
        ? (this.renderRoot.querySelector<HTMLElement>(".media-surface") ??
            undefined)
        : undefined,
    );
    this._overlay.attach(viewport);
    const gestureLocked = this._zoom.pannable;
    if (gestureLocked !== this._reportedGestureLocked) {
      this._reportedGestureLocked = gestureLocked;
      this.dispatchEvent(
        new CustomEvent<CameraGestureLockDetail>(CAMERA_GESTURE_LOCK_EVENT, {
          bubbles: true,
          composed: true,
          detail: { key: this.zoomKey, locked: gestureLocked },
        }),
      );
    }
    this._syncWebRtcVideo();
    const hlsHost =
      this.renderRoot.querySelector<HTMLElement>(".fallback-host");
    const fallback = this._fallbackAttachment.resolveElement(
      this.fallbackVideo,
      hlsHost,
      this.selected === "fallback",
      this.acquireFallbackVideoOutput,
    );
    this._attachedFallbackVideo = fallback;
    if (
      hlsHost &&
      fallback &&
      fallback.parentElement !== hlsHost &&
      !isPictureInPictureActive(fallback)
    ) {
      fallback.setAttribute("aria-label", this.localize("camera.live"));
      suppressNativePictureInPicture(fallback);
      setMediaElementMuted(fallback, this.muted);
      hlsHost.append(fallback);
      void playMediaElement(fallback).catch(() => undefined);
    }
    this._setActiveVideo(
      this.selected === "fallback"
        ? fallback
        : this.selected === "webrtc"
          ? this._attachedWebRtcVideo
          : undefined,
    );
    this._backdrop.attach(
      this.blurredBackdrop ? this.renderRoot : undefined,
      this._activeVideo ??
        this.renderRoot.querySelector<HTMLImageElement>(".poster") ??
        undefined,
      this.active && !this._liveBlocked,
      this.stillBackdrop,
    );
    if (changed.has("selected") && this.selected === "webrtc") {
      this.dispatchEvent(
        new CustomEvent("camera-webrtc-presented", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private readonly _handleOverlayControlInteraction = (): void => {
    this._overlay.reveal();
  };

  private readonly _handlePointerEnter = (event: PointerEvent): void => {
    if (this.overlayInteractionEnabled) this._overlay.handlePointerEnter(event);
  };

  private readonly _handlePointerLeave = (event: PointerEvent): void => {
    if (this.overlayInteractionEnabled) this._overlay.handlePointerLeave(event);
  };

  private readonly _handlePointerDown = (event: PointerEvent): void => {
    if (this.overlayInteractionEnabled) this._overlay.handlePointerDown(event);
  };

  private readonly _handlePointerMove = (event: PointerEvent): void => {
    if (this.overlayInteractionEnabled && !this._zoom.interacting)
      this._overlay.handlePointerMove(event);
  };

  private readonly _handlePointerEnd = (event: PointerEvent): void => {
    if (this.overlayInteractionEnabled) this._overlay.handlePointerEnd(event);
  };

  private readonly _handleFocusIn = (event: FocusEvent): void => {
    if (this.overlayInteractionEnabled) this._overlay.handleFocusIn(event);
  };

  private readonly _handleFocusOut = (event: FocusEvent): void => {
    if (this.overlayInteractionEnabled) this._overlay.handleFocusOut(event);
  };

  private _renderFallback() {
    return html`<div class="generic-fallback" aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <path
            d="M11 20.5h30a5 5 0 0 1 5 5v18a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5v-18a5 5 0 0 1 5-5Z"
          />
          <path d="m46 29 10-6v23l-10-6" />
          <circle cx="26" cy="34.5" r="8" />
        </svg>
      </div>
      ${this.runtime?.missing ? renderCameraMissingPresentation(this.localize) : nothing}
      ${
        this.posterUrl && !this._posterFailed
          ? html`<img
              class="fallback-image poster"
              src=${this.posterUrl}
              alt=""
              aria-hidden="true"
              decoding="async"
              draggable="false"
              fetchpriority=${this.posterPriority ? "high" : "auto"}
              loading=${this.posterPriority ? "eager" : "lazy"}
              @load=${this._handlePosterLoaded}
              @error=${() => {
                this._posterDimensions = undefined;
                this._syncStageMediaDimensions();
                this._posterFailed = true;
                this.requestUpdate();
              }}
            />`
          : nothing
      }`;
  }

  private _emitOverlayVisibility(visible: boolean): void {
    if (!this.zoomKey) return;
    this.dispatchEvent(
      new CustomEvent<CameraOverlayVisibilityDetail>(
        CAMERA_OVERLAY_VISIBILITY_EVENT,
        {
          bubbles: true,
          composed: true,
          detail: { key: this.zoomKey, visible },
        },
      ),
    );
  }

  private _syncWebRtcVideo(): void {
    const host = this.renderRoot.querySelector<HTMLElement>(".webrtc-host");
    const video = this._webRtcAttachment.resolve(
      this.webRtcMedia,
      this.webRtcStream,
      host,
    );
    if (this._attachedWebRtcVideo !== video) {
      this._detachWebRtcVideo();
      this._attachedWebRtcVideo = video;
      video?.addEventListener("loadeddata", this._handleWebRtcMediaReady);
    }
    if (!video || !host) return;
    video.className =
      this.selected === "webrtc" ? "webrtc" : "webrtc candidate";
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute("controlslist", "nopictureinpicture");
    video.setAttribute("aria-label", this.localize("camera.live"));
    video.setAttribute(
      "aria-hidden",
      this.selected === "webrtc" ? "false" : "true",
    );
    suppressNativePictureInPicture(video);
    const retainedPlayer = video === this.webRtcMedia;
    setMediaElementMuted(video, this.selected !== "webrtc" || this.muted);
    if (video.parentElement !== host) {
      host.append(video);
      if (this.webRtcStream)
        void playMediaElement(video).catch(() => undefined);
    }
    if (retainedPlayer && this.webRtcStream && !this._webRtcAdvanceCleanup) {
      this._webRtcAdvanceCleanup = observeMediaElementAdvance(
        video,
        () => {
          this._webRtcAdvanceCleanup = undefined;
          if (
            video === this.webRtcMedia &&
            video.srcObject === this.webRtcStream
          ) {
            this._emitWebRtcDecoded(video);
          }
        },
        true,
      );
    }
  }

  private _detachWebRtcVideo(): void {
    const video = this._attachedWebRtcVideo;
    if (!video) return;
    this._cancelWebRtcAdvanceObserver();
    video.removeEventListener("loadeddata", this._handleWebRtcMediaReady);
    if (video.getRootNode() === this.renderRoot) video.remove();
    this._attachedWebRtcVideo = undefined;
  }

  private _emitWebRtcDecoded(video: HTMLVideoElement): void {
    this._cancelWebRtcAdvanceObserver();
    refreshNativePictureInPictureSuppression(video);
    this.dispatchEvent(
      new CustomEvent<HTMLVideoElement>("camera-webrtc-decoded", {
        bubbles: true,
        composed: true,
        detail: video,
      }),
    );
  }

  private readonly _handleWebRtcMediaReady = (event: Event): void => {
    refreshNativePictureInPictureSuppression(
      event.currentTarget as HTMLVideoElement,
    );
  };

  private _cancelWebRtcAdvanceObserver(): void {
    this._webRtcAdvanceCleanup?.();
    this._webRtcAdvanceCleanup = undefined;
  }

  private readonly _handleCameraControl = (
    event: CustomEvent<CameraControlEventDetail>,
  ): void => {
    this.performControl(event.detail.action);
  };

  private _setActiveVideo(video: HTMLVideoElement | undefined): void {
    if (this._activeVideo === video) return;
    for (const eventName of ["loadedmetadata", "resize", "emptied"]) {
      this._activeVideo?.removeEventListener(
        eventName,
        this._syncStageMediaDimensions,
      );
      video?.addEventListener(eventName, this._syncStageMediaDimensions);
    }
    this._activeVideo = video;
    this._controls.setActiveVideo(video);
    this.onActiveVideoChanged?.(video);
    this._syncStageMediaDimensions();
  }

  private _restoreActiveVideoAfterFullscreen(): void {
    const video = this._activeVideo;
    if (!video) return;
    const host = this.renderRoot.querySelector<HTMLElement>(
      this.selected === "fallback" ? ".fallback-host" : ".webrtc-host",
    );
    if (!host || !canAttachLiveVideo(video, host)) return;
    host.append(video);
    refreshNativePictureInPictureSuppression(video);
    setMediaElementMuted(video, this.muted);
    void playMediaElement(video).catch(() => undefined);
    if (this.selected === "webrtc" && this.webRtcStream) {
      this._cancelWebRtcAdvanceObserver();
      this._syncWebRtcVideo();
    }
  }

  private get _selectedVideoForRender(): HTMLVideoElement | undefined {
    return this.selected === "fallback"
      ? (this._attachedFallbackVideo ?? this.fallbackVideo)
      : this.selected === "webrtc"
        ? this.webRtcVideo
        : undefined;
  }

  private readonly _handlePosterLoaded = (event: Event): void => {
    const image = event.currentTarget as HTMLImageElement;
    this._posterDimensions = {
      height: image.naturalHeight,
      width: image.naturalWidth,
    };
    this._syncStageMediaDimensions();
  };

  private readonly _syncStageMediaDimensions = (): void => {
    const video = this._activeVideo;
    const dimensions =
      video && video.videoWidth > 0 && video.videoHeight > 0
        ? { height: video.videoHeight, width: video.videoWidth }
        : this._posterDimensions;
    this._zoom.setMediaDimensions(
      dimensions?.width ?? 0,
      dimensions?.height ?? 0,
    );
    this.dispatchEvent(
      new CustomEvent<CameraMediaDimensionsDetail>("camera-media-dimensions", {
        bubbles: true,
        composed: true,
        detail: {
          height: dimensions?.height ?? 0,
          width: dimensions?.width ?? 0,
        },
      }),
    );
  };

  private _requestToast(
    severity: ToastSeverity,
    message: string,
    key: string,
  ): void {
    this.dispatchEvent(
      new CustomEvent<CameraToastRequestDetail>("camera-toast-request", {
        bubbles: true,
        composed: true,
        detail: { key, message, severity },
      }),
    );
  }

  static styles = [mediaSourceStatusStyles, cameraLiveViewStyles];
}

if (!customElements.get(CAMERA_LIVE_PRESENTATION_TAG)) {
  customElements.define(CAMERA_LIVE_PRESENTATION_TAG, CameraLivePresentation);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_LIVE_PRESENTATION_TAG]: CameraLivePresentation;
  }
}
