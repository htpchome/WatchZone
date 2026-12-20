import { html, LitElement } from "lit";

import { CLIENT_PROFILE } from "../../../core/client-profile";

import {
  RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
  RECORDED_MEDIA_DIMENSIONS_EVENT,
  RECORDED_VIDEO_CLOSE_EVENT,
} from "../../../core/constants";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import type {
  RecordedMediaDimensions,
  RecordedMediaDrawerAnchor,
  RecordedMediaInitialGeometry,
  RecordedMediaRequest,
} from "../../../core/recorded-media";
import { RESPONSIVE_WIDTHS } from "../../../core/responsive-widths";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
} from "../../../ui/motion";
import { activityActionStyles } from "../../../ui/activity-list/action.styles";
import { buttonBaseStyles } from "../../../ui/controls/button.styles";
import { renderIcon } from "../../../ui/icons";
import {
  MediaStageResizeController,
  type MediaStageResizeContext,
  type MediaStageResizeInteraction,
} from "../../../ui/media-overlay/stage-resize.controller";
import type { ToastNotice } from "../../../ui/toast/manager";
import { RecordedMediaDialogContent } from "../dialog-content";
import { recordedMediaDialogContentStyles } from "../dialog-content.styles";
import { recordedMediaHeading } from "../media-information";
import { PresentationLayerController } from "../../../ui/presentation-layer.controller";
import { bottomDrawerStyles } from "./bottom-drawer.styles";

interface DrawerGesture {
  readonly pointerId: number;
  readonly startY: number;
}

interface RecordedMediaStageTarget extends HTMLElement {
  beginStageResizeReturn(): void;
  endStageResizeReturn(): void;
  setBasePresentationScale(scale: number): void;
  updateStageResizeReturn(progress: number): void;
}

const MIN_CLOSE_DISTANCE_PX = 72;
const CLOSE_DISTANCE_RATIO = 0.25;
const MAX_CLOSE_DISTANCE_PX = 180;

/** Non-blocking recorded-media shell that enters from the bottom edge. */
export class RecordedMediaBottomDrawer extends LitElement {
  public static properties = {
    api: { attribute: false },
    initialSize: { attribute: false },
    localize: { attribute: false },
    notices: { attribute: false },
    request: { attribute: false },
    _phoneLandscape: { state: true },
    _scrollAtTop: { state: true },
    _scrollAtEnd: { state: true },
  };

  public api?: HomeAssistantApi;
  public initialSize?: RecordedMediaInitialGeometry;
  public localize: LocalizeFunction = englishLocalize;
  public notices: readonly ToastNotice[] = [];
  public request?: RecordedMediaRequest;

  private readonly _layer = new PresentationLayerController(this, () =>
    this._syncGeometry(),
  );
  private _active = false;
  private _closing = false;
  private readonly _content = new RecordedMediaDialogContent(this);
  private _dragFrame?: number;
  private _expanded = false;
  private _cameraAnchor?: HTMLElement;
  private _cameraAnchorResize?: ResizeObserver;
  private _gesture?: DrawerGesture;
  private _mediaResizeBoundary?: number;
  private _mediaResizeChromeHeight?: number;
  private readonly _mediaResize = new MediaStageResizeController(this, {
    maximumHeightRatio: (context) => this._maximumMediaHeightRatio(context),
    onInteraction: (interaction) =>
      this._handleMediaResizeInteraction(interaction),
    onMediaPresentationScaleChange: (scale) =>
      this._mediaStageTarget()?.setBasePresentationScale(scale),
    presentationAspectRatioProperty:
      "--wzc-recorded-media-presentation-aspect-ratio",
    resizedClass: "stage-resized",
  });
  private readonly _motion = new OwnedMotion();
  private _offset = 0;
  private _pendingOffset = 0;
  private _portraitWidth?: number;
  private _phoneLandscape = false;
  private _scrollAtTop = true;
  private _scrollAtEnd = true;
  private _presentation?: "dialog" | "popover";
  private _transitionGeneration = 0;

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      RECORDED_MEDIA_DIMENSIONS_EVENT,
      this._handleMediaDimensions,
    );
  }

  public disconnectedCallback(): void {
    this.removeEventListener(
      RECORDED_MEDIA_DIMENSIONS_EVENT,
      this._handleMediaDimensions,
    );
    this._transitionGeneration += 1;
    this._motion.cancel();
    this._cancelGesture();
    this._removeViewportListeners();
    this._dismiss();
    super.disconnectedCallback();
  }

  protected render() {
    return html`<dialog
      popover="manual"
      tabindex="-1"
      aria-label=${
        recordedMediaHeading(this.request, this.localize, this.api?.locale) ||
        this.localize("reviews.activity")
      }
      @cancel=${this._preventCancel}
    >
      ${this._content.render({
        active: this._active,
        api: this.api,
        close: this.close,
        localize: this.localize,
        headerHandle: html`<div
          class="drawer-handle"
          aria-hidden="true"
        ></div>`,
        onHeaderPointerDown: this._startGesture,
        onHeaderPointerMove: this._moveGesture,
        onHeaderPointerUp: this._finishGesture,
        onHeaderPointerCancel: this._cancelGestureEvent,
        mediaResizeControl: this._renderMediaResizeHandle(),
        footerLeading: this._renderScrollControls(),
        onBodyScroll: this._syncScrollNavigation,
        notices: this.notices,
        onHeaderDoubleClick: this._toggleExpandedWidth,
        request: this.request,
      })}
    </dialog>`;
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("request") && this.request) {
      this._active = true;
      this._expanded = false;
      this._content.reset();
      this._mediaResize.configure(this.request.id);
      this._mediaResize.reset();
      this._mediaResizeBoundary = undefined;
      this._mediaResizeChromeHeight = undefined;
    }
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    this._mediaResize.setActive(!this._phoneLandscape);
    this._mediaResize.observe(
      this._content.mediaPresentationSurface ?? undefined,
      this.renderRoot.querySelector<HTMLButtonElement>(
        ".media-resize-handle",
      ) ?? undefined,
    );
    this._mediaStageTarget()?.setBasePresentationScale(
      this._mediaResize.mediaPresentationScale,
    );
    if (changed.has("request") && this.request) this._open();
    this._syncScrollNavigation();
  }

  public close = (): void => {
    void this._close();
  };

  private _open(): void {
    const dialog = this._dialog();
    if (!dialog || this._presentation || this._closing) return;
    this._syncGeometry();
    if (typeof dialog.showPopover === "function") {
      dialog.showPopover();
      this._presentation = "popover";
    } else {
      dialog.show();
      this._presentation = "dialog";
    }
    this._layer.activate(dialog);
    dialog.focus({ preventScroll: true });
    this._captureMediaResizeBoundary();
    this._addViewportListeners();
    const height = dialog.getBoundingClientRect().height;
    const generation = ++this._transitionGeneration;
    this._offset = 0;
    dialog.style.transform = `translateY(${height}px)`;
    this._motion.start(
      dialog,
      { transform: [`translateY(${height}px)`, "translateY(0px)"] },
      {
        duration: motionDurations.layout,
        ease: motionEasings.out,
        onComplete: () => {
          if (generation !== this._transitionGeneration || !this._presentation)
            return;
          this._motion.cancel();
          dialog.style.transform = "translateY(0px)";
          this._mediaResizeBoundary = undefined;
          this._mediaResizeChromeHeight = undefined;
          this._captureMediaResizeBoundary();
        },
      },
    );
  }

  private async _close(): Promise<void> {
    const dialog = this._dialog();
    if (!dialog || !this._presentation || this._closing) return;
    this._closing = true;
    this._cancelGesture();
    const generation = ++this._transitionGeneration;
    const height = dialog.getBoundingClientRect().height;
    const start = Math.max(0, this._offset);
    const animation = this._motion.start(
      dialog,
      {
        transform: [`translateY(${start}px)`, `translateY(${height}px)`],
      },
      {
        duration: motionDurations.settle,
        ease: motionEasings.out,
      },
    );
    await animation.then(
      () => undefined,
      () => undefined,
    );
    if (generation !== this._transitionGeneration) return;
    this._motion.cancel();
    dialog.style.removeProperty("transform");
    this._dismiss();
    this._removeViewportListeners();
    this._closing = false;
    this._active = false;
    this.requestUpdate();
    this.dispatchEvent(
      new CustomEvent(RECORDED_VIDEO_CLOSE_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  }

  private readonly _preventCancel = (event: Event): void => {
    event.preventDefault();
  };

  private readonly _startGesture = (event: PointerEvent): void => {
    if (event.button !== 0 || this._closing) return;
    const handle = event.currentTarget as HTMLElement;
    event.preventDefault();
    this._transitionGeneration += 1;
    this._motion.cancel();
    this._offset = Math.max(0, this._offset);
    this._pendingOffset = this._offset;
    this._gesture = { pointerId: event.pointerId, startY: event.clientY };
    handle.setPointerCapture(event.pointerId);
  };

  private readonly _moveGesture = (event: PointerEvent): void => {
    const gesture = this._gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    this._pendingOffset = Math.max(0, event.clientY - gesture.startY);
    this._dragFrame ??= requestAnimationFrame(this._commitGestureOffset);
  };

  private readonly _finishGesture = (event: PointerEvent): void => {
    const gesture = this._gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    this._flushGestureOffset();
    this._gesture = undefined;
    const handle = event.currentTarget as HTMLElement;
    if (handle.hasPointerCapture(event.pointerId)) {
      handle.releasePointerCapture(event.pointerId);
    }
    const dialog = this._dialog();
    if (!dialog) return;
    this._mediaResizeBoundary = undefined;
    this._mediaResizeChromeHeight = undefined;
    const threshold = Math.min(
      MAX_CLOSE_DISTANCE_PX,
      Math.max(
        MIN_CLOSE_DISTANCE_PX,
        dialog.getBoundingClientRect().height * CLOSE_DISTANCE_RATIO,
      ),
    );
    if (this._offset >= threshold) {
      void this._close();
      return;
    }
    this._settleOpen();
  };

  private readonly _cancelGestureEvent = (event: PointerEvent): void => {
    if (this._gesture?.pointerId !== event.pointerId) return;
    this._cancelGesture();
    this._settleOpen();
  };

  private _settleOpen(): void {
    const dialog = this._dialog();
    if (!dialog || !this._presentation || this._closing) return;
    const start = Math.max(0, this._offset);
    const generation = ++this._transitionGeneration;
    this._motion.start(
      dialog,
      { transform: [`translateY(${start}px)`, "translateY(0px)"] },
      {
        duration: motionDurations.settle,
        ease: motionEasings.standard,
        onComplete: () => {
          if (generation !== this._transitionGeneration || !this._presentation)
            return;
          this._offset = 0;
          this._motion.cancel();
          dialog.style.transform = "translateY(0px)";
        },
      },
    );
  }

  private readonly _commitGestureOffset = (): void => {
    this._dragFrame = undefined;
    this._offset = this._pendingOffset;
    const dialog = this._dialog();
    if (dialog) dialog.style.transform = `translateY(${this._offset}px)`;
  };

  private _flushGestureOffset(): void {
    if (this._dragFrame !== undefined) {
      cancelAnimationFrame(this._dragFrame);
      this._dragFrame = undefined;
    }
    this._commitGestureOffset();
  }

  private _cancelGesture(): void {
    if (this._dragFrame !== undefined) cancelAnimationFrame(this._dragFrame);
    this._dragFrame = undefined;
    const gesture = this._gesture;
    const handle = this.renderRoot.querySelector<HTMLElement>(".header");
    if (gesture && handle?.hasPointerCapture(gesture.pointerId)) {
      handle.releasePointerCapture(gesture.pointerId);
    }
    this._gesture = undefined;
    this._pendingOffset = this._offset;
  }

  private readonly _syncGeometry = (): void => {
    const dialog = this._dialog();
    if (!dialog) return;
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportWidth = viewport?.width ?? window.innerWidth;
    const viewportHeight = viewport?.height ?? window.innerHeight;
    this._phoneLandscape =
      CLIENT_PROFILE.isPhone && viewportWidth > viewportHeight;
    const card = this._layer.ownerCard as RecordedMediaDrawerAnchor | undefined;
    const camera = CLIENT_PROFILE.isPhone
      ? undefined
      : (card?.getRecordedMediaDrawerAnchor?.() ?? undefined);
    if (camera !== this._cameraAnchor) {
      this._cameraAnchorResize?.disconnect();
      this._cameraAnchor = camera;
      if (camera && typeof ResizeObserver !== "undefined") {
        this._cameraAnchorResize ??= new ResizeObserver(this._syncGeometry);
        this._cameraAnchorResize.observe(camera);
      }
    }
    const cameraRect = camera?.getBoundingClientRect();
    const anchorRect = cameraRect?.width ? cameraRect : undefined;
    const cardRect = card?.getBoundingClientRect();
    if (CLIENT_PROFILE.isPhone && viewportWidth <= viewportHeight)
      this._portraitWidth = viewportWidth;
    const desiredWidth = CLIENT_PROFILE.isPhone
      ? (this._portraitWidth ?? Math.min(viewportWidth, viewportHeight))
      : (anchorRect?.width ??
        (this._expanded
          ? RESPONSIVE_WIDTHS.extraWide
          : Math.max(
              cardRect?.width ?? viewportWidth,
              RESPONSIVE_WIDTHS.medium,
            )));
    const width = Math.min(desiredWidth, viewportWidth);
    const desiredLeft =
      anchorRect?.left ??
      (cardRect ? cardRect.left + (cardRect.width - width) / 2 : viewportLeft);
    const left = Math.min(
      Math.max(viewportLeft, desiredLeft),
      viewportLeft + viewportWidth - width,
    );
    dialog.style.inlineSize = `${width}px`;
    dialog.style.minInlineSize = anchorRect ? "0" : "";
    dialog.style.left = `${left}px`;
    dialog.style.setProperty(
      "--wzc-recorded-media-drawer-viewport-height",
      `${viewportHeight}px`,
    );
    dialog.style.setProperty(
      "--wzc-recorded-media-drawer-open-height",
      `${CLIENT_PROFILE.isPhone && viewportWidth > viewportHeight ? viewportHeight : viewportHeight * 0.82}px`,
    );
    this._mediaResizeBoundary = undefined;
    this._mediaResizeChromeHeight = undefined;
    if (this._presentation) this._captureMediaResizeBoundary();
  };

  private _addViewportListeners(): void {
    window.addEventListener("resize", this._syncGeometry);
    window.visualViewport?.addEventListener("resize", this._syncGeometry);
    window.visualViewport?.addEventListener("scroll", this._syncGeometry);
  }

  private _removeViewportListeners(): void {
    window.removeEventListener("resize", this._syncGeometry);
    window.visualViewport?.removeEventListener("resize", this._syncGeometry);
    window.visualViewport?.removeEventListener("scroll", this._syncGeometry);
  }

  private _dialog(): HTMLDialogElement | null {
    return this.renderRoot.querySelector("dialog");
  }

  private _dismiss(): void {
    this._layer.deactivate();
    this._cameraAnchorResize?.disconnect();
    this._cameraAnchor = undefined;
    const dialog = this._dialog();
    const presentation = this._presentation;
    this._presentation = undefined;
    if (!dialog || !presentation) return;
    if (presentation === "popover") {
      try {
        dialog.hidePopover();
      } catch {
        // The browser may already have removed the top-layer presentation.
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }

  private _renderMediaResizeHandle(): unknown {
    if (!this.request || this._phoneLandscape) return null;
    return html`<button
      class="media-resize-handle"
      slot="media-resize-handle"
      type="button"
      role="slider"
      title=${this.localize("camera.stage_resize_title")}
      aria-label=${this.localize("camera.stage_height")}
      aria-orientation="vertical"
      aria-valuenow=${String(this._mediaResize.heightPercentage)}
      aria-valuetext=${this.localize("camera.stage_height_value", {
        percent: this._mediaResize.heightPercentage,
      })}
      @pointerdown=${this._handleMediaResizePointerDown}
      @pointermove=${this._mediaResize.handlePointerMove}
      @pointerup=${this._mediaResize.handlePointerUp}
      @pointercancel=${this._mediaResize.handlePointerCancel}
      @lostpointercapture=${this._mediaResize.handleLostPointerCapture}
      @dblclick=${this._mediaResize.handleDoubleClick}
      @keydown=${this._mediaResize.handleKeyDown}
    >
      ${renderIcon("chevronDown")}
    </button>`;
  }

  private _renderScrollControls(): unknown {
    if (!this.request || !this._phoneLandscape) return null;
    return html`<div class="drawer-scroll-controls">
      <button
        class="wzc-icon-button wzc-activity-action"
        type="button"
        title=${this.localize("media_player.show_details")}
        aria-label=${this.localize("media_player.show_details")}
        ?disabled=${this._scrollAtEnd}
        @click=${() => this._jumpBody(false)}
      >
        <ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
      </button>
      <button
        class="wzc-icon-button wzc-activity-action"
        type="button"
        title=${this.localize("media_player.show_video")}
        aria-label=${this.localize("media_player.show_video")}
        ?disabled=${this._scrollAtTop}
        @click=${() => this._jumpBody(true)}
      >
        <ha-icon icon="mdi:chevron-up" aria-hidden="true"></ha-icon>
      </button>
    </div>`;
  }

  private readonly _syncScrollNavigation = (): void => {
    if (!this._phoneLandscape) return;
    const body = this.renderRoot.querySelector<HTMLElement>(".body");
    if (!body) return;
    this._scrollAtTop = body.scrollTop <= 1;
    this._scrollAtEnd =
      body.scrollTop + body.clientHeight >= body.scrollHeight - 1;
  };

  private _jumpBody(toVideo: boolean): void {
    const body = this.renderRoot.querySelector<HTMLElement>(".body");
    if (!body) return;
    const details = body.querySelector<HTMLElement>(
      ".media-information, wzc-recording-history-list",
    );
    body.scrollTop =
      toVideo || !details
        ? 0
        : body.scrollTop +
          details.getBoundingClientRect().top -
          body.getBoundingClientRect().top;
    this._syncScrollNavigation();
  }

  private readonly _toggleExpandedWidth = (event: MouseEvent): void => {
    event.preventDefault();
    if (CLIENT_PROFILE.isPhone || this._cameraAnchor) return;
    this._expanded = !this._expanded;
    this._syncGeometry();
  };

  private readonly _handleMediaDimensions = (
    event: CustomEvent<RecordedMediaDimensions>,
  ): void => {
    event.stopPropagation();
    this._mediaResize.setMediaDimensions(
      event.detail.width,
      event.detail.height,
    );
  };

  private readonly _handleMediaResizePointerDown = (
    event: PointerEvent,
  ): void => {
    this._captureMediaResizeBoundary();
    this._mediaResize.handlePointerDown(event);
  };

  private _captureMediaResizeBoundary(): void {
    if (
      this._mediaResizeBoundary !== undefined &&
      this._mediaResizeChromeHeight !== undefined
    ) {
      return;
    }
    const dialog = this._dialog();
    const footer =
      this.renderRoot.querySelector<HTMLElement>(".footer-actions");
    if (!dialog || !footer) return;
    const dialogRect = dialog.getBoundingClientRect();
    const footerRect = footer.getBoundingClientRect();
    const dialogStyle = getComputedStyle(dialog);
    const footerStyle = getComputedStyle(footer);
    const footerHeight = Math.max(
      footerRect.height,
      Number.parseFloat(footerStyle.minBlockSize) || 0,
    );
    const boundary = Math.min(
      footerRect.top,
      dialogRect.bottom -
        (Number.parseFloat(dialogStyle.paddingBlockEnd) || 0) -
        footerHeight,
    );
    if (boundary !== undefined && boundary > 0) {
      this._mediaResizeBoundary = boundary;
    }
    const stageRect =
      this._content.mediaPresentationSurface?.getBoundingClientRect();
    const handleRect = this.renderRoot
      .querySelector<HTMLElement>(".media-resize-handle")
      ?.getBoundingClientRect();
    if (stageRect && handleRect) {
      this._mediaResizeChromeHeight = Math.max(
        0,
        handleRect.bottom - stageRect.bottom,
      );
    }
  }

  private _mediaStageTarget(): RecordedMediaStageTarget | undefined {
    const target = this._content.mediaSurface;
    if (
      !target ||
      !("setBasePresentationScale" in target) ||
      !("beginStageResizeReturn" in target) ||
      !("updateStageResizeReturn" in target) ||
      !("endStageResizeReturn" in target)
    ) {
      return undefined;
    }
    return target as RecordedMediaStageTarget;
  }

  private _handleMediaResizeInteraction(
    interaction: MediaStageResizeInteraction,
  ): void {
    const target = this._mediaStageTarget();
    if (interaction.phase === "start") target?.beginStageResizeReturn();
    else if (interaction.phase === "update") {
      target?.updateStageResizeReturn(interaction.returnProgress);
    } else target?.endStageResizeReturn();
  }

  private _maximumMediaHeightRatio(context: MediaStageResizeContext): number {
    const stage = context.stage;
    const stageRect = stage?.getBoundingClientRect();
    const handle = context.handle;
    const handleRect = handle?.getBoundingClientRect();
    const footerRect = this.renderRoot
      .querySelector<HTMLElement>(".footer-actions")
      ?.getBoundingClientRect();
    if (
      !stageRect ||
      !stage ||
      !handle ||
      !handleRect ||
      !footerRect ||
      stageRect.width <= 0
    ) {
      return context.currentHeightRatio;
    }
    const handleHeight = Math.max(
      handleRect.height,
      Number.parseFloat(getComputedStyle(handle).blockSize) || 0,
    );
    const presentationFrameRect = stage.parentElement?.getBoundingClientRect();
    const interstitialHeight = Math.max(
      0,
      handleRect.top - stageRect.bottom,
      (presentationFrameRect?.bottom ?? stageRect.bottom) - stageRect.bottom,
    );
    const followingChromeHeight = Math.max(
      interstitialHeight + handleHeight,
      this._mediaResizeChromeHeight ?? 0,
    );
    const footerBoundary = Math.min(
      this._mediaResizeBoundary ?? footerRect.top,
      footerRect.top,
    );
    return Math.max(
      context.currentHeightRatio,
      (footerBoundary - stageRect.top - followingChromeHeight) /
        stageRect.width,
    );
  }

  static styles = [
    buttonBaseStyles,
    activityActionStyles,
    recordedMediaDialogContentStyles,
    bottomDrawerStyles,
  ];
}

if (!customElements.get(RECORDED_MEDIA_BOTTOM_DRAWER_TAG)) {
  customElements.define(
    RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
    RecordedMediaBottomDrawer,
  );
}

declare global {
  interface HTMLElementTagNameMap {
    [RECORDED_MEDIA_BOTTOM_DRAWER_TAG]: RecordedMediaBottomDrawer;
  }
}
