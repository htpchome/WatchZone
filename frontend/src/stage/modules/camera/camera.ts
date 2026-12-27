import {
  DEFAULT_LIVE_SNAPSHOT_INTERVAL,
  type LiveSnapshotInterval,
} from "../../../core/config";
import type { HomeAssistant } from "../../../core/home-assistant";
import type { CameraPageSelectionIntent } from "../../camera-selection-context";
import {
  navigationPresentations,
  navigationSelectionItems,
  rememberFocusedCamera,
} from "../../../core/camera-navigation";
import { LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_GESTURE_LOCK_EVENT,
  CAMERA_GROUP_VIEW_TAG,
  CAMERA_OVERLAY_VISIBILITY_EVENT,
  CAMERA_NATIVE_FULLSCREEN_CHANGE_EVENT,
  CAMERA_STAGE_SIZE_CHANGE_EVENT,
  CAMERA_TAG,
  CAMERA_VIEW_TAG,
  CAMERA_VIEW_SESSION_CHANGE_EVENT,
} from "../../../core/constants";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import type { CameraSessionContext } from "../../camera-session-context";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type {
  ActivityHighlightMode,
  AlertTakeoverMode,
  CameraActivitySensors,
  FrigateFallbackTransport,
  LiveConnectionType,
  SlideAdvanceSeconds,
  SlideTransition,
} from "../../../core/config";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { getMediaSessionManager } from "../../../core/media-session-manager";
import type { MediaRetentionPreference } from "../../../core/media-retention-policy";
import { renderIcon } from "../../../ui/icons";
import { releaseTouchFocus } from "../../../ui/controls/control-interaction";
import type { CameraGestureLockDetail } from "../../camera-presentation/live/presentation";
import type { CameraNativeFullscreenChangeDetail } from "../../../core/fullscreen";
import type { CameraOverlayVisibilityDetail } from "../../camera-presentation/live/presentation";
import "../../camera-presentation/camera-view";
import "./camera-group-view";
import type { CameraView } from "../../camera-presentation/camera-view";
import { CameraRuntimeController } from "../../camera-presentation/runtime.controller";
import type { CameraGroupView, CameraGroupMode } from "./camera-group-view";
import { cameraStyles } from "./camera.styles";
import { CameraCarouselController } from "./carousel.controller";
import type { DeepLinkController } from "../../../features/deep-links";
import type { ReviewItem } from "../../../api/reviews";
import { PageLiveActivityController } from "../../activity/page-live-activity.controller";
import type { StageLiveActivityContext } from "../../live-activity-context";
import {
  DEFAULT_CAMERA_STAGE_HEIGHT_RATIO,
  type CameraStageSizeChangeDetail,
  type CameraStageSize,
} from "../../camera-presentation/stage-resize.controller";
import { CameraSlideshowController } from "./slideshow.controller";
import { OverlayInteractionController } from "../../overlay-interaction.controller";
import { VisibilityMotion } from "../../../ui/motion";

export type CameraShadowStyle = "medium" | "none" | "small";

export interface CameraItemConfig {
  readonly activitySensors?: CameraActivitySensors;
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

export interface CameraGroupConfig {
  readonly id: string;
  readonly label: string;
  readonly layout: "side_by_side" | "stacked";
  readonly mainEntityId: string;
  readonly secondaryEntityId: string;
}

interface CameraPresentationItem {
  readonly cameras:
    readonly [CameraItemConfig] | readonly [CameraItemConfig, CameraItemConfig];
  readonly id: string;
  readonly label: string;
  readonly layout?: "side_by_side" | "stacked";
}

const viewSessionChangeEvent = unsafeStatic(CAMERA_VIEW_SESSION_CHANGE_EVENT);
const cameraViewTag = unsafeStatic(CAMERA_VIEW_TAG);
const cameraGroupViewTag = unsafeStatic(CAMERA_GROUP_VIEW_TAG);

/** Camera module root: owns ordered views and carousel selection only. */
export class CameraModule extends LitElement {
  public hass?: HomeAssistant;
  public static properties = {
    hass: { attribute: false },
    api: { attribute: false },
    headerHidden: { attribute: false, type: Boolean },
    alertTakeoverMode: { attribute: false },
    cameraSession: { attribute: false },
    cameraSelection: { attribute: false },
    liveActivity: { attribute: false },
    cameras: { attribute: false },
    groups: { attribute: false },
    activityHighlightMode: { attribute: false },
    localize: { attribute: false },
    retentionPreference: { attribute: false },
    preview: { attribute: false, type: Boolean },
    positioningPreview: { attribute: false, type: Boolean },
    overlayButtonsPosition: {
      attribute: "overlay-buttons-position",
      reflect: true,
    },
    roundedCorners: { attribute: false, type: Boolean },
    shadowStyle: { attribute: false },
    showSourceBadge: { attribute: false, type: Boolean },
    _nativeFullscreenActive: { state: true },
    stageConstrained: {
      attribute: "stage-constrained",
      reflect: true,
      type: Boolean,
    },
    snapshotInterval: { attribute: false },
    slideAdvanceSeconds: { attribute: false },
    transition: { attribute: false },
    startAlertTakeoverOn: { attribute: false, type: Boolean },
    selectionId: { attribute: false },
  };

  private _activeIndex = 0;
  private _nativeFullscreenActive = false;
  private _recordingState = "";
  private _sourceContext?: CameraSessionContext;
  private _sourceModuleId?: string;
  private readonly _recordingOverlay = new OverlayInteractionController(this);
  private _hasTopSwitcher = false;
  private _hasTopSlideshow = false;
  private readonly _groupModes = new Map<string, CameraGroupMode>();
  private _deepLinkLoad?: Promise<void>;
  private _deepLink?: DeepLinkController;
  private _navigationVisible = false;
  private _releaseNavigationOverlayHold?: () => void;
  private _selectionSettled = true;
  private readonly _overlayVisibilityByCamera = new Map<string, boolean>();
  private _stageSize: CameraStageSizeChangeDetail = {
    heightRatio: DEFAULT_CAMERA_STAGE_HEIGHT_RATIO,
    resized: false,
  };
  private _takeoverSelectionIndex?: number;
  private _slideshowAdvancing = false;
  private readonly _slideshowRuntime = new Map<
    string,
    CameraRuntimeController
  >();
  private readonly _carousel = new CameraCarouselController(
    this,
    (index, settled) => this._select(index, settled),
  );
  private readonly _activityHighlight = new PageLiveActivityController(
    this,
    () => ({
      activeEntityId: this._activeEntityId,
      api: this.api,
      entityIds: this.cameras.map(({ entityId }) => entityId),
      sensorsByEntity: new Map(
        this.cameras.flatMap(({ entityId, activitySensors }) =>
          activitySensors ? [[entityId, activitySensors] as const] : [],
        ),
      ),
      highlightMode: this.activityHighlightMode,
      onTakeover: this._takeoverEntity,
      onTakeoverEnd: () => this._slideshow.resumeAfterTakeover(),
      startTakeoverEnabled: this.startAlertTakeoverOn,
      takeoverMode: this.alertTakeoverMode,
    }),
    () => this.liveActivity,
    "camera",
  );
  private readonly _slideshow = new CameraSlideshowController(this, () => ({
    advance: this._advanceSlideshow,
    intervalSeconds: this.slideAdvanceSeconds,
    itemCount: this._carouselItems.length,
  }));
  private readonly _previousNavigationMotion = new VisibilityMotion();
  private readonly _nextNavigationMotion = new VisibilityMotion();

  public headerHidden = false;
  public api?: HomeAssistantApi;
  public alertTakeoverMode: AlertTakeoverMode = "both";
  public cameraSession?: CameraSessionContext;
  public cameraSelection?: CameraSelectionContext;
  public card?: HTMLElement;
  public liveActivity?: StageLiveActivityContext;
  public cameras: readonly CameraItemConfig[] = [];
  public groups: readonly CameraGroupConfig[] = [];
  public activityHighlightMode: ActivityHighlightMode = "both";
  public localize: LocalizeFunction = englishLocalize;
  public retentionPreference: MediaRetentionPreference = "automatic";
  public preview = false;
  public positioningPreview = false;
  public overlayButtonsPosition: "left" | "right" = "right";
  public showSourceBadge = true;
  public roundedCorners = true;
  public shadowStyle: CameraShadowStyle = "medium";
  public stageConstrained = false;
  public snapshotInterval: LiveSnapshotInterval =
    DEFAULT_LIVE_SNAPSHOT_INTERVAL;
  public slideAdvanceSeconds: SlideAdvanceSeconds = 10;
  public transition: SlideTransition = "slide";
  public startAlertTakeoverOn = false;
  public selectionId = "";

  public connectedCallback(): void {
    super.connectedCallback();
    this._deepLinkLoad ??= import("../../../features/deep-links").then(
      ({ DeepLinkController }) => {
        if (this._deepLink) return;
        const controller = new DeepLinkController(this, () => ({
          api: this.api,
          cameras: this.cameras.map(({ entityId, label }) => ({
            entityId,
            title: label,
          })),
          cameraSelection: {
            selectCamera: (entityId) => this._selectPhysicalEntity(entityId),
          },
          enabled: !(
            this.getRootNode() as ShadowRoot & {
              host?: { preview?: boolean };
            }
          ).host?.preview,
        }));
        this._deepLink = controller;
        // The controller is loaded lazily after Lit has already connected the
        // host, so it needs the lifecycle edge that addController cannot
        // retroactively deliver. Future reconnects are handled by Lit.
        if (this.isConnected) controller.hostConnected();
      },
    );
    this.addEventListener(
      CAMERA_GESTURE_LOCK_EVENT,
      this._handleGestureLock as EventListener,
    );
    this.addEventListener(
      CAMERA_STAGE_SIZE_CHANGE_EVENT,
      this._handleStageSizeChange as EventListener,
    );
    this.addEventListener(
      CAMERA_OVERLAY_VISIBILITY_EVENT,
      this._handleOverlayVisibility as EventListener,
    );
    this.addEventListener(
      CAMERA_NATIVE_FULLSCREEN_CHANGE_EVENT,
      this._handleNativeFullscreenChange as EventListener,
    );
    this._publishSelection();
    this.requestUpdate();
  }

  /** Returns the visible live-stage bounds without exposing camera internals. */
  public getActiveStageRect(): DOMRectReadOnly | undefined {
    return this.renderRoot
      .querySelector<HTMLElement & { getStageRect?(): DOMRectReadOnly }>(
        `.swiper-slide:nth-child(${this._activeIndex + 1}) .camera-view`,
      )
      ?.getStageRect?.();
  }

  public setStageSize(size: CameraStageSize): void {
    if (this.stageConstrained) return;
    this._stageSize = size;
    this._applyStageSize();
    this.requestUpdate();
  }

  /** Restores the shared camera stage to its non-resized presentation. */
  public resetStageSize(): void {
    if (
      !this._stageSize.resized &&
      this._stageSize.heightRatio === DEFAULT_CAMERA_STAGE_HEIGHT_RATIO
    ) {
      return;
    }
    this._stageSize = {
      heightRatio: DEFAULT_CAMERA_STAGE_HEIGHT_RATIO,
      resized: false,
    };
    this._applyStageSize();
    this.requestUpdate();
  }

  private get _presentationItems(): readonly CameraPresentationItem[] {
    return navigationPresentations(this.cameras, this.groups);
  }

  private get _carouselItems(): readonly CameraPresentationItem[] {
    if (!CLIENT_PROFILE.isPhone) {
      return this._presentationItems;
    }
    return this.cameras.map((camera) => ({
      cameras: [camera],
      id: camera.entityId,
      label: camera.label,
    }));
  }

  public disconnectedCallback(): void {
    this._handleNavigationPointerLeave();
    this._previousNavigationMotion.disconnect();
    this._nextNavigationMotion.disconnect();
    this.removeEventListener(
      CAMERA_GESTURE_LOCK_EVENT,
      this._handleGestureLock as EventListener,
    );
    this.removeEventListener(
      CAMERA_STAGE_SIZE_CHANGE_EVENT,
      this._handleStageSizeChange as EventListener,
    );
    this.removeEventListener(
      CAMERA_OVERLAY_VISIBILITY_EVENT,
      this._handleOverlayVisibility as EventListener,
    );
    this.removeEventListener(
      CAMERA_NATIVE_FULLSCREEN_CHANGE_EVENT,
      this._handleNativeFullscreenChange as EventListener,
    );
    getMediaSessionManager().clearCameraActivity(this);
    if (this.selectionId) this.cameraSelection?.clear(this.selectionId, this);
    this._nativeFullscreenActive = false;
    this.removeAttribute("fullscreen-viewport");
    this._clearSource();
    this._observeSlideshowCameras(undefined);
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    this._recordingOverlay.configure(this.cameraSession?.session);
    if (!this._activeControlView?.recordingActive)
      this._recordingOverlay.release();
    if (changed.has("stageConstrained")) this._applyStageSize();
    this._activeIndex = Math.max(
      0,
      Math.min(this._carouselItems.length - 1, this._activeIndex),
    );
    const cameraIds = new Set([
      ...this.cameras.map(({ entityId }) => entityId),
      ...this._presentationItems.map(({ id }) => id),
    ]);
    for (const entityId of this._overlayVisibilityByCamera.keys()) {
      if (!cameraIds.has(entityId))
        this._overlayVisibilityByCamera.delete(entityId);
    }
    this._navigationVisible =
      this._overlayVisibilityByCamera.get(this._activePresentation?.id ?? "") ??
      false;
    this._syncCameraActivity();
    this._publishSelection();
  }

  protected render() {
    const navigationVisible =
      (this.positioningPreview || this._navigationVisible) &&
      !this.headerHidden;
    return staticHtml`<div
            class=${[
              "camera-carousel",
              "swiper",
              this.roundedCorners ? "" : "square-camera-corners",
              this.shadowStyle === "small" ? "camera-shadow-small" : "",
              this.shadowStyle === "none" ? "camera-shadow-none" : "",
              this._activeClassification &&
              this._activePresentation?.cameras.length === 1
                ? `activity-${this._activeClassification}`
                : "",
              this._activePresentation?.cameras.length === 2
                ? "camera-group-active"
                : "",
            ]
              .filter(Boolean)
              .join(" ")}
      @${viewSessionChangeEvent}=${this._handleViewSessionChanged}
      role="region"
      aria-label=${this.localize("camera.views")}
      aria-roledescription="carousel"
    >
      <div class="swiper-wrapper">
        ${repeat(
          this._carouselItems,
          ({ id }) => id,
          (item, index) => staticHtml`<div
            class="swiper-slide"
            role="group"
            aria-hidden=${index === this._activeIndex ? "false" : "true"}
            aria-label=${this.localize("camera.position", {
              position: index + 1,
              total: this._carouselItems.length,
            })}
            aria-roledescription="slide"
            ?inert=${index !== this._activeIndex}
          >
            ${
              item.cameras.length === 2
                ? staticHtml`<${cameraGroupViewTag}
                    class="camera-view"
                    .active=${index === this._activeIndex}
                    .hass=${this.hass}
                    .api=${this.api}
                    .cameraSession=${this.cameraSession}
                    .cameras=${item.cameras}
                    .classifications=${this._activityHighlight.classifications}
                    .getFullscreenContainer=${this._getFullscreenContainer}
                    .layout=${item.layout}
                    .localize=${this.localize}
                    .mode=${this._groupMode(item)}
                    .presentationId=${item.id}
                    .preview=${this.preview}
                    .showSourceBadge=${this.showSourceBadge || this._nativeFullscreenActive}
                    .snapshotInterval=${this.snapshotInterval}
                    .stageHeightRatio=${this.stageConstrained ? DEFAULT_CAMERA_STAGE_HEIGHT_RATIO : this._stageSize.heightRatio}
                    .stageResized=${!this.stageConstrained && this._stageSize.resized}
                    @camera-group-cycle=${this._handleGroupCycle}
                    @camera-group-mode=${this._handleGroupMode}
                  ></${cameraGroupViewTag}>`
                : staticHtml`<${cameraViewTag}
              class="camera-view"
              .active=${index === this._activeIndex}
              .connect=${!this.positioningPreview && index === this._activeIndex}
              .positioningPreview=${this.positioningPreview}
              .sourceStatusEnabled=${this.showSourceBadge || this._nativeFullscreenActive}
              .hass=${this.hass}
                    .api=${this.api}
              .cameraSession=${this.cameraSession}
              .available=${item.cameras[0].available}
              .connection=${item.cameras[0].connection}
              .homeAssistantElements=${item.cameras[0].homeAssistantElements}
              .entityId=${item.cameras[0].entityId}
              .frigateFallback=${item.cameras[0].frigateFallback}
              .frigateStream=${item.cameras[0].frigateStream}
              .interactionActive=${index === this._activeIndex}
              .getFullscreenContainer=${this._getFullscreenContainer}
              .label=${item.cameras[0].label}
              .lowLatencyHls=${item.cameras[0].lowLatencyHls}
              .localize=${this.localize}
              .overlayVisible=${
                this.positioningPreview ||
                (this._overlayVisibilityByCamera.get(item.id) ?? false)
              }
              .preview=${this.preview}
              .posterUrl=${item.cameras[0].posterUrl}
              .snapshotInterval=${this.snapshotInterval}
              .stageHeightRatio=${this.stageConstrained ? DEFAULT_CAMERA_STAGE_HEIGHT_RATIO : this._stageSize.heightRatio}
              .stageResized=${!this.stageConstrained && this._stageSize.resized}
              .startUnmutedPcTablet=${item.cameras[0].startUnmutedPcTablet}
              .startUnmutedPhone=${item.cameras[0].startUnmutedPhone}
            ></${cameraViewTag}>
            `
            }
          </div>`,
        )}
      </div>
      <div class="camera-overlay-grid media-overlay-layout" aria-hidden="false">
        <div ?inert=${this.headerHidden} aria-hidden=${this.headerHidden} class=${["overlay-top", this.headerHidden ? "covered" : "", !this._hasTopSwitcher ? "without-switcher" : "", !this._hasTopSlideshow || this._carouselItems.length < 2 ? "without-slideshow" : "", this._activeControlView?.recordingActive ? "with-recording" : "", this._slideshow.enabled ? "slideshow-running" : ""].filter(Boolean).join(" ")}>
          ${
            this._activeControlView?.recordingActive
              ? staticHtml`<button
            class=${`recording-indicator wzc-media-overlay-button ${this._overlayVisibilityByCamera.get(this._activePresentation?.id ?? "") ? "" : "dimmed"}`}
            type="button" aria-label=${this.localize("camera.stop_recording")} title=${this.localize("camera.stop_recording")}
            ?disabled=${this._activeControlView.recordingPending || !this._activeControlView.recordingAvailable}
            @pointerdown=${this._stopPointerPropagation} @pointerup=${releaseTouchFocus}
            @pointerenter=${this._recordingOverlay.handlePointerEnter} @pointerleave=${this._recordingOverlay.handlePointerLeave}
            @focusin=${this._recordingOverlay.handleFocusIn} @focusout=${this._recordingOverlay.handleFocusOut}
            @click=${this._openRecordingDialog}
          >${renderIcon("recordCircleOutline")}</button>`
              : nothing
          }
          <slot name="overlay-top" @slotchange=${this._handleOverlayTopSlotChange}></slot>
        </div>
        <slot name="overlay-left" class="overlay-left"></slot>
        <slot name="overlay-media" class="overlay-media"></slot>
        <slot name="overlay-right" class="overlay-right"></slot>
        <div class="camera-overlay-lower">
          <slot name="controls-leading"></slot>
          <span class="camera-overlay-center">
            <slot name="overlay-lower"></slot>
            <slot name="controls-center"></slot>
          </span>
          <slot name="controls-trailing"></slot>
        </div>
        <slot name="overlay-metadata" class="overlay-metadata"></slot>
      </div>
      <button
        ?hidden=${this.headerHidden}
        class=${
          navigationVisible
            ? "carousel-navigation previous visible"
            : "carousel-navigation previous"
        }
        type="button"
        aria-label=${this.localize("camera.previous")}
        aria-hidden=${navigationVisible ? "false" : "true"}
        ?inert=${!navigationVisible}
        tabindex=${navigationVisible ? "0" : "-1"}
        ?disabled=${this._carouselItems.length < 2}
        @pointerenter=${this._handleNavigationPointerEnter}
        @pointerleave=${this._handleNavigationPointerLeave}
        @pointerdown=${this._stopPointerPropagation}
        @pointerup=${releaseTouchFocus}
        @click=${this._previous}
      >
        ${renderIcon("chevronLeft")}
      </button>
      <button
        ?hidden=${this.headerHidden}
        class=${
          navigationVisible
            ? "carousel-navigation next visible"
            : "carousel-navigation next"
        }
        type="button"
        aria-label=${this.localize("camera.next")}
        aria-hidden=${navigationVisible ? "false" : "true"}
        ?inert=${!navigationVisible}
        tabindex=${navigationVisible ? "0" : "-1"}
        ?disabled=${this._carouselItems.length < 2}
        @pointerenter=${this._handleNavigationPointerEnter}
        @pointerleave=${this._handleNavigationPointerLeave}
        @pointerdown=${this._stopPointerPropagation}
        @pointerup=${releaseTouchFocus}
        @click=${this._next}
      >
        ${renderIcon("chevronRight")}
      </button>
    </div>`;
  }

  protected updated(): void {
    this._observeSlideshowCameras(
      this.isConnected && this._slideshow.enabled ? this.api : undefined,
    );
    this.renderRoot
      .querySelector(".camera-carousel")
      ?.classList.toggle(
        "camera-carousel-transitioning",
        !this._selectionSettled,
      );
    const previous =
      this.renderRoot.querySelector<HTMLElement>(
        ".carousel-navigation.previous",
      ) ?? undefined;
    const next =
      this.renderRoot.querySelector<HTMLElement>(".carousel-navigation.next") ??
      undefined;
    this._previousNavigationMotion.update(
      previous,
      previous?.classList.contains("visible") ?? false,
    );
    this._nextNavigationMotion.update(
      next,
      next?.classList.contains("visible") ?? false,
    );
    this._carousel.observe(
      this.renderRoot.querySelector<HTMLElement>(".camera-carousel") ??
        undefined,
      this._carouselItems.length,
      this._activeIndex,
      this.transition,
    );
    this._publishSource();
  }

  private _select(index: number, settled = true): void {
    const next = Math.max(0, Math.min(this._carouselItems.length - 1, index));
    const takeoverSelection = this._takeoverSelectionIndex === next;
    if (this._takeoverSelectionIndex !== undefined && !takeoverSelection) {
      this._takeoverSelectionIndex = undefined;
    }
    const selectionChanged = next !== this._activeIndex;
    const settlementChanged = settled !== this._selectionSettled;
    if (settled) this._takeoverSelectionIndex = undefined;
    if (!selectionChanged && !settlementChanged) return;
    this._selectionSettled = settled;
    this.renderRoot
      .querySelector(".camera-carousel")
      ?.classList.toggle("camera-carousel-transitioning", !settled);
    if (!selectionChanged) {
      this._publishSelection();
      return;
    }
    if (!takeoverSelection) {
      const entityId = this._carouselItems[next]?.cameras[0].entityId;
      if (entityId) this._activityHighlight.userSelected(entityId);
      if (!this._slideshowAdvancing) this._slideshow.manualSelection();
    }
    this._activeIndex = next;
    const nextItem = this._carouselItems[next];
    if (CLIENT_PROFILE.isPhone && nextItem) {
      this._syncPhoneGroupModeForEntity(nextItem.cameras[0].entityId);
    }
    this._syncCameraActivity();
    const nextPresentationId = nextItem?.id;
    if (nextPresentationId) {
      this._overlayVisibilityByCamera.set(nextPresentationId, false);
    }
    this._navigationVisible = false;
    this._carousel.setInteractionLocked(false);
    this.requestUpdate();
    this._publishSelection();
  }

  private get _activeControlView(): CameraView | CameraGroupView | undefined {
    return (
      this.renderRoot.querySelector<CameraView | CameraGroupView>(
        `.swiper-slide:nth-child(${this._activeIndex + 1}) .camera-view`,
      ) ?? undefined
    );
  }
  private readonly _handleViewSessionChanged = (): void => {
    const view = this._activeControlView;
    this._publishSource();
    const state = view?.recordingActive
      ? [
          this._activeIndex,
          true,
          view.recordingPending,
          view.recordingAvailable,
        ].join("/")
      : "";
    if (state === this._recordingState) return;
    this._recordingState = state;
    if (!this._stageSize.transient) this.requestUpdate();
  };

  private _publishSource(): void {
    if (
      this._sourceContext !== this.cameraSession ||
      this._sourceModuleId !== this.selectionId
    ) {
      this._clearSource();
      this._sourceContext = this.cameraSession;
      this._sourceModuleId = this.selectionId;
    }
    if (this.selectionId)
      this.cameraSession?.publishSource(
        this.selectionId,
        this,
        this._activeControlView?.liveSource,
      );
  }

  private _clearSource(): void {
    if (this._sourceModuleId)
      this._sourceContext?.publishSource(this._sourceModuleId, this, undefined);
    this._sourceContext = undefined;
    this._sourceModuleId = undefined;
  }
  private readonly _openRecordingDialog = (): void => {
    this._activeControlView?.openRecordingDialog();
  };

  private readonly _handleNavigationPointerEnter = (
    event: PointerEvent,
  ): void => {
    if (event.pointerType === "touch") return;
    this._releaseNavigationOverlayHold ??=
      this.cameraSession?.session?.holdOverlay();
  };

  private readonly _handleOverlayTopSlotChange = (event: Event): void => {
    const slot = event.currentTarget as HTMLSlotElement;
    const assigned = slot.assignedElements();
    const switcher = assigned.some(
      (element) =>
        element.getAttribute("data-component-type") === "camera_switcher",
    );
    const slideshow = assigned.some(
      (element) => element.getAttribute("data-component-type") === "slideshow",
    );
    if (
      switcher !== this._hasTopSwitcher ||
      slideshow !== this._hasTopSlideshow
    ) {
      this._hasTopSwitcher = switcher;
      this._hasTopSlideshow = slideshow;
      this.requestUpdate();
    }
  };

  private readonly _handleNavigationPointerLeave = (): void => {
    this._releaseNavigationOverlayHold?.();
    this._releaseNavigationOverlayHold = undefined;
  };

  private _selectEntity = (entityId: string): void => {
    if (!CLIENT_PROFILE.isPhone) {
      const index = this._presentationItems.findIndex(
        ({ id }) => id === entityId,
      );
      if (index < 0) return;
      this._slideshow.manualSelection();
      this._activityHighlight.userSelected(entityId);
      this._carousel.select(index);
      return;
    }
    this._selectPhoneNavigationEntity(entityId);
  };

  private _selectPhoneNavigationEntity(entityId: string): void {
    const item = this._presentationItems.find(({ id }) => id === entityId);
    const targetEntityId = item && this._selectedEntityId(item);
    const index = targetEntityId
      ? this._phoneCarouselIndexForEntity(targetEntityId)
      : -1;
    if (index < 0) return;
    this._slideshow.manualSelection();
    this._activityHighlight.userSelected(targetEntityId!);
    this._carousel.select(index);
  }

  private readonly _requestPageCamera = ({
    entityId,
    kind,
    takeover = false,
  }: CameraPageSelectionIntent): void => {
    // A page intent may arrive before the first carousel geometry exists.
    // Lit's completed update includes the carousel's initial observe call.
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      if (kind === "presentation") {
        const item = this._presentationItems.find(({ cameras }) =>
          cameras.some((camera) => camera.entityId === entityId),
        );
        this._selectEntity(item?.id ?? entityId);
      } else if (takeover) this._takeoverEntity(entityId);
      else this._selectPhysicalEntity(entityId);
    });
  };

  private _selectPhysicalEntity(entityId: string): boolean {
    return CLIENT_PROFILE.isPhone
      ? this._selectPhonePhysicalEntity(entityId)
      : this._selectGroupedPhysicalEntity(entityId);
  }

  private _selectGroupedPhysicalEntity(entityId: string): boolean {
    const index = this._presentationItems.findIndex(({ cameras }) =>
      cameras.some((camera) => camera.entityId === entityId),
    );
    const item = this._presentationItems[index];
    if (!item) return false;
    let groupModeChanged = false;
    if (item.cameras.length === 2) {
      const nextMode =
        item.cameras[1].entityId === entityId ? "secondary" : "main";
      groupModeChanged = this._groupMode(item) !== nextMode;
      this._groupModes.set(item.id, nextMode);
    }
    if (index === this._activeIndex) {
      if (groupModeChanged) {
        this._activityHighlight.userSelected(entityId);
        this.requestUpdate();
      }
      return true;
    }
    return this.cameraSelection?.select(this.selectionId, item.id) ?? false;
  }

  private _selectPhonePhysicalEntity(entityId: string): boolean {
    const navigationIndex = this._presentationItems.findIndex(({ cameras }) =>
      cameras.some((camera) => camera.entityId === entityId),
    );
    const item = this._presentationItems[navigationIndex];
    if (!item) return false;
    let groupModeChanged = false;
    if (item.cameras.length === 2) {
      const nextMode =
        item.cameras[1].entityId === entityId ? "secondary" : "main";
      groupModeChanged = this._groupMode(item) !== nextMode;
      this._groupModes.set(item.id, nextMode);
    }
    const carouselIndex = this._phoneCarouselIndexForEntity(entityId);
    if (carouselIndex < 0) return false;
    if (carouselIndex === this._activeIndex) {
      if (groupModeChanged) {
        this._activityHighlight.userSelected(entityId);
        this.requestUpdate();
      }
      return true;
    }
    this._carousel.select(carouselIndex);
    return true;
  }

  private readonly _activateEntity = (entityId: string): void => {
    if (!CLIENT_PROFILE.isPhone) {
      this._activateGroupedEntity(entityId);
      return;
    }
    this._activatePhoneEntity(entityId);
  };

  private _activateGroupedEntity(entityId: string): void {
    const index = this._presentationItems.findIndex(
      ({ id }) => id === entityId,
    );
    if (index < 0) return;
    this._slideshow.manualSelection();
    if (index !== this._activeIndex) {
      this._selectEntity(entityId);
      return;
    }
    const item = this._presentationItems[index];
    if (item?.cameras.length === 2) this._cycleGroup(item);
  }

  private _activatePhoneEntity(entityId: string): void {
    const index = this._presentationItems.findIndex(
      ({ id }) => id === entityId,
    );
    if (index < 0) return;
    const item = this._presentationItems[index];
    this._slideshow.manualSelection();
    const activeItem = this._activeNavigationPresentation;
    if (item.id !== activeItem?.id) {
      this._selectEntity(entityId);
      return;
    }
    if (item?.cameras.length !== 2) return;
    const nextEntityId =
      this._activeEntityId === item.cameras[0].entityId
        ? item.cameras[1].entityId
        : item.cameras[0].entityId;
    this._selectPhonePhysicalEntity(nextEntityId);
  }

  private readonly _takeoverEntity = (entityId: string): void => {
    if (!CLIENT_PROFILE.isPhone) {
      this._takeoverGroupedEntity(entityId);
      return;
    }
    this._takeoverPhoneEntity(entityId);
  };

  private _takeoverGroupedEntity(entityId: string): void {
    const index = this._presentationItems.findIndex(({ cameras }) =>
      cameras.some((camera) => camera.entityId === entityId),
    );
    if (index < 0) return;
    this._slideshow.hold();
    const item = this._presentationItems[index];
    if (item?.cameras.length === 2) this._groupModes.set(item.id, "combined");
    if (index === this._activeIndex) {
      this.requestUpdate();
      this._publishSelection();
      return;
    }
    this._takeoverSelectionIndex = index;
    this._carousel.select(index);
  }

  private _takeoverPhoneEntity(entityId: string): void {
    const navigationIndex = this._presentationItems.findIndex(({ cameras }) =>
      cameras.some((camera) => camera.entityId === entityId),
    );
    if (navigationIndex < 0) return;
    this._slideshow.hold();
    const item = this._presentationItems[navigationIndex];
    if (item?.cameras.length === 2) {
      this._groupModes.set(
        item.id,
        item.cameras[1].entityId === entityId ? "secondary" : "main",
      );
    }
    const carouselIndex = this._phoneCarouselIndexForEntity(entityId);
    if (carouselIndex < 0) return;
    if (carouselIndex === this._activeIndex) {
      this.requestUpdate();
      this._publishSelection();
      return;
    }
    this._takeoverSelectionIndex = carouselIndex;
    this._carousel.select(carouselIndex);
  }

  private _publishSelection(): void {
    if (!this.isConnected || !this.cameraSelection || !this.selectionId) return;
    const entityId = this._activeEntityId;
    const presentation = this._activeNavigationPresentation;
    if (this.card && entityId) {
      const combined =
        !CLIENT_PROFILE.isPhone &&
        presentation !== undefined &&
        presentation.cameras.length > 1 &&
        this._groupMode(presentation) === "combined";
      rememberFocusedCamera(this.card, entityId, combined);
    }
    this.cameraSelection.publish(
      this.selectionId,
      this,
      {
        activeEntityId: entityId,
        activeEntityIds: this._activeScopeEntityIds,
        activeSelectionId: presentation?.id,
        activeReviews: mergeActiveReviews(
          this._activeScopeEntityIds.flatMap((entityId) =>
            this._activityHighlight.reviewsFor(entityId),
          ),
        ),
        items: navigationSelectionItems(this._presentationItems, (entityId) =>
          this._activityHighlight.classifications.get(entityId),
        ).map((item) => ({
          ...item,
          position:
            item.entityId === presentation?.id
              ? this._groupPosition(presentation)
              : undefined,
        })),
        settled: this._selectionSettled,
        slideshowAvailable: this._carouselItems.length > 1,
        slideshowEnabled: this._slideshow.enabled,
        slideshowHeld: this._slideshow.held,
        slideshowRemainingSeconds: this._slideshow.remainingSeconds,
        takeoverAvailable:
          this._activityHighlight.effectiveTakeoverMode !== "off",
        takeoverEnabled: this._activityHighlight.takeoverEnabled,
      },
      this._selectEntity,
      () => this._activityHighlight.toggleTakeover(),
      this._activateEntity,
      () => this._slideshow.toggle(),
      this._requestPageCamera,
    );
  }

  private _observeSlideshowCameras(api: HomeAssistantApi | undefined): void {
    const entityIds = new Set(
      api ? this.cameras.map(({ entityId }) => entityId) : [],
    );
    for (const [entityId, runtime] of this._slideshowRuntime) {
      if (entityIds.has(entityId)) continue;
      runtime.hostDisconnected();
      this.removeController(runtime);
      this._slideshowRuntime.delete(entityId);
    }
    for (const entityId of entityIds) {
      let runtime = this._slideshowRuntime.get(entityId);
      if (!runtime) {
        runtime = new CameraRuntimeController(this);
        this._slideshowRuntime.set(entityId, runtime);
      }
      runtime.configure(api, entityId);
    }
  }

  private _canAdvanceTo(item: CameraPresentationItem): boolean {
    const mode = this._groupMode(item);
    const entityIds =
      mode === "combined"
        ? item.cameras.map(({ entityId }) => entityId)
        : [this._selectedEntityId(item)];
    return entityIds.some((entityId) => {
      if (this.hass && !this.hass.states[entityId]) return false;
      const snapshot = this._slideshowRuntime.get(entityId)?.snapshot;
      // Wait for runtime state before visiting a camera whose suspension is unknown.
      return snapshot
        ? !snapshot.suspended && !snapshot.disabled && !snapshot.missing
        : !this.api;
    });
  }

  private readonly _advanceSlideshow = (): void => {
    const items = this._carouselItems;
    for (let offset = 1; offset < items.length; offset += 1) {
      const index = (this._activeIndex + offset) % items.length;
      const item = items[index];
      if (!item || !this._canAdvanceTo(item)) continue;
      this._slideshowAdvancing = true;
      try {
        this._carousel.select(index);
      } finally {
        this._slideshowAdvancing = false;
      }
      return;
    }
  };

  private readonly _previous = (): void => {
    this._slideshow.manualSelection();
    this._carousel.previous();
  };

  private readonly _next = (): void => {
    this._slideshow.manualSelection();
    this._carousel.next();
  };

  private readonly _stopPointerPropagation = (event: PointerEvent): void => {
    event.stopPropagation();
  };

  private readonly _handleGestureLock = (
    event: CustomEvent<CameraGestureLockDetail>,
  ): void => {
    if (!this._activeScopeEntityIds.includes(event.detail.key ?? "")) return;
    this._carousel.setInteractionLocked(event.detail.locked);
  };

  public getStageFullscreenContainer?: (
    prepare?: boolean,
  ) => HTMLElement | undefined;

  private readonly _getFullscreenContainer = (prepare?: boolean): HTMLElement =>
    this.getStageFullscreenContainer?.(prepare) ?? this;

  private readonly _handleNativeFullscreenChange = (
    event: CustomEvent<CameraNativeFullscreenChangeDetail>,
  ): void => {
    this._nativeFullscreenActive = event.detail.active;
    const carouselFullscreen =
      this._getFullscreenContainer()?.matches(
        ":is(:fullscreen, :-webkit-full-screen)",
      ) === true;
    this.toggleAttribute("fullscreen-viewport", carouselFullscreen);
    this._carousel.setNativeFullscreenActive(
      event.detail.active && !carouselFullscreen,
    );
  };

  private _applyStageSize(): void {
    if (this.stageConstrained) {
      this.style.blockSize = "auto";
      this.style.aspectRatio = "var(--wzc-camera-stage-aspect-ratio)";
    } else if (this._stageSize.resized) {
      this.style.blockSize = "auto";
      this.style.aspectRatio = String(1 / this._stageSize.heightRatio);
    } else {
      this.style.removeProperty("block-size");
      this.style.removeProperty("aspect-ratio");
    }
  }

  private readonly _handleStageSizeChange = (
    event: CustomEvent<CameraStageSizeChangeDetail>,
  ): void => {
    event.stopPropagation();
    if (this.stageConstrained) return;
    this._stageSize = event.detail;
    this._applyStageSize();
    if (event.detail.transient !== true) this.requestUpdate();
  };

  private readonly _handleOverlayVisibility = (
    event: CustomEvent<CameraOverlayVisibilityDetail>,
  ): void => {
    event.stopPropagation();
    this._overlayVisibilityByCamera.set(event.detail.key, event.detail.visible);
    const activeId = this._activePresentation?.id;
    if (event.detail.key !== activeId) return;
    this._navigationVisible = event.detail.visible;
    this.requestUpdate();
  };

  private _syncCameraActivity(): void {
    const manager = getMediaSessionManager();
    manager.setCameraActivity(
      this,
      this._activeEntityId,
      CLIENT_PROFILE.isAndroid,
    );
    manager.setCameraRetentionPreference(
      this,
      this.cameras.map(({ entityId }) => entityId),
      this.retentionPreference,
    );
  }

  private get _activePresentation(): CameraPresentationItem | undefined {
    return this._carouselItems[this._activeIndex];
  }

  private get _activeNavigationPresentation():
    CameraPresentationItem | undefined {
    const entityId = this._activeEntityId;
    return this._presentationItems.find(({ cameras }) =>
      cameras.some((camera) => camera.entityId === entityId),
    );
  }

  private _groupMode(item: CameraPresentationItem): CameraGroupMode {
    const mode = this._groupModes.get(item.id) ?? "combined";
    if (!CLIENT_PROFILE.isPhone) return mode;
    return mode === "secondary" ? "secondary" : "main";
  }

  private get _activeScopeEntityIds(): readonly string[] {
    const item = this._activeNavigationPresentation;
    if (!item) return [];
    if (item.cameras.length === 1) return [item.cameras[0].entityId];
    if (CLIENT_PROFILE.isPhone) {
      return item.cameras.map(({ entityId }) => entityId);
    }
    const mode = this._groupMode(item);
    if (mode === "main") return [item.cameras[0].entityId];
    if (mode === "secondary") return [item.cameras[1].entityId];
    return item.cameras.map(({ entityId }) => entityId);
  }

  private get _activeEntityId(): string | undefined {
    const item = this._activePresentation;
    if (!item) return undefined;
    return this._selectedEntityId(item);
  }

  private _selectedEntityId(item: CameraPresentationItem): string {
    return this._groupMode(item) === "secondary" && item.cameras.length === 2
      ? item.cameras[1].entityId
      : item.cameras[0].entityId;
  }

  private _phoneCarouselIndexForEntity(entityId: string): number {
    return this._carouselItems.findIndex(({ cameras }) =>
      cameras.some((camera) => camera.entityId === entityId),
    );
  }

  private _syncPhoneGroupModeForEntity(entityId: string): void {
    if (!CLIENT_PROFILE.isPhone) return;
    const item = this._presentationItems.find(({ cameras }) =>
      cameras.some((camera) => camera.entityId === entityId),
    );
    if (item?.cameras.length !== 2) return;
    this._groupModes.set(
      item.id,
      item.cameras[1].entityId === entityId ? "secondary" : "main",
    );
  }

  private get _activeClassification(): "alert" | "detection" | undefined {
    return strongestClassification(
      this._activeScopeEntityIds.map((entityId) =>
        this._activityHighlight.classifications.get(entityId),
      ),
    );
  }

  private _groupPosition(
    item: CameraPresentationItem,
  ): "down" | "left" | "right" | "up" | undefined {
    if (item.cameras.length !== 2) return undefined;
    const mode = this._groupMode(item);
    if (mode === "combined") return undefined;
    if (item.layout === "stacked") return mode === "main" ? "up" : "down";
    return mode === "main" ? "left" : "right";
  }

  private _cycleGroup(item: CameraPresentationItem): void {
    const current = this._groupMode(item);
    const phone = CLIENT_PROFILE.isPhone;
    const next = phone
      ? current === "secondary"
        ? "main"
        : "secondary"
      : current === "combined"
        ? "main"
        : current === "main"
          ? "secondary"
          : "combined";
    this._groupModes.set(item.id, next);
    this.requestUpdate();
    this._publishSelection();
  }

  private readonly _handleGroupCycle = (): void => {
    const item = this._activePresentation;
    if (item?.cameras.length === 2) this._cycleGroup(item);
  };

  private readonly _handleGroupMode = (
    event: CustomEvent<{ mode: CameraGroupMode }>,
  ): void => {
    event.stopPropagation();
    const item = this._activePresentation;
    if (item?.cameras.length !== 2) return;
    this._groupModes.set(item.id, event.detail.mode);
    this.requestUpdate();
    this._publishSelection();
  };

  static styles = cameraStyles;
}

function strongestClassification(
  values: readonly ("alert" | "detection" | undefined)[],
): "alert" | "detection" | undefined {
  return values.includes("alert")
    ? "alert"
    : values.includes("detection")
      ? "detection"
      : undefined;
}

function mergeActiveReviews(
  reviews: readonly ReviewItem[],
): readonly ReviewItem[] {
  const byId = new Map(reviews.map((review) => [review.id, review]));
  return [...byId.values()].sort(
    (left, right) =>
      right.start_time - left.start_time || left.id.localeCompare(right.id),
  );
}

if (!customElements.get(CAMERA_TAG)) {
  customElements.define(CAMERA_TAG, CameraModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_TAG]: CameraModule;
  }
}
