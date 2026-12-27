import {
  DEFAULT_LIVE_SNAPSHOT_INTERVAL,
  type LiveSnapshotInterval,
} from "../../../core/config";
import type { HomeAssistant } from "../../../core/home-assistant";
import { html, LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_CONTROLS_TAG,
  CAMERA_GROUP_VIEW_TAG,
  CAMERA_OVERLAY_VISIBILITY_EVENT,
  CAMERA_SUSPEND_DIALOG_TAG,
  CAMERA_RECORDING_DIALOG_TAG,
  CAMERA_RECORDING_CONFIRM_EVENT,
  CAMERA_RECORDING_CANCEL_EVENT,
  CAMERA_VIEW_TAG,
  CAMERA_VIEW_SESSION_CHANGE_EVENT,
  CAMERA_SURFACE_ACTIVATION_EVENT,
  CAMERA_LIVE_PRESENTATION_TAG,
  MEDIA_OVERLAY_INTERACTION_EVENT,
  MEDIA_VOLUME_CHANGE_EVENT,
} from "../../../core/constants";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import {
  isMediaFullscreenActive,
  mediaFullscreenSupported,
  toggleMediaFullscreen,
} from "../../../core/fullscreen";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { pictureInPictureMethod } from "../../../core/picture-in-picture";
import { renderIcon } from "../../../ui/icons";
import { releaseTouchFocus } from "../../../ui/controls/control-interaction";
import { MediaOverlayVisibilityController } from "../../../ui/media-overlay/visibility.controller";
import { mediaInteractionOriginatesFromControl } from "../../../ui/zoom";
import { mediaOverlayControlButtonStyles } from "../../../ui/controls/overlay-control.styles";
import type { CameraSessionContext } from "../../camera-session-context";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../../../core/config";
import type { CameraControlEventDetail } from "../../camera-presentation/controls-overlay";
import "../../camera-presentation/controls-overlay";
import type { CameraView } from "../../camera-presentation/camera-view";
import "../../camera-presentation/camera-view";
import { CameraRecordingController } from "../../camera-presentation/recording.controller";
import { downloadSnapshot } from "../../../ui/media-overlay/frame-capture";
import type { CameraToastRequestDetail } from "../../camera-presentation/live/presentation";
import type { CameraSuspendConfirmDetail } from "../../camera-presentation/suspend-dialog";
import "../../camera-presentation/suspend-dialog";
import "../../camera-presentation/recording-dialog";
import type { CameraRecordingConfirmDetail } from "../../camera-presentation/recording-dialog";
import { MediaSourceStatusController } from "../../../ui/media-source-status.controller";
import { mediaSourceStatusStyles } from "../../../ui/media-source-status.styles";
import { cameraGroupViewStyles } from "./camera-group-view.styles";
import { VisibilityMotion } from "../../../ui/motion";
import { recordingLoadingStyles } from "../../camera-presentation/recording.styles";
import { stageResizeHandleStyles } from "../../../ui/media-overlay/stage-resize-handle.styles";
import {
  CameraStageResizeController,
  CameraStageSizeEventController,
  DEFAULT_CAMERA_STAGE_HEIGHT_RATIO,
  type CameraStageResizeInteraction,
  type CameraStageSize,
} from "../../camera-presentation/stage-resize.controller";

export type CameraGroupMode = "combined" | "main" | "secondary";

export interface GroupCameraItem {
  readonly homeAssistantElements?: unknown;
  readonly available: boolean;
  readonly connection: LiveConnectionType;
  readonly entityId: string;
  readonly frigateFallback?: FrigateFallbackTransport;
  readonly frigateStream?: string;
  readonly lowLatencyHls: boolean;
  readonly label: string;
  readonly posterUrl?: string;
  readonly startUnmutedPcTablet: boolean;
  readonly startUnmutedPhone: boolean;
}

const volumeChangeEvent = unsafeStatic(MEDIA_VOLUME_CHANGE_EVENT);
const controlsTag = unsafeStatic(CAMERA_CONTROLS_TAG);
const mediaOverlayInteractionEvent = unsafeStatic(
  MEDIA_OVERLAY_INTERACTION_EVENT,
);
const surfaceActivationEvent = unsafeStatic(CAMERA_SURFACE_ACTIVATION_EVENT);
const viewSessionChangeEvent = unsafeStatic(CAMERA_VIEW_SESSION_CHANGE_EVENT);
const recordingDialogTag = unsafeStatic(CAMERA_RECORDING_DIALOG_TAG);
const recordingConfirmEvent = unsafeStatic(CAMERA_RECORDING_CONFIRM_EVENT);
const recordingCancelEvent = unsafeStatic(CAMERA_RECORDING_CANCEL_EVENT);
const suspendDialogTag = unsafeStatic(CAMERA_SUSPEND_DIALOG_TAG);

export class CameraGroupView extends LitElement {
  public hass?: HomeAssistant;
  public static properties = {
    getFullscreenContainer: { attribute: false },
    hass: { attribute: false },
    active: { attribute: false, type: Boolean },
    api: { attribute: false },
    cameraSession: { attribute: false },
    cameras: { attribute: false },
    classifications: { attribute: false },
    layout: { attribute: false },
    localize: { attribute: false },
    mode: { attribute: false },
    presentationId: { attribute: false },
    preview: { attribute: false, type: Boolean },
    showSourceBadge: { attribute: false, type: Boolean },
    stageHeightRatio: { attribute: false, type: Number },
    snapshotInterval: { attribute: false },
    stageResized: { attribute: false, type: Boolean },
  };

  private readonly _recording = new CameraRecordingController(this, (message) =>
    this._requestToast(
      "error",
      message ?? this.localize("media_player.load_failed"),
      "recording-stage",
    ),
  );
  private _audioFocus: 0 | 1 = 0;
  private readonly _sources = [0, 1].map(
    (index) =>
      new MediaSourceStatusController(
        this,
        `.feed-action-set[data-feed-index="${index}"] .source-indicator`,
      ),
  );
  private get _combined(): boolean {
    return !CLIENT_PROFILE.isPhone && this.mode === "combined";
  }
  private _fullscreenActive = false;
  private readonly _overlay = new MediaOverlayVisibilityController(this, {
    revealOnPointerDown: false,
    onVisibilityChange: (visible) => this._emitOverlayVisibility(visible),
  });
  private readonly _feedActionsMotion = new VisibilityMotion();
  private readonly _holdStreamPickerOverlay = () => this._overlay.hold();
  private _snapshotPending = false;
  private _touchSurfaceActivation = false;
  private _suspendDialogActive = false;
  private _recordingDialogActive = false;
  private _recordingDialogWasRecording = false;
  private _recordingDialogScope = "";
  private readonly _stageSizeEvents = new CameraStageSizeEventController(this);
  private readonly _stageResize = new CameraStageResizeController(
    this,
    (interaction) => this._handleStageResizeInteraction(interaction),
    undefined,
    (size) => this._handleStageSizeChange(size),
  );

  public getFullscreenContainer?: (
    prepare?: boolean,
  ) => HTMLElement | undefined;

  public active = false;
  public api?: HomeAssistantApi;
  public cameraSession?: CameraSessionContext;
  public cameras: readonly [GroupCameraItem, GroupCameraItem] | readonly [] =
    [];
  public classifications: ReadonlyMap<string, "alert" | "detection"> =
    new Map();
  public layout: "side_by_side" | "stacked" = "side_by_side";
  public localize: LocalizeFunction = englishLocalize;
  public mode: CameraGroupMode = "combined";
  public presentationId?: string;
  public preview = false;
  public showSourceBadge = true;
  public stageHeightRatio = DEFAULT_CAMERA_STAGE_HEIGHT_RATIO;
  public snapshotInterval: LiveSnapshotInterval =
    DEFAULT_LIVE_SNAPSHOT_INTERVAL;
  public stageResized = false;

  protected render() {
    const [main, secondary] = this.cameras;
    if (!main || !secondary) return html``;
    const phone = CLIENT_PROFILE.isPhone;
    const visibleIndex = this.mode === "secondary" ? 1 : 0;
    const combined = this._combined;
    const focus = this._audioFocus === 1 ? this._secondaryView : this._mainView;
    const visible = this._overlay.visible;
    return staticHtml`<div
      class=${this._recording.active ? "group recorded media-overlay-layout" : "group media-overlay-layout"}
      @${viewSessionChangeEvent}=${this._handleSessionChanged}
      @pointerenter=${this._handlePointerEnter}
      @pointermove=${this._handlePointerMove}
      @pointerleave=${this._handlePointerLeave}
      @pointerdown=${this._handlePointerDown}
      @pointerup=${this._handlePointerEnd}
      @pointercancel=${this._handlePointerCancel}
      @click=${this._handleClick}
      @${surfaceActivationEvent}=${this._handleSurfaceActivation}
      @focusin=${this._overlay.handleFocusIn}
      @focusout=${this._overlay.handleFocusOut}
    >
      <div ?inert=${this._recording.active} class=${`feeds ${
        combined
          ? this.layout === "stacked"
            ? "stacked"
            : "side-by-side"
          : "solo"
      }`}>
        ${[main, secondary].map((camera, index) => {
          const shown = combined || index === visibleIndex;
          const classification = this.classifications.get(camera.entityId);
          return staticHtml`<div class=${[
            "feed",
            shown ? "visible-mobile" : "hidden",
            classification ? `activity-${classification}` : "",
          ]
            .filter(Boolean)
            .join(" ")}>
            <wzc-camera-view
              .active=${this.active && this._audioFocus === index}
              .connect=${this.active && shown}
              .controlsEnabled=${false}
              .sourceStatusEnabled=${!combined && this.showSourceBadge}
              .stillBackdrop=${combined}
              .publishSession=${false}
              .resizeEnabled=${false}
              .hass=${this.hass} .homeAssistantElements=${shown ? camera.homeAssistantElements : undefined}
              .api=${this.api}
              .available=${camera.available}
              .connection=${camera.connection}
              .entityId=${camera.entityId}
              .frigateFallback=${camera.frigateFallback}
              .frigateStream=${camera.frigateStream}
              .interactionActive=${this.active}
              .lowLatencyHls=${camera.lowLatencyHls}
              .label=${camera.label}
              .localize=${this.localize}
              .overlayInteractionEnabled=${false}
              .overlayVisible=${visible}
              .discardSessionsOnDisconnect=${this.preview}
              .posterUrl=${camera.posterUrl}
              .snapshotInterval=${this.snapshotInterval}
              .startUnmutedPcTablet=${camera.startUnmutedPcTablet}
              .startUnmutedPhone=${camera.startUnmutedPhone}
            ></wzc-camera-view>
          </div>`;
        })}
      </div>
      ${this._recording.element}
      ${this._recording.renderLoading()}
      ${this._recording.active ? null : this._renderGroupActions(phone, visibleIndex, visible)}
      <${controlsTag}
        class="group-controls"
        .combined=${combined}
        .visible=${visible}
        .cameraSession=${this.cameraSession}
        .entityId=${this.cameras[0]?.entityId}
        .mediaAvailable=${Boolean(focus?.activeVideo)}
        .volume=${focus?.volume ?? 1}
        .volumeControllable=${focus?.volumeControllable ?? false}
        .holdOverlay=${this._holdOverlay}
        @${volumeChangeEvent}=${this._handleVolumeChange}
        .fullscreenActive=${this._fullscreenActive}
        .fullscreenSupported=${this._fullscreenSupported(focus?.activeVideo)}
        .muted=${focus?.getSession()?.muted ?? true}
        .localize=${this.localize}
        .pictureInPictureSupported=${Boolean(
          pictureInPictureMethod(focus?.activeVideo),
        )}
        .recordingSupported=${!combined && !this._recording.active && this._visibleViews.length > 0 && this._visibleViews.every((view) => view.recordingSupported)}
        .recordingActive=${this._visibleViews.some((view) => view.recordingActive)}
        .recordingPending=${this._visibleViews.some((view) => view.recordingPending)}
        .recordingAvailable=${this._visibleViews.every((view) => view.recordingAvailable)}
        .snapshotPending=${this._snapshotPending}
        .suspendPending=${this._visibleViews.some((view) => view.suspendPending)}
        .suspendSupported=${
          !combined &&
          this._visibleViews.length > 0 &&
          this._visibleViews.every((view) => view.suspendSupported)
        }
        .suspended=${
          this._visibleViews.length > 0 &&
          this._visibleViews.every((view) => view.suspended)
        }
        @camera-control=${this._handleControl}
        @${mediaOverlayInteractionEvent}=${this._revealOverlay}
      ></${controlsTag}>
      <${recordingDialogTag} .active=${this._recordingDialogActive} .currentRecording=${this._visibleViews.some((view) => view.recordingActive)}
        .pending=${this.recordingPending} .localize=${this.localize} .locale=${this.api?.locale} .timers=${this._visibleViews.flatMap((view) => view.recordingTimers.map((timer) => ({ ...timer, label: this._visibleViews.length > 1 ? view.label : undefined })))}
        @${recordingConfirmEvent}=${this._confirmRecording} @${recordingCancelEvent}=${this._cancelRecording}></${recordingDialogTag}>
      <${suspendDialogTag}
        .active=${this._suspendDialogActive}
        .currentSuspended=${this._visibleViews.every((view) => view.suspended)}
        .pending=${this._visibleViews.some((view) => view.suspendPending)}
        .localize=${this.localize}
        @camera-suspend-cancel=${this._cancelSuspend}
        @camera-suspend-confirm=${this._confirmSuspend}
      ></${suspendDialogTag}>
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
        ?hidden=${!this.active}
        @pointerdown=${this._stageResize.handlePointerDown}
        @pointermove=${this._stageResize.handlePointerMove}
        @pointerup=${this._stageResize.handlePointerUp}
        @pointercancel=${this._stageResize.handlePointerCancel}
        @lostpointercapture=${this._stageResize.handleLostPointerCapture}
        @keydown=${this._stageResize.handleKeyDown}
      >
        ${renderIcon("chevronDown")}
      </button>
    </div>`;
  }

  protected updated(): void {
    const feedActions =
      this.renderRoot.querySelector<HTMLElement>(".feed-actions") ?? undefined;
    this._feedActionsMotion.update(
      feedActions,
      feedActions?.classList.contains("visible") ?? false,
    );
    this._stageResize.observe(
      this.renderRoot.querySelector<HTMLElement>(".group") ?? undefined,
      this.renderRoot.querySelector<HTMLButtonElement>(
        ".stage-resize-handle",
      ) ?? undefined,
    );
    this._syncChildPresentationScale({
      heightRatio: this.stageHeightRatio,
      resized: this.stageResized,
    });
    this._publishSession();
    this.dispatchEvent(
      new CustomEvent(CAMERA_VIEW_SESSION_CHANGE_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected willUpdate(): void {
    const ids = this.active
      ? this.cameras
          .filter(
            (_, index) =>
              (!CLIENT_PROFILE.isPhone && this.mode === "combined") ||
              index === (this.mode === "secondary" ? 1 : 0),
          )
          .map((camera) => camera.entityId)
      : [];
    if (this._combined) {
      this._suspendDialogActive = false;
      this._recordingDialogActive = false;
    }
    if (
      this._recordingDialogActive &&
      (this._recordingDialogScope !== ids.join("\u0000") ||
        (this._recording.active && !this.recordingActive) ||
        (this._recordingDialogWasRecording && !this.recordingActive))
    )
      this._recordingDialogActive = false;
    if (this._recordingDialogActive && this.recordingActive)
      this._recordingDialogWasRecording = true;
    this._recording.configure(
      this.cameraSession,
      ids,
      this.api,
      this.localize,
      true,
    );
    this._overlay.setActive(this.active && !this._recording.active);
    this._stageResize.setActive(this.active);
    this._stageResize.configure(this.cameras[0]?.entityId);
    this._stageResize.setSize({
      heightRatio: this.stageHeightRatio,
      resized: this.stageResized,
    });
    if (this.mode === "main") this._audioFocus = 0;
    else if (this.mode === "secondary") this._audioFocus = 1;
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      CAMERA_OVERLAY_VISIBILITY_EVENT,
      this._handleOverlayVisibility as EventListener,
    );
    document.addEventListener("fullscreenchange", this._syncFullscreenState);
    document.addEventListener(
      "webkitfullscreenchange",
      this._syncFullscreenState,
    );
  }

  public disconnectedCallback(): void {
    this._feedActionsMotion.disconnect();
    this.removeEventListener(
      CAMERA_OVERLAY_VISIBILITY_EVENT,
      this._handleOverlayVisibility as EventListener,
    );
    document.removeEventListener("fullscreenchange", this._syncFullscreenState);
    document.removeEventListener(
      "webkitfullscreenchange",
      this._syncFullscreenState,
    );
    this._touchSurfaceActivation = false;
    this.cameraSession?.clear(this);
    super.disconnectedCallback();
  }

  public getStageRect(): DOMRectReadOnly | undefined {
    return this.renderRoot
      .querySelector<HTMLElement>(".group")
      ?.getBoundingClientRect();
  }

  private get _views(): readonly CameraView[] {
    return [...this.renderRoot.querySelectorAll<CameraView>(CAMERA_VIEW_TAG)];
  }

  private get _mainView(): CameraView | undefined {
    return this._views[0];
  }

  private get _secondaryView(): CameraView | undefined {
    return this._views[1];
  }

  private get _visibleViews(): readonly CameraView[] {
    const phone = CLIENT_PROFILE.isPhone;
    if (!phone && this.mode === "combined") return this._views;
    return [
      this.mode === "secondary" ? this._secondaryView : this._mainView,
    ].filter((view): view is CameraView => Boolean(view));
  }

  public get liveSource() {
    if (this._combined || this._recording.active) return undefined;
    return (this.mode === "secondary" ? this._secondaryView : this._mainView)
      ?.liveSource;
  }

  private _publishSession(): void {
    if (!this.active) {
      this.cameraSession?.clear(this);
      return;
    }
    const main = this._mainView?.getSession();
    const focus = (
      this._audioFocus === 1 ? this._secondaryView : this._mainView
    )?.getSession();
    if (!main || !focus) return;
    this.cameraSession?.publish(this, {
      ...main,
      muted: focus.muted,
      recordedPlayback: this._recording.active,
      overlayVisible: this._overlay.visible,
      overlayOwner: this,
      getViewportRect: () => this.getBoundingClientRect(),
      holdOverlay: () => this._overlay.hold(),
      revealOverlay: () => this._revealOverlay(),
      setMuted: (muted) =>
        (this._audioFocus === 1 ? this._secondaryView : this._mainView)
          ?.getSession()
          ?.setMuted(muted),
    });
  }

  private readonly _handleSessionChanged = (event: Event): void => {
    event.stopPropagation();
    this._publishSession();
    this.requestUpdate();
  };

  private readonly _handleOverlayVisibility = (
    event: CustomEvent<{ key: string; visible: boolean }>,
  ): void => {
    if (event.target === this) return;
    if (!this.cameras.some(({ entityId }) => entityId === event.detail.key))
      return;
    // Each child owns only its source badge and independent zoom state. The
    // grouped stage is the single owner of shared overlay visibility.
    event.stopPropagation();
  };

  private readonly _handlePointerEnter = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._overlay.handlePointerEnter(event);
  };

  private readonly _handlePointerMove = (event: PointerEvent): void => {
    this._overlay.handlePointerMove(event);
  };

  private readonly _handlePointerDown = (event: PointerEvent): void => {
    this._touchSurfaceActivation = false;
    if (event.pointerType !== "touch") {
      this._overlay.handlePointerDown(event);
      return;
    }
    if (mediaInteractionOriginatesFromControl(event)) return;
    this._touchSurfaceActivation = true;
  };

  private readonly _handlePointerEnd = (event: PointerEvent): void => {
    this._overlay.handlePointerEnd(event);
  };

  private readonly _handlePointerCancel = (event: PointerEvent): void => {
    this._touchSurfaceActivation = false;
    this._overlay.handlePointerEnd(event);
  };

  private readonly _handleSurfaceActivation = (
    event: CustomEvent<{
      input: "pointer" | "touch";
      doubleActivation: boolean;
    }>,
  ): void => {
    event.stopPropagation();
    if (event.detail.doubleActivation) this._overlay.dismissFromSurface();
    else this._overlay.toggleFromSurface(event.detail.input);
  };
  private readonly _handleClick = (event: MouseEvent): void => {
    if (
      mediaInteractionOriginatesFromControl(event) ||
      event
        .composedPath()
        .some(
          (node) =>
            node instanceof HTMLElement &&
            node.localName === CAMERA_LIVE_PRESENTATION_TAG,
        )
    )
      return;
    if (this._touchSurfaceActivation) {
      this._touchSurfaceActivation = false;
      this._overlay.revealFromTouch();
      return;
    }
    this._overlay.reveal();
  };

  private readonly _handlePointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._overlay.handlePointerLeave(event);
  };

  private readonly _holdOverlay = (): (() => void) => this._overlay.hold();
  private readonly _handleVolumeChange = (event: CustomEvent<number>): void => {
    event.stopPropagation();
    (this._audioFocus === 1 ? this._secondaryView : this._mainView)?.setVolume(
      event.detail,
    );
  };

  private readonly _revealOverlay = (): void => {
    this._overlay.reveal();
  };

  private _emitOverlayVisibility(visible: boolean): void {
    if (!this.presentationId) return;
    this.dispatchEvent(
      new CustomEvent(CAMERA_OVERLAY_VISIBILITY_EVENT, {
        bubbles: true,
        composed: true,
        detail: { key: this.presentationId, visible },
      }),
    );
  }

  private readonly _toggleFeed = (): void => {
    this.dispatchEvent(
      new CustomEvent("camera-group-cycle", {
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _renderGroupActions(
    phone: boolean,
    visibleIndex: number,
    visible: boolean,
  ) {
    if (phone) {
      return html`<div
        class=${visible ? "feed-actions visible" : "feed-actions"}
        aria-hidden=${visible ? "false" : "true"}
        ?inert=${!visible}
      >
        <div class="feed-action-set" data-feed-index=${visibleIndex}>
          <button
            class="control-button feed-action feed-selector"
            type="button"
            title=${this.localize("camera.switch_group_feed")}
            aria-label=${this.localize("camera.switch_group_feed")}
            @pointerdown=${this._stopControlPointerPropagation}
            @pointerup=${releaseTouchFocus}
            @pointercancel=${releaseTouchFocus}
            @click=${this._toggleFeed}
          >
            ${renderIcon(
              this.layout === "stacked"
                ? visibleIndex === 0
                  ? "chevronDown"
                  : "chevronUp"
                : visibleIndex === 0
                  ? "chevronRight"
                  : "chevronLeft",
            )}
            <span class="position-label"
              >${visibleIndex === 0 ? "A" : "B"}</span
            >
          </button>
        </div>
      </div>`;
    }
    const actionIndexes =
      this.mode === "combined"
        ? ([0, 1] as const)
        : ([this.mode === "secondary" ? 1 : 0] as const);
    return html`<div
      class=${["feed-actions", this._combined ? `combined ${this.layout === "stacked" ? "stacked" : "side-by-side"}` : "", visible ? "visible" : ""].filter(Boolean).join(" ")}
      aria-hidden=${visible ? "false" : "true"}
      ?inert=${!visible}
    >
      ${actionIndexes.map((index) => {
        const position = index === 0 ? "A" : "B";
        const target = index === 0 ? "main" : "secondary";
        return html`<div class="feed-action-set" data-feed-index=${index}>
          ${this._combined ? this._sources[index]!.render(this._views[index]?.sourceStatus, visible, this.localize, this._views[index]?.liveStreamSelection, this._holdStreamPickerOverlay) : null}
          <button
            class=${
              this._audioFocus === index
                ? "control-button feed-action audio-target selected"
                : "control-button feed-action audio-target"
            }
            type="button"
            title=${this.localize("camera.group_audio_target", { position })}
            aria-label=${this.localize("camera.group_audio_target", {
              position,
            })}
            @pointerdown=${this._stopControlPointerPropagation}
            @pointerup=${releaseTouchFocus}
            @pointercancel=${releaseTouchFocus}
            @click=${(event: Event) => this._selectAudioFocus(event, index)}
          >
            ${renderIcon(
              this._audioFocus === index && !cameraViewMuted(this._views[index])
                ? "volumeOn"
                : "volumeOff",
            )}
            <span class="position-label">${position}</span>
          </button>
          <button
            class="control-button feed-action solo-target"
            type="button"
            title=${this.localize("camera.group_solo_target", { position })}
            aria-label=${this.localize("camera.group_solo_target", {
              position,
            })}
            @pointerdown=${this._stopControlPointerPropagation}
            @pointerup=${releaseTouchFocus}
            @pointercancel=${releaseTouchFocus}
            @click=${(event: Event) => this._selectSoloFeed(event, index)}
          >
            ${renderIcon(
              this.mode === target
                ? this.layout === "stacked"
                  ? "cameraGroupStacked"
                  : "cameraGroupSideBySide"
                : "cameraGroupSingle",
            )}
            <span class="position-label">${position}</span>
          </button>
        </div>`;
      })}
    </div>`;
  }

  private readonly _stopControlPointerPropagation = (
    event: PointerEvent,
  ): void => {
    event.stopPropagation();
    this._overlay.reveal();
  };

  private _selectAudioFocus(event: Event, index: number): void {
    event.stopPropagation();
    this._audioFocus = index === 1 ? 1 : 0;
    this._views.forEach((view, viewIndex) => {
      if (viewIndex !== this._audioFocus) view.setMuted(true);
    });
    this.requestUpdate();
  }

  private _selectSoloFeed(event: Event, index: number): void {
    event.stopPropagation();
    const target = index === 1 ? "secondary" : "main";
    this.dispatchEvent(
      new CustomEvent("camera-group-mode", {
        bubbles: true,
        composed: true,
        detail: { mode: this.mode === target ? "combined" : target },
      }),
    );
  }

  private readonly _handleControl = (
    event: CustomEvent<CameraControlEventDetail>,
  ): void => {
    event.stopPropagation();
    if (
      this._combined &&
      (event.detail.action === "recording" || event.detail.action === "suspend")
    )
      return;
    const focus = this._audioFocus === 1 ? this._secondaryView : this._mainView;
    if (event.detail.action === "mute") {
      const session = focus?.getSession();
      if (session) focus?.setMuted(!session.muted);
    } else if (event.detail.action === "recording") {
      this._recordingDialogScope = this._visibleViews
        .map((view) => view.entityId)
        .join("\u0000");
      this._recordingDialogWasRecording = this.recordingActive;
      this._recordingDialogActive = true;
      this.requestUpdate();
    } else if (event.detail.action === "snapshot") {
      void this._takeSnapshot();
    } else if (event.detail.action === "suspend") {
      this._suspendDialogActive = true;
      this.requestUpdate();
    } else if (event.detail.action === "fullscreen") {
      void this._toggleFullscreen(focus?.activeVideo);
    } else {
      focus?.performControl(event.detail.action);
    }
  };

  private async _takeSnapshot(): Promise<void> {
    if (this._snapshotPending || this._visibleViews.length === 0) return;
    this._snapshotPending = true;
    this.requestUpdate();
    try {
      const blobs = await Promise.all(
        this._visibleViews.map((view) => view.captureFrame()),
      );
      downloadSnapshot(
        blobs.length === 1
          ? blobs[0]!
          : await combineFrames(blobs, this.layout),
        this.cameras[0]?.entityId,
      );
      this._requestToast(
        "success",
        this.localize("camera.snapshot_downloaded"),
        "camera-snapshot",
      );
    } catch (error) {
      this._requestToast(
        "error",
        error instanceof Error
          ? error.message
          : this.localize("camera.snapshot_failed"),
        "camera-snapshot",
      );
    } finally {
      this._snapshotPending = false;
      this.requestUpdate();
    }
  }

  public get recordingActive(): boolean {
    return (
      !this._combined && this._visibleViews.some((view) => view.recordingActive)
    );
  }
  public get recordingPending(): boolean {
    return this._visibleViews.some((view) => view.recordingPending);
  }
  public get recordingAvailable(): boolean {
    return this._visibleViews.every((view) => view.recordingAvailable);
  }
  public openRecordingDialog(): void {
    if (
      this._combined ||
      !this.recordingActive ||
      this.recordingPending ||
      !this.recordingAvailable
    )
      return;
    this._recordingDialogScope = this._visibleViews
      .map((view) => view.entityId)
      .join("\u0000");
    this._recordingDialogWasRecording = this.recordingActive;
    this._recordingDialogActive = true;
    this.requestUpdate();
  }
  private readonly _cancelRecording = (): void => {
    this._recordingDialogActive = false;
    this.requestUpdate();
  };
  private readonly _confirmRecording = (
    event: CustomEvent<CameraRecordingConfirmDetail>,
  ): void => {
    if (
      this._combined ||
      this._visibleViews.some((view) => view.recordingPending)
    )
      return;
    this._recordingDialogActive = false;
    void Promise.all(
      this._visibleViews.map((view) =>
        view.setRecording(event.detail.recording, event.detail.durationSeconds),
      ),
    ).finally(() => this.requestUpdate());
    this.requestUpdate();
  };

  private readonly _cancelSuspend = (): void => {
    this._suspendDialogActive = false;
    this.requestUpdate();
  };

  private readonly _confirmSuspend = (
    event: CustomEvent<CameraSuspendConfirmDetail>,
  ): void => {
    if (this._combined) return;
    this._suspendDialogActive = false;
    void Promise.all(
      this._visibleViews.map((view) =>
        view.setSuspended(
          event.detail.suspended,
          event.detail.resumeAfterSeconds,
        ),
      ),
    ).finally(() => this.requestUpdate());
  };

  private _handleStageSizeChange(size: CameraStageSize): void {
    this._syncChildPresentationScale(size);
    this._stageSizeEvents.update(size);
  }

  private _handleStageResizeInteraction(
    interaction: CameraStageResizeInteraction,
  ): void {
    if (interaction.phase === "start") {
      this._stageSizeEvents.begin();
      return;
    }
    if (interaction.phase !== "end") return;
    this._stageSizeEvents.end(this._stageResize.size);
  }

  private _syncChildPresentationScale(size: CameraStageSize): void {
    const combinedSideBySide =
      this.layout === "side_by_side" &&
      this.mode === "combined" &&
      !CLIENT_PROFILE.isPhone;
    const scale =
      combinedSideBySide && size.resized
        ? size.heightRatio / DEFAULT_CAMERA_STAGE_HEIGHT_RATIO
        : 1;
    for (const view of this._views) view.setGroupPresentationScale(scale);
  }

  private _fullscreenSupported(video?: HTMLVideoElement): boolean {
    return mediaFullscreenSupported(
      this.getFullscreenContainer?.() ??
        this.renderRoot.querySelector<HTMLElement>(".group"),
      video,
    );
  }

  private async _toggleFullscreen(video?: HTMLVideoElement): Promise<void> {
    try {
      await toggleMediaFullscreen(
        this.getFullscreenContainer?.(true) ??
          this.renderRoot.querySelector<HTMLElement>(".group"),
        video,
      );
    } catch (error) {
      this._requestToast(
        "error",
        error instanceof Error
          ? error.message
          : this.localize("media_player.fullscreen_failed"),
        "camera-fullscreen",
      );
    }
    this._syncFullscreenState();
  }

  private readonly _syncFullscreenState = (): void => {
    const active = isMediaFullscreenActive(
      this._audioFocus === 1
        ? this._secondaryView?.activeVideo
        : this._mainView?.activeVideo,
    );
    if (active === this._fullscreenActive) return;
    this._fullscreenActive = active;
    this.requestUpdate();
  };

  private _requestToast(
    severity: CameraToastRequestDetail["severity"],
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

  static styles = [
    recordingLoadingStyles,
    stageResizeHandleStyles,
    mediaOverlayControlButtonStyles,
    cameraGroupViewStyles,
    mediaSourceStatusStyles,
  ];
}

async function combineFrames(
  blobs: readonly Blob[],
  layout: "side_by_side" | "stacked",
): Promise<Blob> {
  const images = await Promise.all(blobs.map(loadImage));
  const canvas = document.createElement("canvas");
  if (layout === "stacked") {
    canvas.width = Math.max(...images.map(({ naturalWidth }) => naturalWidth));
    canvas.height = images.reduce((sum, image) => sum + image.naturalHeight, 0);
  } else {
    canvas.width = images.reduce((sum, image) => sum + image.naturalWidth, 0);
    canvas.height = Math.max(
      ...images.map(({ naturalHeight }) => naturalHeight),
    );
  }
  const context = canvas.getContext("2d");
  if (!context)
    throw new Error("Snapshot capture is not supported in this browser.");
  let offset = 0;
  for (const image of images) {
    context.drawImage(
      image,
      layout === "stacked" ? 0 : offset,
      layout === "stacked" ? offset : 0,
    );
    offset += layout === "stacked" ? image.naturalHeight : image.naturalWidth;
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Snapshot capture failed.")),
      "image/jpeg",
      0.92,
    ),
  );
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  return image.decode().then(
    () => {
      URL.revokeObjectURL(url);
      return image;
    },
    (error) => {
      URL.revokeObjectURL(url);
      throw error;
    },
  );
}

function cameraViewMuted(view: CameraView | undefined): boolean {
  return view?.getSession()?.muted ?? true;
}

if (!customElements.get(CAMERA_GROUP_VIEW_TAG)) {
  customElements.define(CAMERA_GROUP_VIEW_TAG, CameraGroupView);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_GROUP_VIEW_TAG]: CameraGroupView;
  }
}
