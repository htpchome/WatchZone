import { html, LitElement, nothing } from "lit";
import { html as staticHtml } from "lit/static-html.js";

import {
  CAMERA_GESTURE_LOCK_EVENT,
  CAMERA_LIVE_CONTROL_STATE_CHANGE_EVENT,
  CAMERA_LIVE_PRESENTATION_TAG,
  CAMERA_OVERLAY_VISIBILITY_EVENT,
} from "../../../core/constants";
import {
  observeMediaElementAdvance,
  playMediaElement,
  setMediaElementMuted,
} from "../../../core/media-playback";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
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
  CameraLiveControlController,
  type CameraLiveMediaControlState,
} from "./control.controller";

interface MediaDimensions {
  readonly height: number;
  readonly width: number;
}

export interface CameraMediaAttachedDetail {
  readonly video: HTMLVideoElement;
}

export interface CameraGestureLockDetail {
  readonly key?: string;
  readonly locked: boolean;
}

export interface CameraOverlayVisibilityDetail {
  readonly key: string;
  readonly visible: boolean;
}

/** Renders one camera's live presentation and owns browser presentation APIs. */
export class CameraLivePresentation extends LitElement {
  public static properties = {
    active: { attribute: false, type: Boolean },
    fallbackVideo: { attribute: false },
    localize: { attribute: false },
    muted: { attribute: false, type: Boolean },
    overlayInteractionEnabled: { attribute: false, type: Boolean },
    posterUrl: { attribute: false },
    posterPriority: { attribute: false, type: Boolean },
    selected: { attribute: false },
    sessionRevision: { attribute: false, type: Number },
    suspended: { attribute: false, type: Boolean },
    webRtcMedia: { attribute: false },
    webRtcStream: { attribute: false },
    zoomKey: { attribute: false },
  };

  private _activeVideo?: HTMLVideoElement;
  private _attachedWebRtcVideo?: HTMLVideoElement;
  private _disconnectGeneration = 0;
  private _posterDimensions?: MediaDimensions;
  private _posterFailed = false;
  private _reportedGestureLocked = false;
  private _webRtcAdvanceCleanup?: () => void;
  private readonly _overlay = new MediaOverlayVisibilityController(this, {
    dismissOnOutsidePointer: true,
    onVisibilityChange: (visible) => this._emitOverlayVisibility(visible),
  });
  private readonly _zoom = new ZoomController(this, {
    onActivation: (input) => {
      if (!this.overlayInteractionEnabled) return;
      if (input === "touch") this._overlay.revealFromTouch();
      else this._overlay.reveal();
    },
    onTouchInteraction: () => {
      if (this.overlayInteractionEnabled) this._overlay.revealFromTouch();
    },
  });
  private readonly _controls = new CameraLiveControlController(this, {
    getFullscreenTarget: () =>
      this.renderRoot.querySelector<HTMLElement>(".viewport") ?? undefined,
    getSnapshotKey: () => this.zoomKey,
    onFullscreenExit: () => this._restoreActiveVideoAfterFullscreen(),
    onStateChange: () => {
      this.dispatchEvent(
        new CustomEvent(CAMERA_LIVE_CONTROL_STATE_CHANGE_EVENT, {
          bubbles: true,
          composed: true,
        }),
      );
    },
  });
  public active = true;
  public fallbackVideo?: HTMLVideoElement;
  public localize: LocalizeFunction = englishLocalize;
  public muted = true;
  public overlayInteractionEnabled = true;
  public posterUrl?: string;
  public posterPriority = false;
  public selected?: PresentedSource;
  public sessionRevision = 0;
  public suspended = false;
  public webRtcMedia?: HTMLVideoElement;
  public webRtcStream?: MediaStream;
  public zoomKey?: string;

  public get webRtcVideo(): HTMLVideoElement | undefined {
    return this._attachedWebRtcVideo ?? this.webRtcMedia;
  }

  public get activeVideo(): HTMLVideoElement | undefined {
    return this._activeVideo;
  }

  public get mediaControlState(): CameraLiveMediaControlState {
    return this._controls.state;
  }

  public takeSnapshot(): Promise<void> {
    return this._controls.takeSnapshot();
  }

  public promptCast(): Promise<void> {
    return this._controls.promptCast();
  }

  public showAirPlayPicker(): void {
    this._controls.showAirPlayPicker();
  }

  public toggleFullscreen(): Promise<void> {
    return this._controls.toggleFullscreen();
  }

  public togglePictureInPicture(): Promise<void> {
    return this._controls.togglePictureInPicture();
  }

  public revealOverlay(): void {
    this._overlay.reveal();
  }

  public holdOverlay(): () => void {
    return this._overlay.hold();
  }

  public zoomDisplay(direction: "in" | "out"): void {
    this._zoom.zoomBy(direction);
  }

  public connectedCallback(): void {
    this._disconnectGeneration += 1;
    super.connectedCallback();
    document.addEventListener("visibilitychange", this._handleVisibilityChange);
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
      this._cancelWebRtcAdvanceObserver();
      this._detachWebRtcVideo();
      this._setActiveVideo(undefined);
    });
    super.disconnectedCallback();
  }

  private readonly _handleVisibilityChange = (): void => {
    if (document.visibilityState !== "visible" || !this._activeVideo) return;
    void playMediaElement(this._activeVideo).catch(() => undefined);
  };

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("active")) this._zoom.setActive(this.active);
    if (changed.has("posterUrl")) {
      this._posterDimensions = undefined;
      this._posterFailed = false;
    }
    if (changed.has("zoomKey")) this._zoom.configure(this.zoomKey);
    if (changed.has("suspended") && this.suspended) this._zoom.resetZoom();
    if (changed.has("active") || changed.has("overlayInteractionEnabled")) {
      this._overlay.setActive(this.active && this.overlayInteractionEnabled);
    }
  }

  protected render() {
    return staticHtml`
      <div
        class="viewport"
        tabindex="0"
        aria-label=${this.localize("camera.live_view_zoom", {
          percent: Math.round(this._zoom.scale * 100),
        })}
        aria-keyshortcuts="Enter Space + - 0 Escape ArrowLeft ArrowRight ArrowUp ArrowDown"
        @pointerenter=${this._handlePointerEnter}
        @pointerleave=${this._handlePointerLeave}
        @pointerdown=${this._handlePointerDown}
        @pointermove=${this._handlePointerMove}
        @pointerup=${this._handlePointerEnd}
        @pointercancel=${this._handlePointerEnd}
        @focusin=${this._handleFocusIn}
        @focusout=${this._handleFocusOut}
      >
        <div class="media-surface">
          ${!this.selected ? this._renderFallback() : nothing}
          <div
            class=${
              this.selected === "fallback"
                ? "fallback-host"
                : "fallback-host candidate"
            }
            ?hidden=${this.selected === "webrtc"}
            aria-hidden=${this.selected === "fallback" ? "false" : "true"}
          ></div>
          <div class="webrtc-host"></div>
        </div>
      </div>
    `;
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    const viewport =
      this.renderRoot.querySelector<HTMLElement>(".viewport") ?? undefined;
    this._zoom.attach(
      viewport,
      this.renderRoot.querySelector<HTMLElement>(".media-surface") ?? undefined,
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
    const webRtcVideo = this.webRtcVideo;
    const hlsHost = this.renderRoot.querySelector(".fallback-host");
    if (
      hlsHost &&
      this.fallbackVideo &&
      this.fallbackVideo.parentElement !== hlsHost &&
      !isPictureInPictureActive(this.fallbackVideo)
    ) {
      this.fallbackVideo.setAttribute(
        "aria-label",
        this.localize("camera.live"),
      );
      suppressNativePictureInPicture(this.fallbackVideo);
      setMediaElementMuted(this.fallbackVideo, this.muted);
      hlsHost.append(this.fallbackVideo);
      this._emitMediaAttached(this.fallbackVideo);
    }
    this._setActiveVideo(
      this.selected === "fallback"
        ? this.fallbackVideo
        : this.selected === "webrtc"
          ? webRtcVideo
          : undefined,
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

  private _emitMediaAttached(video: HTMLVideoElement): void {
    void playMediaElement(video).catch(() => undefined);
    this.dispatchEvent(
      new CustomEvent<CameraMediaAttachedDetail>("camera-media-attached", {
        bubbles: true,
        composed: true,
        detail: { video },
      }),
    );
  }

  private _syncWebRtcVideo(): void {
    const video = this.webRtcMedia;
    if (this._attachedWebRtcVideo !== video) {
      this._detachWebRtcVideo();
      this._attachedWebRtcVideo = video;
      video?.addEventListener("loadeddata", this._handleWebRtcMediaReady);
    }
    if (!video) return;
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
    setMediaElementMuted(video, this.selected === "webrtc" ? this.muted : true);
    const host = this.renderRoot.querySelector<HTMLElement>(".webrtc-host");
    if (host && video.parentElement !== host) {
      host.append(video);
      if (this.webRtcStream) {
        this._emitMediaAttached(video);
      }
    }
    if (this.webRtcStream && !this._webRtcAdvanceCleanup) {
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
    video.remove();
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
    this._syncStageMediaDimensions();
  }

  private _restoreActiveVideoAfterFullscreen(): void {
    const video = this._activeVideo;
    if (!video) return;
    const host = this.renderRoot.querySelector<HTMLElement>(
      this.selected === "fallback" ? ".fallback-host" : ".webrtc-host",
    );
    if (!host) return;
    host.append(video);
    refreshNativePictureInPictureSuppression(video);
    setMediaElementMuted(video, this.muted);
    void playMediaElement(video).catch(() => undefined);
    if (this.selected === "webrtc" && this.webRtcStream) {
      this._cancelWebRtcAdvanceObserver();
      this._syncWebRtcVideo();
    }
    this._emitMediaAttached(video);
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
  };

  static styles = cameraLiveViewStyles;
}

if (!customElements.get(CAMERA_LIVE_PRESENTATION_TAG)) {
  customElements.define(CAMERA_LIVE_PRESENTATION_TAG, CameraLivePresentation);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_LIVE_PRESENTATION_TAG]: CameraLivePresentation;
  }
}
