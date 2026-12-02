import { html, LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_LIVE_CONTROLS_TAG,
  CAMERA_STAGE_SIZE_CHANGE_EVENT,
  RECORDED_TRANSPORT_POPOVER_DISMISS_MS,
  RECORDED_VOLUME_LONG_PRESS_MS,
  TOAST_REGION_TAG,
  VIDEO_CONTROL_BAR_TAG,
} from "../../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import type {
  ActiveCameraSession,
  CameraSessionContext,
} from "../../camera-session-context";
import { releaseTouchFocus } from "../../../ui/controls/control-interaction";
import { renderIcon } from "../../../ui/icons";
import { PressInteractionController } from "../../../ui/press";
import { ToastManager } from "../../../ui/toast/manager";
import "../../../ui/toast/region";
import "../../../ui/video-controls/bar";
import { cameraLiveControlsStyles } from "./live-controls.styles";
import {
  DEFAULT_MEDIA_STAGE_HEIGHT_RATIO,
  MediaStageResizeController,
  type MediaStageSize,
} from "../../../ui/media-overlay/stage-resize.controller";

const videoControlBarTag = unsafeStatic(VIDEO_CONTROL_BAR_TAG);
const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);

/** Camera adapter that binds the reusable video bar to active-session intents. */
export class CameraLiveControls extends LitElement {
  public static properties = {
    cameraSession: { attribute: false },
    localize: { attribute: false },
    stageSize: { attribute: false },
  };

  public cameraSession?: CameraSessionContext;
  public localize: LocalizeFunction = englishLocalize;
  public stageSize: MediaStageSize = {
    heightRatio: DEFAULT_MEDIA_STAGE_HEIGHT_RATIO,
    resized: false,
  };
  private _camera?: ActiveCameraSession;
  private _cameraContext?: CameraSessionContext;
  private _longPressOpened = false;
  private _moreExpanded = false;
  private _pressPointerType?: string;
  private _releasePanelHold?: () => void;
  private _suppressVolumeClick = false;
  private _unsubscribe?: () => void;
  private _volumeExpanded = false;
  private _volumeHover = false;
  private _volumeDismissTimer?: ReturnType<typeof setTimeout>;
  private _volumePressTimer?: ReturnType<typeof setTimeout>;
  private readonly _toasts = new ToastManager(this);
  private readonly _stageResize = new MediaStageResizeController(this, {
    maximumHeightRatio: () => 1,
    onInteraction: ({ phase }) => {
      if (phase === "start") this._holdPanel();
      else if (
        phase === "end" &&
        !this._moreExpanded &&
        !this._volumeExpanded
      ) {
        this._releasePanelHold?.();
        this._releasePanelHold = undefined;
      }
    },
    onSizeChange: (size) => {
      this.dispatchEvent(
        new CustomEvent<MediaStageSize>(CAMERA_STAGE_SIZE_CHANGE_EVENT, {
          bubbles: true,
          composed: true,
          detail: size,
        }),
      );
    },
    presentationAspectRatioProperty: "--wzc-camera-stage-runtime-aspect-ratio",
    resizedClass: "stage-resized",
  });
  private readonly _volumePress = new PressInteractionController(this, {
    actionFor: () => "volume",
    start: () => this._beginVolumePress(),
    end: (_action, cancelled) => this._finishVolumePress(cancelled),
  });

  protected willUpdate(): void {
    this._bindCameraSession();
    this._stageResize.setActive(Boolean(this._camera));
    this._stageResize.setSize(this.stageSize);
  }

  protected render() {
    const camera = this._camera;
    const controls = camera?.controls;
    const visible = Boolean(
      camera &&
      (camera.overlayVisible || this._moreExpanded || this._volumeExpanded),
    );
    const volume = controls?.volume ?? 0;
    const volumeVisible = this._volumeExpanded || this._volumeHover;
    return staticHtml`<${videoControlBarTag}
      .label=${this.localize("camera.controls")}
      .visible=${visible}
      @pointerdown=${this._handleSurfacePointerDown}
      @pointerup=${this._handleSurfacePointerEnd}
      @pointercancel=${this._handleSurfacePointerEnd}
    >
      <div class="region leading" slot="leading">
        ${
          controls?.suspendSupported
            ? html`<button
                class="control wide-only"
                data-control="suspend"
                type="button"
                title=${this.localize(
                  controls.suspended ? "camera.resume" : "camera.suspend",
                )}
                aria-label=${this.localize(
                  controls.suspended ? "camera.resume" : "camera.suspend",
                )}
                ?disabled=${controls.suspendPending}
                @pointerup=${releaseTouchFocus}
                @click=${this._toggleSuspended}
              >
                ${renderIcon("power")}
              </button>`
            : null
        }
        <button
          class="control snapshot"
          data-control="snapshot"
          type="button"
          title=${this.localize(
            controls?.snapshotPending
              ? "camera.saving_snapshot"
              : "camera.take_snapshot",
          )}
          aria-label=${this.localize(
            controls?.snapshotPending
              ? "camera.saving_snapshot"
              : "camera.take_snapshot",
          )}
          aria-busy=${controls?.snapshotPending ? "true" : "false"}
          ?disabled=${!controls?.snapshotAvailable || controls.snapshotPending}
          @pointerup=${releaseTouchFocus}
          @click=${this._takeSnapshot}
        >${renderIcon("takeSnapshot")}</button>
        <slot name="controls-leading"></slot>
      </div>
      <div class="region center" slot="center">
        <slot name="controls-center"></slot>
        <button
          class="stage-resize-handle"
          type="button"
          role="slider"
          aria-label=${this.localize("camera.stage_height")}
          aria-orientation="vertical"
          aria-valuetext=${this.localize("camera.stage_height_value", {
            percent: this._stageResize.heightPercentage,
          })}
          @pointerdown=${this._stageResize.handlePointerDown}
          @pointermove=${this._stageResize.handlePointerMove}
          @pointerup=${this._stageResize.handlePointerUp}
          @pointercancel=${this._stageResize.handlePointerCancel}
          @lostpointercapture=${this._stageResize.handleLostPointerCapture}
          @dblclick=${this._stageResize.handleDoubleClick}
          @keydown=${this._stageResize.handleKeyDown}
        >${renderIcon("chevronDown")}</button>
      </div>
      <div class="region trailing" slot="trailing">
        <button
          class="control wide-only"
          data-control="picture-in-picture"
          type="button"
          title=${this.localize(
            controls?.pictureInPictureActive
              ? "camera.exit_pip"
              : "camera.enter_pip",
          )}
          aria-label=${this.localize(
            controls?.pictureInPictureActive
              ? "camera.exit_pip"
              : "camera.enter_pip",
          )}
          ?disabled=${!controls?.pictureInPictureSupported}
          @pointerup=${releaseTouchFocus}
          @click=${this._togglePictureInPicture}
        >${renderIcon("pipPopOut")}</button>
        <slot name="controls-trailing"></slot>
        <div
          class=${`audio${volumeVisible ? " expanded" : ""}`}
          @pointerenter=${this._handleVolumePointerEnter}
          @pointerleave=${this._handleVolumePointerLeave}
        >
          <div class="volume-panel">
            <input
              class="volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              .value=${String(volume)}
              style=${`--wzc-live-volume-progress:${volume * 100}%`}
              aria-label=${this.localize("camera.volume")}
              @pointerdown=${this._holdPanel}
              @pointerup=${this._restartVolumeDismiss}
              @pointercancel=${this._restartVolumeDismiss}
              @input=${this._changeVolume}
            />
          </div>
          <button
            class="control volume-toggle"
            data-control="volume"
            type="button"
            title=${this.localize(
              camera?.muted ? "camera.unmute" : "camera.mute",
            )}
            aria-label=${this.localize(
              camera?.muted ? "camera.unmute" : "camera.mute",
            )}
            aria-expanded=${volumeVisible ? "true" : "false"}
            @pointerdown=${this._handleVolumePointerDown}
            @pointerup=${this._volumePress.handlePointerUp}
            @pointercancel=${this._volumePress.handlePointerCancel}
            @click=${this._toggleMute}
          >${renderIcon(camera?.muted ? "volumeOff" : "volumeOn")}</button>
        </div>
        <button
          class="control wide-only"
          data-control="fullscreen"
          type="button"
          title=${this.localize(
            controls?.fullscreenActive
              ? "camera.exit_fullscreen"
              : "camera.enter_fullscreen",
          )}
          aria-label=${this.localize(
            controls?.fullscreenActive
              ? "camera.exit_fullscreen"
              : "camera.enter_fullscreen",
          )}
          ?disabled=${!controls?.fullscreenSupported}
          @pointerup=${releaseTouchFocus}
          @click=${this._toggleFullscreen}
        >${renderIcon(
          controls?.fullscreenActive ? "fullscreenExit" : "fullscreen",
        )}</button>
        <div
          class=${`more compact-only${this._moreExpanded ? " expanded" : ""}`}
        >
          <div class="more-panel" role="menu">
            ${
              controls?.suspendSupported
                ? html`<button
                    class="panel-button"
                    data-control="suspend"
                    type="button"
                    role="menuitem"
                    title=${this.localize(
                      controls.suspended ? "camera.resume" : "camera.suspend",
                    )}
                    aria-label=${this.localize(
                      controls.suspended ? "camera.resume" : "camera.suspend",
                    )}
                    ?disabled=${controls.suspendPending}
                    @click=${this._toggleSuspended}
                  >
                    ${renderIcon("power")}
                  </button>`
                : null
            }
            <button
              class="panel-button"
              data-control="picture-in-picture"
              type="button"
              role="menuitem"
              title=${this.localize(
                controls?.pictureInPictureActive
                  ? "camera.exit_pip"
                  : "camera.enter_pip",
              )}
              aria-label=${this.localize(
                controls?.pictureInPictureActive
                  ? "camera.exit_pip"
                  : "camera.enter_pip",
              )}
              ?disabled=${!controls?.pictureInPictureSupported}
              @click=${this._togglePictureInPicture}
            >${renderIcon("pipPopOut")}</button>
            <button
              class="panel-button"
              data-control="fullscreen"
              type="button"
              role="menuitem"
              title=${this.localize(
                controls?.fullscreenActive
                  ? "camera.exit_fullscreen"
                  : "camera.enter_fullscreen",
              )}
              aria-label=${this.localize(
                controls?.fullscreenActive
                  ? "camera.exit_fullscreen"
                  : "camera.enter_fullscreen",
              )}
              ?disabled=${!controls?.fullscreenSupported}
              @click=${this._toggleFullscreen}
            >${renderIcon(
              controls?.fullscreenActive ? "fullscreenExit" : "fullscreen",
            )}</button>
          </div>
          <button
            class="control more-toggle"
            data-control="more"
            type="button"
            title=${this.localize("camera.more_actions")}
            aria-label=${this.localize("camera.more_actions")}
            aria-haspopup="menu"
            aria-expanded=${this._moreExpanded ? "true" : "false"}
            @pointerup=${releaseTouchFocus}
            @click=${this._toggleMore}
          >${renderIcon("dotsVertical")}</button>
        </div>
      </div>
    </${videoControlBarTag}>
    <${toastRegionTag}
      class="control-toasts"
      mode="overlay"
      .notices=${this._toasts.notices}
    ></${toastRegionTag}>`;
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._cameraContext = undefined;
    this._clearVolumeDismissTimer();
    this._cancelVolumePress();
    this._releasePanelHold?.();
    this._releasePanelHold = undefined;
    super.disconnectedCallback();
  }

  protected updated(): void {
    const root = this.getRootNode();
    const stage =
      root instanceof ShadowRoot
        ? (root.querySelector<HTMLElement>(".camera-carousel") ?? undefined)
        : undefined;
    this._stageResize.observe(
      stage,
      this.renderRoot.querySelector<HTMLButtonElement>(
        ".stage-resize-handle",
      ) ?? undefined,
    );
  }

  private _bindCameraSession(): void {
    if (this._cameraContext === this.cameraSession) return;
    this._unsubscribe?.();
    this._cameraContext = this.cameraSession;
    this._unsubscribe = this.cameraSession?.subscribe((camera) => {
      if (camera?.entityId !== this._camera?.entityId) {
        this._closeMore(false);
        this._closeVolume(false);
      }
      this._camera = camera;
      this.requestUpdate();
    });
  }

  private readonly _handleSurfacePointerDown = (event: PointerEvent): void => {
    event.stopPropagation();
    this._camera?.revealOverlay();
    this._holdPanel();
  };

  private readonly _handleSurfacePointerEnd = (event: PointerEvent): void => {
    event.stopPropagation();
    if (!this._moreExpanded && !this._volumeExpanded) {
      this._releasePanelHold?.();
      this._releasePanelHold = undefined;
    }
  };

  private _holdPanel = (): void => {
    this._releasePanelHold ??= this._camera?.holdOverlay();
  };

  private readonly _takeSnapshot = (): void => {
    const controls = this._camera?.controls;
    if (!controls?.snapshotAvailable || controls.snapshotPending) return;
    void this._perform(
      () => controls.takeSnapshot(),
      "camera.snapshot_downloaded",
      "camera.snapshot_failed",
      "camera-snapshot",
    );
  };

  private readonly _toggleSuspended = (): void => {
    const controls = this._camera?.controls;
    if (!controls?.suspendSupported || controls.suspendPending) return;
    this._closeMore();
    void this._perform(
      () => controls.setSuspended(!controls.suspended),
      undefined,
      controls.suspended ? "camera.resume_failed" : "camera.suspend_failed",
      "camera-runtime",
    );
  };

  private readonly _togglePictureInPicture = (): void => {
    const controls = this._camera?.controls;
    if (!controls?.pictureInPictureSupported) return;
    this._closeMore();
    void this._perform(
      () => controls.togglePictureInPicture(),
      undefined,
      "camera.action_failed",
      "camera-picture-in-picture",
    );
  };

  private readonly _toggleFullscreen = (): void => {
    const controls = this._camera?.controls;
    if (!controls?.fullscreenSupported) return;
    this._closeMore();
    void this._perform(
      () => controls.toggleFullscreen(),
      undefined,
      "camera.action_failed",
      "camera-fullscreen",
    );
  };

  private async _perform(
    action: () => Promise<void>,
    successKey: Parameters<LocalizeFunction>[0] | undefined,
    fallbackErrorKey: Parameters<LocalizeFunction>[0],
    toastKey: string,
  ): Promise<void> {
    try {
      await action();
      if (successKey) {
        this._toasts.success(this.localize(successKey), { key: toastKey });
      }
    } catch (error) {
      this._toasts.error(
        error instanceof Error
          ? error.message
          : this.localize(fallbackErrorKey),
        { key: toastKey },
      );
    }
  }

  private readonly _handleVolumePointerDown = (event: PointerEvent): void => {
    this._pressPointerType = event.pointerType;
    this._volumePress.handlePointerDown(event);
  };

  private _beginVolumePress(): void {
    const pointerType = this._pressPointerType;
    this._cancelVolumePress();
    this._longPressOpened = false;
    if (pointerType !== "touch") return;
    this._volumePressTimer = setTimeout(() => {
      this._volumePressTimer = undefined;
      this._longPressOpened = true;
      this._openVolume();
    }, RECORDED_VOLUME_LONG_PRESS_MS);
  }

  private _finishVolumePress(cancelled: boolean): void {
    const longPressOpened = this._longPressOpened;
    this._cancelVolumePress();
    if (!cancelled && longPressOpened) this._suppressVolumeClick = true;
  }

  private _cancelVolumePress(): void {
    if (this._volumePressTimer) clearTimeout(this._volumePressTimer);
    this._volumePressTimer = undefined;
    this._longPressOpened = false;
  }

  private readonly _toggleMute = (event: MouseEvent): void => {
    event.stopPropagation();
    if (this._suppressVolumeClick) {
      this._suppressVolumeClick = false;
      return;
    }
    const camera = this._camera;
    if (!camera) return;
    camera.setMuted(!camera.muted);
    this._openVolume();
  };

  private readonly _changeVolume = (event: Event): void => {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    this._camera?.controls?.setVolume(value);
    this._restartVolumeDismiss();
  };

  private readonly _handleVolumePointerEnter = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._volumeHover = true;
    this._camera?.revealOverlay();
    this._holdPanel();
    this.requestUpdate();
  };

  private readonly _handleVolumePointerLeave = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    this._volumeHover = false;
    if (!this._volumeExpanded && !this._moreExpanded) {
      this._releasePanelHold?.();
      this._releasePanelHold = undefined;
    }
    this.requestUpdate();
  };

  private _openVolume(): void {
    this._closeMore(false);
    this._volumeExpanded = true;
    this._camera?.revealOverlay();
    this._holdPanel();
    this._restartVolumeDismiss();
    this.requestUpdate();
  }

  private _restartVolumeDismiss = (): void => {
    this._clearVolumeDismissTimer();
    this._volumeDismissTimer = setTimeout(
      () => this._closeVolume(),
      RECORDED_TRANSPORT_POPOVER_DISMISS_MS,
    );
  };

  private _closeVolume(requestUpdate = true): void {
    this._clearVolumeDismissTimer();
    this._volumeExpanded = false;
    if (!this._volumeHover && !this._moreExpanded) {
      this._releasePanelHold?.();
      this._releasePanelHold = undefined;
    }
    if (requestUpdate) this.requestUpdate();
  }

  private _clearVolumeDismissTimer(): void {
    if (this._volumeDismissTimer) clearTimeout(this._volumeDismissTimer);
    this._volumeDismissTimer = undefined;
  }

  private readonly _toggleMore = (event: MouseEvent): void => {
    event.stopPropagation();
    if (this._moreExpanded) this._closeMore();
    else {
      this._closeVolume(false);
      this._moreExpanded = true;
      this._camera?.revealOverlay();
      this._holdPanel();
      this.requestUpdate();
    }
  };

  private _closeMore(requestUpdate = true): void {
    this._moreExpanded = false;
    if (!this._volumeExpanded && !this._volumeHover) {
      this._releasePanelHold?.();
      this._releasePanelHold = undefined;
    }
    if (requestUpdate) this.requestUpdate();
  }

  static styles = cameraLiveControlsStyles;
}

if (!customElements.get(CAMERA_LIVE_CONTROLS_TAG)) {
  customElements.define(CAMERA_LIVE_CONTROLS_TAG, CameraLiveControls);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_LIVE_CONTROLS_TAG]: CameraLiveControls;
  }
}
