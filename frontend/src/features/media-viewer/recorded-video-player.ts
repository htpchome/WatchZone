import { RECORDED_MEDIA_PROGRESS_EVENT } from "../../core/recorded-media";
import { LitElement } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  RECORDED_MEDIA_DIMENSIONS_EVENT,
  RECORDED_VIDEO_TRANSPORT_EVENT,
  RECORDED_VIDEO_TRANSPORT_TAG,
  RECORDED_VIDEO_PLAYER_TAG,
  RECORDED_MEDIA_ERROR_EVENT,
  RECORDED_MEDIA_EXPORT_EVENT,
  RECORDING_SEGMENT_MANAGER_EVENT,
  RECORDING_SEGMENT_STATE_EVENT,
  RECORDING_SEGMENT_MANAGER_TAG,
  RECORDING_SCRUBBER_EVENT,
  RECORDING_SCRUBBER_TAG,
  MEDIA_CONTROLS_TAG,
  MEDIA_CONTROL_EVENT,
  MEDIA_OVERLAY_INTERACTION_EVENT,
} from "../../core/constants";
import type { HomeAssistantApi } from "../../core/home-assistant";
import {
  isMediaFullscreenActive,
  mediaFullscreenSupported,
  toggleMediaFullscreen,
} from "../../core/fullscreen";
import {
  englishLocalize,
  supportedLanguage,
  type LocalizeFunction,
} from "../../core/localization";
import {
  mediaElementVolumeControllable,
  playMediaElement,
  setMediaElementMuted,
} from "../../core/media-playback";
import {
  isPictureInPictureActive,
  pictureInPictureMethod,
  refreshNativePictureInPictureSuppression,
  togglePictureInPicture,
} from "../../core/picture-in-picture";
import {
  airPlaySupported,
  promptRemotePlayback,
  remotePlaybackSupported,
  showAirPlayPicker,
  suspendAirPlay,
} from "../../core/remote-playback";
import type {
  RecordedMediaDimensions,
  RecordedMediaExportIntent,
  RecordedMediaRequest,
  RecordedMediaProgress,
  RecordingTimeline,
} from "../../core/recorded-media";
import { renderIcon } from "../../ui/icons";
import {
  BottomSheetController,
  renderBottomSheetHandle,
} from "../../ui/bottom-sheet";
import {
  MediaBackdropController,
  mediaBackdrop,
} from "../../ui/media-overlay/backdrop.controller";
import { ZoomController } from "../../ui/zoom";
import { releaseTouchFocus } from "../../ui/controls/control-interaction";
import { MediaOverlayVisibilityController } from "../../ui/media-overlay/visibility.controller";
import type {
  MediaControlDescriptor,
  MediaControlEventDetail,
} from "../../ui/media-overlay/controls";
import "../../ui/media-overlay/controls";
import {
  captureVideoFrame,
  downloadSnapshot,
} from "../../ui/media-overlay/frame-capture";
import {
  OwnedMotion,
  reducedMotionRequested,
  motionDurations,
  motionEasings,
} from "../../ui/motion";
import { AnchoredPopoverController } from "../../ui/popover/anchored-popover.controller";
import { PopoverInteractionController } from "../../ui/popover/interaction.controller";
import { RecordedMediaPlaybackController } from "./recorded-media-playback.controller";
import { recordedVideoPlayerStyles } from "./recorded-video-player.styles";
import {
  RecordingSegmentController,
  type RecordingSegmentSelection,
} from "./recording-segment.controller";
import type { RecordingSegmentManagerAction } from "./recording-segment-manager";
import "./recording-segment-manager";
import type { RecordedVideoTransportEventDetail } from "./transport-controls";
import "./transport-controls";
import type { RecordingScrubberEventDetail } from "./recording-scrubber";
import "./recording-scrubber";

const transportTag = unsafeStatic(RECORDED_VIDEO_TRANSPORT_TAG);
const overlayControlsTag = unsafeStatic(MEDIA_CONTROLS_TAG);
const overlayControlEvent = unsafeStatic(MEDIA_CONTROL_EVENT);
const overlayInteractionEvent = unsafeStatic(MEDIA_OVERLAY_INTERACTION_EVENT);
type RecordedOverlayAction =
  "mute" | "fullscreen" | "picture_in_picture" | "snapshot";
const transportEvent = unsafeStatic(RECORDED_VIDEO_TRANSPORT_EVENT);
const recordingScrubberTag = unsafeStatic(RECORDING_SCRUBBER_TAG);
const recordingScrubberEvent = unsafeStatic(RECORDING_SCRUBBER_EVENT);
const recordingSegmentManagerTag = unsafeStatic(RECORDING_SEGMENT_MANAGER_TAG);
const recordingSegmentManagerEvent = unsafeStatic(
  RECORDING_SEGMENT_MANAGER_EVENT,
);
const RECORDING_QUALITY_LABELS: Readonly<
  Record<string, { label: string; low: string; high: string }>
> = {
  en: { label: "Recording quality", low: "Low", high: "High" },
  ca: { label: "Qualitat de gravació", low: "Baixa", high: "Alta" },
  de: { label: "Aufnahmequalität", low: "Niedrig", high: "Hoch" },
  el: { label: "Ποιότητα εγγραφής", low: "Χαμηλή", high: "Υψηλή" },
  es: { label: "Calidad de grabación", low: "Baja", high: "Alta" },
  fr: { label: "Qualité d’enregistrement", low: "Basse", high: "Haute" },
  it: { label: "Qualità di registrazione", low: "Bassa", high: "Alta" },
  pl: { label: "Jakość nagrania", low: "Niska", high: "Wysoka" },
  pt: { label: "Qualidade da gravação", low: "Baixa", high: "Alta" },
};

const PLAYBACK_RATES = [0.25, 0.5, 1, 2, 5, 10, 25] as const;
/** Ephemeral recorded-media playback engine. */
export class RecordedVideoPlayer extends LitElement {
  public static properties = {
    api: { attribute: false },
    localize: { attribute: false },
    request: { attribute: false },
    hideRecordingTools: { attribute: false, type: Boolean },
    _detailsOpen: { state: true },
    controlsMode: { attribute: false },
    frameOverlay: { attribute: false },
    externalLoading: { attribute: false },
    controlsEnabled: { attribute: false, type: Boolean },
    snapshotCapture: { attribute: false },
  };

  public api?: HomeAssistantApi;
  public localize: LocalizeFunction = englishLocalize;
  public request?: RecordedMediaRequest;
  public hideRecordingTools = false;
  public frameOverlay?: HTMLCanvasElement;
  public externalLoading = false;
  public controlsMode: "transport" | "overlay" | "transport-overlay" =
    "transport";
  public controlsEnabled = true;
  public snapshotCapture?: () => Promise<Blob>;

  public get activeVideo(): HTMLVideoElement | undefined {
    return this._video();
  }
  public get muted(): boolean {
    return this._video()?.muted ?? true;
  }
  public captureFrame(): Promise<Blob> {
    const video = this._video();
    return video
      ? captureVideoFrame(video)
      : Promise.reject(new Error("The frame is not ready yet."));
  }
  public setMuted(muted: boolean): void {
    if (this.muted !== muted) this._toggleMute();
  }
  public zoomDisplay(direction: "in" | "out"): void {
    this._zoom.zoomBy(direction);
  }
  public performControl(action: RecordedOverlayAction): void {
    if (action === "mute") this._toggleMute();
    else if (action === "fullscreen") void this._toggleFullscreen();
    else if (action === "picture_in_picture")
      void this._togglePictureInPicture();
    else void this._saveSnapshot();
  }

  /** Seek within the current finite recording without replacing its source. */
  public seekToTimestamp(timestamp: number): void {
    if (this._playbackLoading) {
      this._pendingTimestamp = timestamp;
      return;
    }
    const timeline = this.request?.timeline;
    if (!timeline) return;
    this._seek(
      recordingTimestampToMediaTime(
        timestamp,
        finiteMediaValue(this._video()?.duration),
        timeline,
      ),
    );
  }

  public pause(): void {
    this._video()?.pause();
  }

  public play(): void {
    if (this._playbackLoading || this._playbackFailed) return;
    const video = this._video();
    if (video) void playMediaElement(video).catch(() => this._reportError());
  }

  /** The stable viewport whose height is controlled by a presentation shell. */
  public get presentationSurface(): HTMLElement | undefined {
    return this._viewport();
  }

  public setBasePresentationScale(scale: number): void {
    this._zoom.setBasePresentationScale(scale);
  }

  public beginStageResizeReturn(): void {
    this._zoom.beginStageResizeReturn();
  }

  public updateStageResizeReturn(progress: number): void {
    this._zoom.updateStageResizeReturn(progress);
  }

  public endStageResizeReturn(): void {
    this._zoom.endStageResizeReturn();
  }

  public readonly toggleSegmentSelection = async (): Promise<void> => {
    const timeline = this.request?.timeline;
    if (!timeline) return;
    if (this._segment.active) {
      await this._restoreOriginalPlayback(this._previewTimestamp());
      this._segment.cancel();
    } else {
      this._segment.activate(timeline);
    }
    this._emitSegmentState();
  };

  private readonly _backdrop = new MediaBackdropController(() =>
    this.closest("dialog"),
  );
  private _fullscreenActive = false;
  private _currentTime = 0;
  private _archiveQuality?: "low" | "high";
  private _archiveQualityOpen = false;
  private _archiveQualityRelease?: () => void;
  private _archiveResume?: { time: number; muted: boolean; paused: boolean };
  private _duration = 0;
  private _muted = true;
  private _nativePlaybackRate = 1;
  private _paused = true;
  private _playbackLoading = true;
  private _fallbackPlayback = false;
  private _playbackFailed = false;
  private _loadedFallbackImage?: string;
  private readonly _failedFallbackImages = new Set<string>();
  private _diagnosticSeekStarted?: number;
  private _diagnosticBufferStarted?: number;
  private _initialPositionApplied = false;
  private _pendingTimestamp?: number;
  private _remotePlaybackSourceAvailable = false;
  private _pictureInPictureActive = false;
  private _playbackRate = 1;
  private _segmentPreviewActive = false;
  private _segmentPreviewGeneration = 0;
  private _segmentPreviewTimeline?: RecordingTimeline;
  private _rateAccelerationFrame?: number;
  private _rateAccelerationTimestamp?: number;
  private _lastAudibleVolume?: number;
  private _volume = 1;
  private _volumeControllable = false;
  private _snapshotPending = false;
  private readonly _loadingSpinnerMotion = new OwnedMotion();
  private _loadingSpinnerElement?: HTMLElement;
  private readonly _overlay: MediaOverlayVisibilityController;
  private readonly _zoom: ZoomController;
  private _detailsOpen = false;
  private _detailsRelease?: ReturnType<
    MediaOverlayVisibilityController["hold"]
  >;
  private readonly _detailsSheet = new BottomSheetController(
    () => this.controlsMode === "transport-overlay",
    () => this.renderRoot.querySelector<HTMLElement>(".details-panel"),
    () => this._finishDetailsClose(),
    -1,
  );
  private readonly _transportMotion = new OwnedMotion();
  private _transportElement?: HTMLElement;
  private _transportVisible?: boolean;
  private _transportStarted = false;
  private _loadingOverlayRelease?: (options?: {
    readonly scheduleHide?: boolean;
  }) => void;
  private _transportInteractionRelease?: () => void;
  private readonly _playback = new RecordedMediaPlaybackController(
    () => this.api,
    () => this._reportError(),
    (fallback) => this._handlePlaybackReady(fallback),
    (available) => {
      if (available === this._remotePlaybackSourceAvailable) return;
      this._remotePlaybackSourceAvailable = available;
      this.requestUpdate();
    },
  );
  private readonly _segment = new RecordingSegmentController(
    () => this.api,
    () => this.requestUpdate(),
    (operation) =>
      this._reportControlError(
        this.localize(
          operation === "preview"
            ? "recording_segments.preview_failed"
            : operation === "export"
              ? "recording_segments.export_failed"
              : "recording_segments.download_failed",
        ),
      ),
    (intent) => this._dispatchExport(intent),
  );

  public constructor() {
    super();
    const transportOverlay = () => this.controlsMode === "transport-overlay";
    this._overlay = new MediaOverlayVisibilityController(this, {
      get hideAfterDelayWhileHovered() {
        return transportOverlay();
      },
      get pointerLeaveDelayMs() {
        return transportOverlay() ? 1000 : 0;
      },
      get revealOnPointerDown() {
        return !transportOverlay();
      },
    });
    new PopoverInteractionController(
      this,
      () => this._archiveQualityOpen,
      () => this._closeArchiveQuality(),
      ".archive-quality",
      () => this._archiveQualityOpen,
      ".archive-quality-controls",
    );
    new AnchoredPopoverController(
      this,
      () => this._archiveQualityOpen,
      ".archive-quality",
      ".archive-quality-popover",
      () => true,
      { alignment: "end" },
    );
    this._zoom = new ZoomController(this, {
      get deferSingleActivation() {
        return transportOverlay();
      },
      onActivation: (input, doubleActivation) => {
        if (this.controlsMode === "transport-overlay") {
          if (doubleActivation) this._overlay.dismissFromSurface();
          else this._overlay.toggleFromSurface(input);
        } else if (input === "touch") this._overlay.revealFromTouch();
        else this._overlay.reveal();
      },
      onTouchInteraction: () =>
        this.controlsMode === "transport-overlay"
          ? this._overlay.revealFromTouchGesture()
          : this._overlay.revealFromTouch(),
    });
  }

  public connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("fullscreenchange", this._syncControlState);
    document.addEventListener("webkitfullscreenchange", this._syncControlState);
  }

  public disconnectedCallback(): void {
    this._closeArchiveQuality();
    document.removeEventListener("fullscreenchange", this._syncControlState);
    document.removeEventListener(
      "webkitfullscreenchange",
      this._syncControlState,
    );
    this._resetDetails();
    this._transportMotion.cancel();
    this._transportElement = undefined;
    this._transportVisible = undefined;
    this._loadingOverlayRelease?.({ scheduleHide: false });
    this._loadingOverlayRelease = undefined;
    this._transportInteractionRelease?.();
    this._transportInteractionRelease = undefined;
    this._loadingSpinnerMotion.cancel();
    this._loadingSpinnerElement = undefined;
    this._stopRateAcceleration();
    this._backdrop.attach();
    this._playback.stop(this._video());
    super.disconnectedCallback();
  }

  protected render() {
    const video = this._video();
    const timeline = this.request?.timeline;
    const fullscreenSupported = mediaFullscreenSupported(
      this._playerFrame(),
      video,
    );
    const pictureInPictureSupported = Boolean(pictureInPictureMethod(video));
    const castSupported = remotePlaybackSupported(video);
    const airplaySupported =
      this._remotePlaybackSourceAvailable && airPlaySupported(video, true);
    return staticHtml`<div class="player-frame"
        @pointerenter=${this._overlay.handlePointerEnter}
        @pointermove=${this._overlay.handlePointerMove}
        @pointerleave=${this._overlay.handlePointerLeave}
        @pointerdown=${this._overlay.handlePointerDown}
        @pointerup=${this._overlay.handlePointerEnd}
        @pointercancel=${this._overlay.handlePointerEnd}
        @focusin=${this._overlay.handleFocusIn}
        @focusout=${this._overlay.handleFocusOut}

>
      <div
        class=${`viewport${this._playbackFailed ? " playback-unavailable" : ""}`}
        tabindex="0"
        aria-label=${this.localize("media_player.zoom_view", {
          percent: Math.round(this._zoom.scale * 100),
        })}
      >
        ${mediaBackdrop}
        <div class="media-surface">
        <div class="media-host">
          <video
            autoplay
            crossorigin="anonymous"
            muted
            playsinline
            preload="auto"
            @error=${this._handleVideoError}
            @loadedmetadata=${this._handleMediaDimensionsChanged}
            @resize=${this._handleMediaDimensionsChanged}
            @emptied=${this._handleMediaDimensionsChanged}
            @durationchange=${this._syncControlState}
            @timeupdate=${this._syncControlState}
            @play=${this._syncControlState}
            @playing=${this._handleDiagnosticPlaying}
            @waiting=${this._handleDiagnosticWaiting}
            @stalled=${this._handleDiagnosticWaiting}
            @pause=${this._syncControlState}
            @seeking=${this._handleSeeking}
            @seeked=${this._handleSeeked}
            @ended=${this._handleSegmentPreviewEnded}
            @volumechange=${this._syncControlState}
            @webkitcurrentplaybacktargetiswirelesschanged=${
              this._handleWirelessPlaybackTargetChanged
            }
            @enterpictureinpicture=${this._syncControlState}
            @leavepictureinpicture=${this._syncControlState}
            @webkitpresentationmodechanged=${this._syncControlState}
          ></video>
          ${this._playbackFailed ? this._renderFallbackImage() : this.frameOverlay}
          ${
            !this._playbackFailed &&
            ((this.request && this._playbackLoading) || this.externalLoading)
              ? staticHtml`<div
                  class=${this.frameOverlay ? "loading-presentation retained" : "loading-presentation"}
                  role="status"
                  aria-live="polite"
                >
                  <span>${this.localize("media_player.loading")}</span>
                  <span class="loading-spinner" aria-hidden="true"></span>
                </div>`
              : null
          }
        </div>
        </div>
        ${this._renderPlaybackNotice()}
        ${this._renderArchiveQuality()}
        ${
          this.controlsMode === "overlay" &&
          this.controlsEnabled &&
          !this._playbackFailed
            ? staticHtml`<${overlayControlsTag}
          class="overlay-controls"
          .controls=${this._overlayDescriptors(fullscreenSupported, pictureInPictureSupported)}
          .label=${this.localize("camera.controls")}
          .visible=${this._overlay.visible}
          .viewportEdge=${this._fullscreenActive}
          @${overlayControlEvent}=${this._handleOverlayControl}
          @${overlayInteractionEvent}=${() => this._overlay.reveal()}
        ></${overlayControlsTag}>`
            : null
        }
      </div>
      ${
        this.controlsMode !== "overlay" && !this._playbackFailed
          ? staticHtml`<${transportTag}
        class="transport-row"
        ?inert=${this.controlsMode === "transport-overlay" && !this._overlay.visible}
        aria-hidden=${String(this.controlsMode === "transport-overlay" && !this._overlay.visible)}
        .controlsVisible=${this.controlsMode !== "transport-overlay" || this._overlay.visible}
        @pointerdown=${this._handleTransportPointerDown}
        @pointerup=${this._handleTransportPointerEnd}
        @pointercancel=${this._handleTransportPointerEnd}
        .detailsAvailable=${this.controlsMode === "transport-overlay" && !this._fullscreenActive}
        .detailsExpanded=${this._detailsOpen}
        .resizeHandle=${this.controlsMode === "transport-overlay" && !this._fullscreenActive}
        .currentTime=${this._currentTime}
        .airPlaySupported=${airplaySupported}
        .castSupported=${castSupported}
        .duration=${this._duration}
        .fullscreenActive=${this._fullscreenActive}
        .fullscreenSupported=${fullscreenSupported}
        .localize=${this.localize}
        .muted=${this._muted}
        .paused=${this._paused}
        .pictureInPictureActive=${this._pictureInPictureActive}
        .pictureInPictureSupported=${pictureInPictureSupported}
        .viewportEdge=${this._fullscreenActive}
        .volume=${this._volume}
        .volumeControllable=${this._volumeControllable}
        @${transportEvent}=${this._handleTransport}
      >${this.controlsMode === "transport-overlay" ? staticHtml`<slot name="media-resize-handle" slot="resize-handle"></slot>` : null}</${transportTag}>`
          : null
      }
    </div>
    ${this.controlsMode !== "transport-overlay" ? staticHtml`<slot name="media-resize-handle"></slot>` : null}
    ${
      this.controlsMode === "transport-overlay"
        ? staticHtml`<div class="details-viewport" ?inert=${!this._detailsOpen}
          aria-hidden=${String(!this._detailsOpen)}
          @keydown=${this._handleDetailsKeyDown}
          @pointerdown=${stopPropagation} @dblclick=${stopPropagation} @click=${stopPropagation}
        ><section class="details-panel" aria-label=${this.localize("media_player.information")}>
          <div class="details-content">
            ${this._renderRecordingTools()}
            <slot name="media-information"></slot>
          </div>
          <footer class="details-footer">
            <button class="details-action details-close" type="button"
              title=${this.localize("media_player.close")} aria-label=${this.localize("media_player.close")}
              @click=${() => this._detailsSheet.requestClose()}
            >${renderIcon("close")}</button>
            ${renderBottomSheetHandle(this._detailsSheet)}
          <div class="details-actions">
            ${
              timeline && !this.hideRecordingTools
                ? staticHtml`<button
              class="details-action" type="button" title=${this.localize("recording_segments.activate")}
              aria-label=${this.localize("recording_segments.activate")} aria-pressed=${String(this._segment.active)}
              @click=${() => this.toggleSegmentSelection()}
            ><ha-icon icon="mdi:filmstrip" aria-hidden="true"></ha-icon></button>`
                : null
            }
            ${
              !this.request?.actions?.variants?.snapshot
                ? staticHtml`<button class="details-action" type="button"
              title=${this.localize("camera.take_snapshot")} aria-label=${this.localize("camera.take_snapshot")}
              ?disabled=${this._playbackLoading || this._playbackFailed || this._snapshotPending}
              @click=${() => this._saveSnapshot()}
            >${renderIcon("camera")}</button>`
                : null
            }
            <slot name="media-actions"></slot>
          </div>
          </footer>
        </section></div>`
        : this._renderRecordingTools()
    }`;
  }

  private _renderRecordingTools(): unknown {
    const timeline = this.request?.timeline;
    return staticHtml`<div class="recording-tools">
    ${
      timeline &&
      !this._playbackFailed &&
      !this.hideRecordingTools &&
      this.controlsMode !== "overlay"
        ? staticHtml`<${recordingScrubberTag}
            .api=${this.api}
            .currentTimestamp=${mediaTimeToRecordingTimestamp(
              this._currentTime,
              this._duration,
              this._segmentPreviewTimeline ?? timeline,
            )}
            .localize=${this.localize}
            .paused=${this._paused}
            .segmentActive=${this._segment.active}
            .segmentSelection=${this._segment.selection}
            .timeline=${timeline}
            @${recordingScrubberEvent}=${this._handleRecordingScrubber}
          ></${recordingScrubberTag}>`
        : null
    }
    ${
      timeline &&
      !this._playbackFailed &&
      !this.hideRecordingTools &&
      this.controlsMode !== "overlay"
        ? staticHtml`<div class="playback-options">
            <span class="rate-label"
              >${this.localize("media_player.playback_speed")}</span
            >
            <div
              class="rate-control"
              role="group"
              aria-label=${this.localize("media_player.playback_speed")}
              @click=${stopPropagation}
              @keydown=${stopPropagation}
            >
              <button
                class="rate-step decrease"
                type="button"
                title=${this.localize("media_player.decrease_speed")}
                aria-label=${this.localize("media_player.decrease_speed")}
                ?disabled=${this._playbackRate === PLAYBACK_RATES[0]}
                @pointerup=${releaseTouchFocus}
                @click=${this._decreasePlaybackRate}
              >−</button>
              <ha-dropdown
                class="rate-dropdown"
                placement="top-end"
                @wa-select=${this._selectPlaybackRate}
              >
                <button
                  class="rate-trigger"
                  type="button"
                  slot="trigger"
                  aria-label=${this.localize("media_player.playback_speed")}
                >
                  <span>${formatPlaybackRate(this._playbackRate)}</span>
                  <ha-icon icon="mdi:menu-down" aria-hidden="true"></ha-icon>
                </button>
                ${PLAYBACK_RATES.map(
                  (rate) => staticHtml`<ha-dropdown-item
                    value=${String(rate)}
                    ?selected=${this._playbackRate === rate}
                    >${formatPlaybackRate(rate)}</ha-dropdown-item
                  >`,
                )}
              </ha-dropdown>
              <button
                class="rate-step increase"
                type="button"
                title=${this.localize("media_player.increase_speed")}
                aria-label=${this.localize("media_player.increase_speed")}
                ?disabled=${
                  this._playbackRate ===
                  PLAYBACK_RATES[PLAYBACK_RATES.length - 1]
                }
                @pointerup=${releaseTouchFocus}
                @click=${this._increasePlaybackRate}
              >+</button>
            </div>
          </div>`
        : null
    }
    ${
      timeline &&
      !this._playbackFailed &&
      this._segment.active &&
      this.controlsMode !== "overlay"
        ? staticHtml`<${recordingSegmentManagerTag}
            .downloading=${this._segment.downloading}
            .exporting=${this._segment.exporting}
            .locale=${this.api?.locale}
            .localize=${this.localize}
            .previewing=${this._segmentPreviewActive}
            .selection=${this._segment.selection}
            @${recordingSegmentManagerEvent}=${this._handleSegmentManager}
          ></${recordingSegmentManagerTag}>`
        : null
    }</div>`;
  }

  protected firstUpdated(): void {
    this._observeMediaPresentation();
    this._syncMediaCapabilities();
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    const overlay = this.controlsMode === "overlay";
    this.toggleAttribute(
      "transport-overlay",
      this.controlsMode === "transport-overlay",
    );
    this.toggleAttribute("overlay-controls", overlay);
    const transient = overlay || this.controlsMode === "transport-overlay";
    this._overlay.setActive(transient && this.controlsEnabled);
    this._overlay.setInteractionEnabled(transient && this.controlsEnabled);
    if (
      changed.has("request") &&
      !sameHistoryRecording(
        changed.get("request") as RecordedMediaRequest | undefined,
        this.request,
      )
    ) {
      this._resetDetails();
      this._transportStarted = false;
      this._loadingOverlayRelease?.({ scheduleHide: false });
      this._loadingOverlayRelease = undefined;
      this._initialPositionApplied = false;
      this._closeArchiveQuality();
      this._archiveQuality = undefined;
      this._archiveResume = undefined;
      this._pendingTimestamp = undefined;
      this._playbackLoading = true;
      this._fallbackPlayback = false;
      this._playbackFailed = false;
      this._loadedFallbackImage = undefined;
      this._failedFallbackImages.clear();
      this._playbackRate = 1;
      this._segmentPreviewActive = false;
      this._segmentPreviewTimeline = undefined;
      this._segmentPreviewGeneration += 1;
      this.toggleAttribute(
        "recording-timeline",
        Boolean(this.request?.timeline),
      );
      this._zoom.configure(this.request?.id);
      this._segment.configure(this.request?.timeline);
    }
    if (!this.controlsEnabled) this._closeArchiveQuality();
    if (
      this.controlsMode === "transport-overlay" &&
      !this._transportStarted &&
      this.request
    )
      this._loadingOverlayRelease ??= this._overlay.hold();
    else if (this.controlsMode !== "transport-overlay") {
      this._loadingOverlayRelease?.({ scheduleHide: false });
      this._loadingOverlayRelease = undefined;
    }
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("request")) {
      if (
        sameHistoryRecording(
          changed.get("request") as RecordedMediaRequest | undefined,
          this.request,
        )
      ) {
        if (this.request?.initialTimestamp !== undefined)
          this.seekToTimestamp(this.request.initialTimestamp);
        this.play();
      } else void this._loadRequest();
    }
    this._syncLoadingSpinner();
    this._syncTransportVisibility();
    this._syncDetailsVisibility();
    this._observeMediaPresentation();
    refreshNativePictureInPictureSuppression(this._video());
  }

  private async _loadRequest(): Promise<void> {
    const video = this._video();
    const request = this.request;
    if (!video || !request) return;
    this._diagnosticSeekStarted = undefined;
    this._diagnosticBufferStarted = undefined;
    this._setPlaybackLoading(true);
    this._applyPlaybackRate(video);
    this._syncControlState();
    const archiveSources = request.sources.filter((source) => source.quality);
    const quality = this._archiveQuality ?? archiveSources[0]?.quality;
    await this._playback.load(
      video,
      quality
        ? {
            ...request,
            sources: archiveSources.filter(
              (source) => source.quality === quality,
            ),
          }
        : request,
    );
    this._applyPlaybackRate(video);
  }

  private _renderArchiveQuality() {
    const qualities = this.request?.sources.flatMap(({ quality }) =>
      quality ? [quality] : [],
    );
    if (!this.controlsEnabled || !qualities || qualities.length < 2)
      return null;
    const language = supportedLanguage(this.api?.locale?.language).split(
      "-",
    )[0]!;
    const labels =
      RECORDING_QUALITY_LABELS[language] ?? RECORDING_QUALITY_LABELS.en!;
    const selected = this._archiveQuality ?? qualities[0]!;
    return staticHtml`<div class="archive-quality-controls"
      @pointerdown=${stopPropagation} @dblclick=${stopPropagation} @click=${stopPropagation}>
      <button class="archive-quality" type="button"
        aria-label=${labels.label}
        aria-expanded=${String(this._archiveQualityOpen)}
        aria-controls="recorded-quality-options"
        @click=${this._toggleArchiveQuality}
      >${labels[selected]} ${renderIcon("chevronDown")}</button>
      ${
        this._archiveQualityOpen
          ? staticHtml`<div
        class="popover archive-quality-popover"
        id="recorded-quality-options" popover="manual" role="group"
        aria-label=${labels.label}
      >${qualities.map(
        (quality) => staticHtml`<button type="button"
        class="option" aria-pressed=${String(selected === quality)}
        @click=${() => {
          this.renderRoot
            .querySelector<HTMLButtonElement>(".archive-quality")
            ?.focus();
          this._closeArchiveQuality();
          if (quality !== selected || this._playbackFailed)
            this._selectArchiveQuality(quality);
        }}
      >${labels[quality]}</button>`,
      )}</div>`
          : null
      }
    </div>`;
  }

  private readonly _toggleArchiveQuality = (): void => {
    if (this._archiveQualityOpen) {
      this._closeArchiveQuality();
      return;
    }
    this._archiveQualityOpen = true;
    this._archiveQualityRelease = this._overlay.hold();
    this.requestUpdate();
  };

  private _closeArchiveQuality(): void {
    if (!this._archiveQualityOpen) return;
    this._archiveQualityOpen = false;
    this._archiveQualityRelease?.();
    this._archiveQualityRelease = undefined;
    this.requestUpdate();
  }

  private _selectArchiveQuality(quality: "low" | "high"): void {
    const video = this._video();
    if (
      video &&
      !this._playbackLoading &&
      !this._playbackFailed &&
      !this._archiveResume
    )
      this._archiveResume = {
        time: video.currentTime,
        muted: video.muted,
        paused: video.paused,
      };
    this._archiveQuality = quality;
    this._playbackFailed = false;
    void this._loadRequest();
  }

  private _video(): HTMLVideoElement | undefined {
    return (
      this.renderRoot.querySelector<HTMLVideoElement>("video") ?? undefined
    );
  }

  private _viewport(): HTMLElement | undefined {
    return this.renderRoot.querySelector<HTMLElement>(".viewport") ?? undefined;
  }

  private _playerFrame(): HTMLElement | undefined {
    return (
      this.renderRoot.querySelector<HTMLElement>(".player-frame") ?? undefined
    );
  }

  private _observeMediaPresentation(): void {
    this._overlay.attach(this._playerFrame());
    const source = this._playbackFailed
      ? (this.renderRoot.querySelector<HTMLImageElement>(".fallback-image") ??
        undefined)
      : this._video();
    this._zoom.attach(
      this._viewport(),
      this._playbackFailed && this._loadedFallbackImage
        ? source
        : this._video(),
    );
    this._backdrop.attach(this.renderRoot, source, !this.frameOverlay);
  }

  private readonly _handleVideoError = (): void => {
    // Startup errors belong to the controller's complete candidate sequence.
    if (!this._playbackLoading) this._reportError();
  };

  private readonly _handleMediaDimensionsChanged = (): void => {
    this._syncMediaDimensions();
    refreshNativePictureInPictureSuppression(this._video());
    this._syncMediaCapabilities();
    this._syncControlState();
  };

  private _handlePlaybackReady(fallback: boolean): void {
    this._fallbackPlayback = fallback;
    this._playbackFailed = false;
    this._setPlaybackLoading(false);
    if (!this._initialPositionApplied) {
      this._initialPositionApplied = true;
      const initial = this._pendingTimestamp ?? this.request?.initialTimestamp;
      this._pendingTimestamp = undefined;
      if (initial !== undefined) this.seekToTimestamp(initial);
    }
    const video = this._video();
    if (video && this._archiveResume) {
      video.currentTime = this._archiveResume.time;
      setMediaElementMuted(video, this._archiveResume.muted);
      if (this._archiveResume.paused) video.pause();
      this._archiveResume = undefined;
    }
    this._syncMediaDimensions();
    this._syncMediaCapabilities();
    this._syncControlState();
    this._emitProgress();
  }

  private _emitProgress(): void {
    const request = this.request;
    if (!request?.timeline) return;
    const progress: RecordedMediaProgress = {
      requestId: request.id,
      entityId: request.timeline.entityId,
      timestamp: mediaTimeToRecordingTimestamp(
        this._currentTime,
        this._duration,
        request.timeline,
      ),
      paused: this._paused,
      ready:
        !this._playbackFailed &&
        !this._playbackLoading &&
        (this._video()?.readyState ?? 0) >= 2 &&
        this._video()?.seeking !== true,
    };
    request.onProgress?.(progress);
    this.dispatchEvent(
      new CustomEvent<RecordedMediaProgress>(RECORDED_MEDIA_PROGRESS_EVENT, {
        bubbles: true,
        composed: true,
        detail: progress,
      }),
    );
  }

  private _setPlaybackLoading(loading: boolean): void {
    if (loading === this._playbackLoading) return;
    this._playbackLoading = loading;
    this.requestUpdate();
  }

  private _syncLoadingSpinner(): void {
    const spinner =
      this.renderRoot.querySelector<HTMLElement>(".loading-spinner") ??
      undefined;
    if (spinner === this._loadingSpinnerElement) return;
    this._loadingSpinnerMotion.cancel();
    this._loadingSpinnerElement = spinner;
    if (spinner && !reducedMotionRequested()) {
      this._loadingSpinnerMotion.start(
        spinner,
        { transform: ["rotate(0deg)", "rotate(360deg)"] },
        { duration: 0.8, ease: "linear", repeat: Infinity },
      );
    }
  }

  private _syncMediaDimensions(): void {
    const video = this._video();
    const width = video?.videoWidth ?? 0;
    const height = video?.videoHeight ?? 0;
    if (width > 0 && height > 0) {
      this._zoom.setMediaDimensions(width, height);
      this.dispatchEvent(
        new CustomEvent<RecordedMediaDimensions>(
          RECORDED_MEDIA_DIMENSIONS_EVENT,
          {
            bubbles: true,
            composed: true,
            detail: { height, width },
          },
        ),
      );
    }
  }

  private readonly _syncControlState = (): void => {
    const video = this._video();
    const muted = video?.muted ?? true;
    const paused = video?.paused ?? true;
    const currentTime = finiteMediaValue(video?.currentTime);
    const duration = finiteMediaValue(video?.duration);
    const volume = this._volumeControllable
      ? finiteVolume(video?.volume)
      : this._volume;
    const fullscreenActive = isMediaFullscreenActive(
      video,
      this._playerFrame(),
    );
    const pictureInPictureActive = isPictureInPictureActive(video);
    if (
      muted === this._muted &&
      paused === this._paused &&
      currentTime === this._currentTime &&
      duration === this._duration &&
      volume === this._volume &&
      fullscreenActive === this._fullscreenActive &&
      pictureInPictureActive === this._pictureInPictureActive
    ) {
      return;
    }
    this._muted = muted;
    const pausedChanged = paused !== this._paused;
    this._paused = paused;
    this._currentTime = currentTime;
    this._duration = duration;
    this._volume = volume;
    if (!muted && volume > 0) this._lastAudibleVolume = volume;
    this._fullscreenActive = fullscreenActive;
    this._pictureInPictureActive = pictureInPictureActive;
    if (pausedChanged) this._syncRateAcceleration();
    this._emitProgress();
    this.requestUpdate();
  };

  private readonly _toggleMute = (): void => {
    const video = this._video();
    if (!video) return;
    if (video.muted) {
      const restoredVolume = this._lastAudibleVolume ?? 1;
      setMediaElementMuted(video, false);
      if (this._volumeControllable) video.volume = restoredVolume;
    } else {
      if (video.volume > 0) this._lastAudibleVolume = video.volume;
      setMediaElementMuted(video, true);
    }
    if (!video.muted) void playMediaElement(video);
    this._syncControlState();
  };

  private readonly _handleDiagnosticWaiting = (): void => {
    if (this._playbackLoading || this._diagnosticBufferStarted !== undefined)
      return;
    this._diagnosticBufferStarted = performance.now();
    this._playback.recordDiagnostic("recorded_buffering");
  };

  private readonly _handleDiagnosticPlaying = (): void => {
    if (this.controlsMode === "transport-overlay" && !this._transportStarted) {
      this._transportStarted = true;
      this._loadingOverlayRelease?.();
      this._loadingOverlayRelease = undefined;
      this._overlay.reveal();
    }
    if (this._diagnosticBufferStarted !== undefined) {
      this._playback.recordDiagnostic("recorded_resumed", {
        elapsed_ms: performance.now() - this._diagnosticBufferStarted,
      });
      this._diagnosticBufferStarted = undefined;
    }
    this._syncControlState();
  };

  private readonly _handleSeeking = (): void => {
    this._diagnosticSeekStarted = performance.now();
    this._playback.resumeAfterSeek();
    this._syncControlState();
  };

  private readonly _handleSeeked = (): void => {
    if (this._diagnosticSeekStarted !== undefined) {
      this._playback.recordDiagnostic("recorded_seeked", {
        elapsed_ms: performance.now() - this._diagnosticSeekStarted,
      });
      this._diagnosticSeekStarted = undefined;
    }
    this._syncControlState();
    this._emitProgress();
  };

  private readonly _togglePlayback = async (): Promise<void> => {
    const video = this._video();
    if (!video) return;
    if (video.paused) {
      try {
        await playMediaElement(video);
      } catch {
        this._reportError();
      }
    } else video.pause();
    this._syncControlState();
  };

  private _seek(value: number): void {
    const video = this._video();
    if (!video || !Number.isFinite(value)) return;
    video.currentTime = Math.max(
      0,
      Math.min(value, finiteMediaValue(video.duration)),
    );
    this._syncControlState();
  }

  private _setVolume(value: number): void {
    const video = this._video();
    if (!video || !this._volumeControllable || !Number.isFinite(value)) return;
    const volume = finiteVolume(value);
    if (volume === 0 && !video.muted && video.volume > 0) {
      this._lastAudibleVolume = video.volume;
    } else if (volume > 0) {
      this._lastAudibleVolume = volume;
    }
    if (volume === 0) {
      video.volume = 0;
      setMediaElementMuted(video, true);
    } else {
      setMediaElementMuted(video, false);
      video.volume = volume;
    }
    this._syncControlState();
  }

  private _setPlaybackRate(value: number): void {
    const video = this._video();
    if (
      !video ||
      !PLAYBACK_RATES.includes(value as (typeof PLAYBACK_RATES)[number])
    ) {
      return;
    }
    this._playbackRate = value;
    this._applyPlaybackRate(video);
    this.requestUpdate();
  }

  private _applyPlaybackRate(video: HTMLVideoElement): void {
    let nativeRate = this._playbackRate;
    try {
      video.defaultPlaybackRate = nativeRate;
      video.playbackRate = nativeRate;
    } catch {
      nativeRate =
        [...PLAYBACK_RATES]
          .reverse()
          .find((rate) => rate < this._playbackRate) ?? 1;
      video.defaultPlaybackRate = nativeRate;
      video.playbackRate = nativeRate;
    }
    this._nativePlaybackRate = nativeRate;
    this._syncRateAcceleration();
  }

  private _syncRateAcceleration(): void {
    this._stopRateAcceleration();
    const video = this._video();
    if (
      !video ||
      video.paused ||
      this._playbackRate <= this._nativePlaybackRate
    ) {
      return;
    }
    const tick = (timestamp: number): void => {
      if (
        video.paused ||
        this._playbackRate <= this._nativePlaybackRate ||
        !video.isConnected
      ) {
        this._stopRateAcceleration();
        return;
      }
      const previous = this._rateAccelerationTimestamp ?? timestamp;
      const elapsed = Math.min(
        0.25,
        Math.max(0, (timestamp - previous) / 1000),
      );
      this._rateAccelerationTimestamp = timestamp;
      const duration = finiteMediaValue(video.duration);
      if (duration > 0) {
        video.currentTime = Math.min(
          duration,
          video.currentTime +
            elapsed * (this._playbackRate - this._nativePlaybackRate),
        );
      }
      this._rateAccelerationFrame = requestAnimationFrame(tick);
    };
    this._rateAccelerationFrame = requestAnimationFrame(tick);
  }

  private _stopRateAcceleration(): void {
    if (this._rateAccelerationFrame !== undefined) {
      cancelAnimationFrame(this._rateAccelerationFrame);
    }
    this._rateAccelerationFrame = undefined;
    this._rateAccelerationTimestamp = undefined;
  }

  private readonly _decreasePlaybackRate = (): void => {
    const index = PLAYBACK_RATES.indexOf(
      this._playbackRate as (typeof PLAYBACK_RATES)[number],
    );
    this._setPlaybackRate(PLAYBACK_RATES[Math.max(0, index - 1)] ?? 1);
  };

  private readonly _increasePlaybackRate = (): void => {
    const index = PLAYBACK_RATES.indexOf(
      this._playbackRate as (typeof PLAYBACK_RATES)[number],
    );
    this._setPlaybackRate(
      PLAYBACK_RATES[Math.min(PLAYBACK_RATES.length - 1, index + 1)] ?? 1,
    );
  };

  private readonly _selectPlaybackRate = (
    event: CustomEvent<{ readonly item?: HTMLElement & { value?: string } }>,
  ): void => {
    event.stopPropagation();
    const item = event.detail.item;
    this._setPlaybackRate(Number(item?.value ?? item?.getAttribute("value")));
  };

  private readonly _toggleFullscreen = async (): Promise<void> => {
    const video = this._video();
    const playerFrame = this._playerFrame();
    if (!mediaFullscreenSupported(playerFrame, video)) {
      this._reportControlError(
        this.localize("media_player.fullscreen_unsupported"),
      );
      return;
    }
    try {
      await toggleMediaFullscreen(playerFrame, video, true);
    } catch {
      this._reportControlError(this.localize("media_player.fullscreen_failed"));
    }
    this._syncControlState();
  };

  private readonly _togglePictureInPicture = async (): Promise<void> => {
    const video = this._video();
    if (!video) return;
    try {
      await togglePictureInPicture(video);
    } catch {
      this._reportControlError(this.localize("media_player.pip_failed"));
    }
    this._syncControlState();
  };

  private readonly _openCastPicker = async (): Promise<void> => {
    try {
      await promptRemotePlayback(this._video());
    } catch {
      this._reportControlError(this.localize("media_player.cast_failed"));
    }
  };

  private readonly _openAirPlayPicker = (): void => {
    const video = this._video();
    if (!video) return;
    try {
      showAirPlayPicker(video);
    } catch {
      this._reportControlError(this.localize("media_player.airplay_failed"));
    }
  };

  private readonly _handleWirelessPlaybackTargetChanged = (): void => {
    const video = this._video() as
      | (HTMLVideoElement & {
          readonly webkitCurrentPlaybackTargetIsWireless?: boolean;
        })
      | undefined;
    if (!video) return;
    if (video.webkitCurrentPlaybackTargetIsWireless === true) {
      setMediaElementMuted(video, false);
      if (this._volumeControllable) {
        video.volume = this._lastAudibleVolume ?? 1;
      }
      void playMediaElement(video);
      this._syncControlState();
      return;
    }
    if (video.webkitCurrentPlaybackTargetIsWireless === false) {
      queueMicrotask(() => {
        if (this.isConnected && this._video() === video) {
          void playMediaElement(video);
          suspendAirPlay(video);
          this._syncControlState();
        }
      });
    }
  };

  private _overlayDescriptors(
    fullscreenSupported: boolean,
    pipSupported: boolean,
  ): readonly MediaControlDescriptor<RecordedOverlayAction>[] {
    return [
      {
        action: "picture_in_picture",
        active: this._pictureInPictureActive,
        disabled: !pipSupported,
        icon: "pipPopOut",
        label: this.localize(
          this._pictureInPictureActive
            ? "media_player.exit_pip"
            : "media_player.enter_pip",
        ),
      },
      {
        action: "snapshot",
        pending: this._snapshotPending,
        disabled: this._playbackLoading,
        icon: "takeSnapshot",
        label: this.localize(
          this._snapshotPending
            ? "camera.saving_snapshot"
            : "camera.take_snapshot",
        ),
      },
      {
        action: "fullscreen",
        active: this._fullscreenActive,
        disabled: !fullscreenSupported,
        icon: this._fullscreenActive ? "fullscreenExit" : "fullscreen",
        label: this.localize(
          this._fullscreenActive
            ? "media_player.exit_fullscreen"
            : "media_player.enter_fullscreen",
        ),
      },
      {
        action: "mute",
        active: this._muted,
        icon: this._muted ? "volumeOff" : "volumeOn",
        label: this.localize(this._muted ? "camera.unmute" : "camera.mute"),
      },
    ];
  }

  private readonly _handleOverlayControl = (
    event: CustomEvent<MediaControlEventDetail<RecordedOverlayAction>>,
  ): void => {
    event.stopPropagation();
    this.performControl(event.detail.action);
  };

  private async _saveSnapshot(): Promise<void> {
    if (this._snapshotPending) return;
    this._snapshotPending = true;
    this.requestUpdate();
    try {
      downloadSnapshot(
        await (this.snapshotCapture?.() ?? this.captureFrame()),
        this.request?.timeline?.entityId,
      );
    } catch {
      this._reportControlError(this.localize("camera.snapshot_failed"));
    } finally {
      this._snapshotPending = false;
      this.requestUpdate();
    }
  }

  private readonly _handleTransport = (
    event: CustomEvent<RecordedVideoTransportEventDetail>,
  ): void => {
    event.stopPropagation();
    if (this.controlsMode === "transport-overlay") this._overlay.reveal();
    const { action, value } = event.detail;
    if (action === "toggle_details") this._setDetailsOpen(!this._detailsOpen);
    else if (action === "airplay") this._openAirPlayPicker();
    else if (action === "cast") void this._openCastPicker();
    else if (action === "toggle_play") void this._togglePlayback();
    else if (action === "toggle_mute") this._toggleMute();
    else if (action === "fullscreen") void this._toggleFullscreen();
    else if (action === "picture_in_picture") {
      void this._togglePictureInPicture();
    } else if (action === "seek" && value !== undefined) this._seek(value);
    else if (action === "volume" && value !== undefined) this._setVolume(value);
  };

  private readonly _handleTransportPointerDown = Object.assign(
    (event: PointerEvent): void => {
      if (this.controlsMode !== "transport-overlay") return;
      this._overlay.handlePointerDown(event);
      this._transportInteractionRelease ??= this._overlay.hold();
    },
    { capture: true },
  );

  private readonly _handleTransportPointerEnd = Object.assign(
    (event: PointerEvent): void => {
      this._transportInteractionRelease?.();
      this._transportInteractionRelease = undefined;
      const target = event.composedPath()[0];
      if (event.pointerType === "touch" && target instanceof HTMLElement)
        target.blur();
    },
    { capture: true },
  );

  private _syncTransportVisibility(): void {
    const element =
      this.controlsMode === "transport-overlay"
        ? (this.renderRoot.querySelector<HTMLElement>(".transport-row") ??
          undefined)
        : undefined;
    const visible = this._overlay.visible;
    if (
      element === this._transportElement &&
      visible === this._transportVisible
    )
      return;
    const first = element !== this._transportElement;
    this._transportMotion.stop();
    this._transportElement = element;
    this._transportVisible = visible;
    if (!element) return;
    const target = visible ? "translateY(0%)" : "translateY(100%)";
    element.style.visibility = "visible";
    if (first) {
      element.style.transform = target;
      if (!visible) element.style.visibility = "hidden";
      return;
    }
    this._transportMotion.start(
      element,
      { transform: target },
      {
        duration: motionDurations.settle,
        ease: motionEasings.standard,
        onComplete: () => {
          if (
            element !== this._transportElement ||
            visible !== this._transportVisible
          )
            return;
          this._transportMotion.cancel();
          element.style.transform = target;
          element.style.visibility = visible ? "visible" : "hidden";
        },
      },
    );
  }

  private _setDetailsOpen(open: boolean): void {
    if (!open) {
      this._detailsSheet.requestClose();
      return;
    }
    this._detailsOpen = true;
    this._detailsRelease ??= this._overlay.hold();
    this.requestUpdate();
  }

  private _resetDetails(): void {
    this._detailsSheet.deactivate();
    this._detailsOpen = false;
    this._detailsRelease?.({ scheduleHide: false });
    this._detailsRelease = undefined;
  }

  private _finishDetailsClose(): void {
    this._detailsOpen = false;
    this._detailsRelease?.();
    this._detailsRelease = undefined;
    this.requestUpdate();
    this.renderRoot
      .querySelector<HTMLElement>(".transport-row")
      ?.shadowRoot?.querySelector<HTMLButtonElement>(".details-toggle")
      ?.focus({ preventScroll: true });
  }

  private readonly _handleDetailsKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    event.preventDefault();
    this._detailsSheet.requestClose();
  };

  private _syncDetailsVisibility(): void {
    const viewport =
      this.renderRoot.querySelector<HTMLElement>(".details-viewport");
    if (!viewport) return;
    viewport.style.visibility = this._detailsOpen ? "visible" : "hidden";
    if (this._detailsOpen) this._detailsSheet.open();
  }

  private _syncMediaCapabilities(): void {
    const controllable = mediaElementVolumeControllable(this._video());
    if (controllable === this._volumeControllable) return;
    this._volumeControllable = controllable;
    if (controllable) this._volume = finiteVolume(this._video()?.volume);
    queueMicrotask(() => {
      if (this.isConnected) this.requestUpdate();
    });
  }

  private readonly _handleRecordingScrubber = async (
    event: CustomEvent<RecordingScrubberEventDetail>,
  ): Promise<void> => {
    event.stopPropagation();
    const timeline = this.request?.timeline;
    if (event.detail.action === "set_segment_start") {
      if (timeline && event.detail.timestamp !== undefined) {
        await this._restoreOriginalPlayback(this._previewTimestamp());
        this._segment.setStart(event.detail.timestamp, timeline);
      }
      return;
    }
    if (event.detail.action === "set_segment_end") {
      if (timeline && event.detail.timestamp !== undefined) {
        await this._restoreOriginalPlayback(this._previewTimestamp());
        this._segment.setEnd(event.detail.timestamp, timeline);
      }
      return;
    }
    if (event.detail.action === "toggle_play") {
      void this._togglePlayback();
      return;
    }
    if (!timeline || event.detail.timestamp === undefined) return;
    this._seek(
      recordingTimestampToMediaTime(
        event.detail.timestamp,
        this._duration,
        this._segmentPreviewTimeline ?? timeline,
      ),
    );
    if (event.detail.action === "seek_and_play") {
      const video = this._video();
      if (video) void playMediaElement(video).catch(() => this._reportError());
    }
  };

  private readonly _handleSegmentManager = async (
    event: CustomEvent<RecordingSegmentManagerAction>,
  ): Promise<void> => {
    event.stopPropagation();
    const timeline = this.request?.timeline;
    if (!timeline) return;
    if (event.detail === "cancel") {
      await this._restoreOriginalPlayback(this._segment.selection?.startTime);
      this._segment.cancel();
      this._emitSegmentState();
    } else if (event.detail === "reset") {
      await this._restoreOriginalPlayback(this._segment.selection?.startTime);
      this._segment.reset(timeline);
    } else if (event.detail === "download") {
      void this._segment.download(timeline);
    } else if (event.detail === "export") {
      const request = this.request;
      if (request) void this._segment.export(timeline, request.id);
    } else {
      if (this._segmentPreviewActive) {
        await this._restoreOriginalPlayback(this._previewTimestamp());
        return;
      }
      const selection = this._segment.beginPreview();
      if (!selection) return;
      const video = this._video();
      const request = this.request;
      if (!video || !request) return;
      const generation = ++this._segmentPreviewGeneration;
      const media = await this._segment.resolvePreview(timeline);
      if (
        !media ||
        generation !== this._segmentPreviewGeneration ||
        selection !== this._segment.selection
      ) {
        return;
      }
      this._segmentPreviewActive = true;
      this._segmentPreviewTimeline = segmentPreviewTimeline(
        timeline,
        selection,
      );
      this.requestUpdate();
      this._setPlaybackLoading(true);
      await this._playback.load(video, {
        ...request,
        id: `${request.id}:segment:${selection.startTime}:${selection.endTime}`,
        preferredTransport: media.preferred_transport,
        sources: media.playback_sources,
      });
      this._applyPlaybackRate(video);
      if (generation !== this._segmentPreviewGeneration) return;
      try {
        await playMediaElement(video);
      } catch {
        this._reportControlError(
          this.localize("recording_segments.preview_failed"),
        );
      }
    }
  };

  private readonly _handleSegmentPreviewEnded = (): void => {
    if (!this._segmentPreviewActive) return;
    this._syncControlState();
  };

  private async _restoreOriginalPlayback(timestamp?: number): Promise<void> {
    const wasActive = this._segmentPreviewActive;
    this._segmentPreviewActive = false;
    this._segmentPreviewTimeline = undefined;
    this._segmentPreviewGeneration += 1;
    if (!wasActive) return;
    const video = this._video();
    const request = this.request;
    const timeline = request?.timeline;
    if (!video || !request || !timeline) return;
    this._setPlaybackLoading(true);
    await this._playback.load(video, request);
    this._applyPlaybackRate(video);
    if (timestamp !== undefined) {
      video.currentTime = recordingTimestampToMediaTime(
        timestamp,
        finiteMediaValue(video.duration),
        timeline,
      );
    }
    video.pause();
    this._syncControlState();
  }

  private _previewTimestamp(): number | undefined {
    const timeline = this._segmentPreviewTimeline;
    if (!this._segmentPreviewActive || !timeline) return undefined;
    return mediaTimeToRecordingTimestamp(
      this._currentTime,
      this._duration,
      timeline,
    );
  }

  private _reportError(): void {
    if (this._playbackFailed) return;
    this._playbackFailed = true;
    this._fallbackPlayback = false;
    this._playback.stop(this._video());
    this._stopRateAcceleration();
    this._setPlaybackLoading(false);
    this.requestUpdate();
    this.dispatchEvent(
      new CustomEvent(RECORDED_MEDIA_ERROR_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  }

  private get _fallbackImageUrl(): string | undefined {
    const urls = [
      ...(this.request?.fallbackImageUrls ?? []),
      this.request?.posterUrl,
    ]
      .filter((url): url is string => Boolean(url))
      .map((url) => this.api?.resolveUrl(url) ?? url);
    return urls.find((url) => !this._failedFallbackImages.has(url));
  }

  private _renderPlaybackNotice() {
    if (!this._playbackFailed && !this._fallbackPlayback) return null;
    return staticHtml`<div class="playback-notice" role="status" aria-live="polite">
      <strong>${this.localize(this._playbackFailed ? "media_player.video_unavailable" : "media_player.fallback_playback")}</strong>
      <span>${this.localize(
        this._playbackFailed
          ? this._loadedFallbackImage
            ? "media_player.still_fallback"
            : "media_player.load_failed"
          : "media_player.fallback_detail",
      )}</span>
    </div>`;
  }

  private _renderFallbackImage() {
    const url = this._fallbackImageUrl;
    return staticHtml`<div class="unavailable-placeholder" aria-hidden="true">${renderIcon("camera")}</div>
      ${
        url
          ? keyed(
              url,
              staticHtml`<img class=${`fallback-image${this._loadedFallbackImage === url ? " loaded" : ""}`}
        src=${url} alt=${this.request?.title ?? ""} draggable="false"
        @load=${(event: Event) => this._handleFallbackImage(event, url, true)}
        @error=${(event: Event) => this._handleFallbackImage(event, url, false)} />`,
            )
          : null
      }`;
  }

  private _handleFallbackImage(
    event: Event,
    url: string,
    loaded: boolean,
  ): void {
    const image = event.currentTarget;
    if (
      !this.isConnected ||
      !this._playbackFailed ||
      url !== this._fallbackImageUrl ||
      image !== this.renderRoot.querySelector(".fallback-image") ||
      !(image instanceof HTMLImageElement)
    )
      return;
    if (loaded && image.naturalWidth > 0 && image.naturalHeight > 0) {
      this._loadedFallbackImage = url;
      this._zoom.setMediaDimensions(image.naturalWidth, image.naturalHeight);
      this.dispatchEvent(
        new CustomEvent<RecordedMediaDimensions>(
          RECORDED_MEDIA_DIMENSIONS_EVENT,
          {
            bubbles: true,
            composed: true,
            detail: { width: image.naturalWidth, height: image.naturalHeight },
          },
        ),
      );
    } else {
      this._loadedFallbackImage = undefined;
      this._failedFallbackImages.add(url);
    }
    this.requestUpdate();
  }

  private _emitSegmentState(): void {
    this.dispatchEvent(
      new CustomEvent(RECORDING_SEGMENT_STATE_EVENT, {
        bubbles: true,
        composed: true,
        detail: { active: this._segment.active },
      }),
    );
  }

  private _reportControlError(message: string): void {
    this.dispatchEvent(
      new CustomEvent(RECORDED_MEDIA_ERROR_EVENT, {
        bubbles: true,
        composed: true,
        detail: { message },
      }),
    );
  }

  private _dispatchExport(intent: RecordedMediaExportIntent): void {
    this.dispatchEvent(
      new CustomEvent<RecordedMediaExportIntent>(RECORDED_MEDIA_EXPORT_EVENT, {
        bubbles: true,
        composed: true,
        detail: intent,
      }),
    );
  }

  static styles = recordedVideoPlayerStyles;
}

function finiteMediaValue(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}

function finiteVolume(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : 1;
}

function formatPlaybackRate(value: number): string {
  return `${value}×`;
}

function stopPropagation(event: Event): void {
  event.stopPropagation();
}

function recordingTimestampToMediaTime(
  timestamp: number,
  mediaDuration: number,
  timeline: RecordingTimeline,
): number {
  const total = recordingTimelineMediaDuration(timeline);
  if (total <= 0) return 0;
  let offset = total;
  for (const span of timeline.spans) {
    if (timestamp <= span.startTime) {
      offset = span.mediaOffset;
      break;
    }
    if (timestamp < span.endTime) {
      offset = span.mediaOffset + timestamp - span.startTime;
      break;
    }
  }
  return offset * (mediaDuration > 0 ? mediaDuration / total : 1);
}

function mediaTimeToRecordingTimestamp(
  mediaTime: number,
  mediaDuration: number,
  timeline: RecordingTimeline,
): number {
  const total = recordingTimelineMediaDuration(timeline);
  if (total <= 0 || timeline.spans.length === 0) return timeline.startTime;
  const normalized = Math.max(
    0,
    Math.min(
      total,
      mediaTime * (mediaDuration > 0 ? total / mediaDuration : 1),
    ),
  );
  for (const span of timeline.spans) {
    const spanDuration = span.endTime - span.startTime;
    if (normalized <= span.mediaOffset + spanDuration) {
      return span.startTime + Math.max(0, normalized - span.mediaOffset);
    }
  }
  return timeline.spans[timeline.spans.length - 1]?.endTime ?? timeline.endTime;
}

function recordingTimelineMediaDuration(timeline: RecordingTimeline): number {
  const last = timeline.spans[timeline.spans.length - 1];
  return last ? last.mediaOffset + last.endTime - last.startTime : 0;
}

function segmentPreviewTimeline(
  timeline: RecordingTimeline,
  selection: RecordingSegmentSelection,
): RecordingTimeline {
  let mediaOffset = 0;
  const spans = timeline.selectionSpans.flatMap((span) => {
    const startTime = Math.max(span.startTime, selection.startTime);
    const endTime = Math.min(span.endTime, selection.endTime);
    if (endTime <= startTime) return [];
    const previewSpan = { startTime, endTime, mediaOffset };
    mediaOffset += endTime - startTime;
    return [previewSpan];
  });
  return {
    ...timeline,
    endTime: selection.endTime,
    markers: timeline.markers.filter(
      (marker) =>
        marker.endTime > selection.startTime &&
        marker.startTime < selection.endTime,
    ),
    spans,
    startTime: selection.startTime,
  };
}

if (!customElements.get(RECORDED_VIDEO_PLAYER_TAG)) {
  customElements.define(RECORDED_VIDEO_PLAYER_TAG, RecordedVideoPlayer);
}

declare global {
  interface HTMLElementTagNameMap {
    [RECORDED_VIDEO_PLAYER_TAG]: RecordedVideoPlayer;
  }
}

/** Day-list selection can change while the same finite recording stays loaded. */
function sameHistoryRecording(
  previous: RecordedMediaRequest | undefined,
  current: RecordedMediaRequest | undefined,
): boolean {
  return Boolean(
    previous?.history &&
    current?.history &&
    previous.id === current.id &&
    previous.history.entityId === current.history.entityId &&
    previous.kind === current.kind &&
    previous.preferredTransport === current.preferredTransport &&
    previous.sources.length === current.sources.length &&
    previous.sources.every((source, index) => {
      const next = current.sources[index]!;
      return (
        source.url === next.url &&
        source.transport === next.transport &&
        source.content_type === next.content_type &&
        Boolean(source.remote_playback_only) ===
          Boolean(next.remote_playback_only)
      );
    }),
  );
}
