import { html, LitElement } from "lit";
import {
  RECORDED_MEDIA_VIDEO_OVERLAY_TAG,
  RECORDED_MEDIA_DIMENSIONS_EVENT,
  RECORDED_VIDEO_CLOSE_EVENT,
} from "../../../core/constants";
import { isMediaFullscreenActive } from "../../../core/fullscreen";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import type {
  RecordedMediaCameraAnchor,
  RecordedMediaRequest,
  RecordedMediaDimensions,
} from "../../../core/recorded-media";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
} from "../../../ui/motion";
import { PresentationLayerController } from "../../../ui/presentation-layer.controller";
import type { ToastNotice } from "../../../ui/toast/manager";
import { MediaStageResizeController } from "../../../ui/media-overlay/stage-resize.controller";
import { stageResizeHandleStyles } from "../../../ui/media-overlay/stage-resize-handle.styles";
import { renderIcon } from "../../../ui/icons";
import type { RecordedVideoPlayer } from "../recorded-video-player";
import { activityActionStyles } from "../../../ui/activity-list/action.styles";
import { buttonBaseStyles } from "../../../ui/controls/button.styles";
import { recordedMediaHeading } from "../media-information";
import { RecordedMediaDialogContent } from "../dialog-content";
import { videoOverlayStyles } from "./video-overlay.styles";

/** Covers Camera's public viewport without replacing the live presentation beneath it. */
export class RecordedMediaVideoOverlay extends LitElement {
  public static properties = {
    api: { attribute: false },
    localize: { attribute: false },
    notices: { attribute: false },
    request: { attribute: false },
  };

  public api?: HomeAssistantApi;
  public localize: LocalizeFunction = englishLocalize;
  public notices: readonly ToastNotice[] = [];
  public request?: RecordedMediaRequest;

  private readonly _layer = new PresentationLayerController(this, () =>
    this._syncGeometry(),
  );
  private readonly _motion = new OwnedMotion();
  private readonly _content = new RecordedMediaDialogContent(this);
  private readonly _resize = new MediaStageResizeController(this, {
    presentationAspectRatioProperty:
      "--wzc-recorded-media-presentation-aspect-ratio",
    onSizeChange: (size) => {
      this._anchor()?.setActiveCameraStageSize(size);
      this._syncGeometry();
    },
    onMediaPresentationScaleChange: (scale) =>
      this._media()?.setBasePresentationScale(scale),
    onInteraction: (interaction) => {
      const media = this._media();
      if (interaction.phase === "start") media?.beginStageResizeReturn();
      else if (interaction.phase === "update")
        media?.updateStageResizeReturn(interaction.returnProgress);
      else media?.endStageResizeReturn();
    },
  });
  private _observer?: ResizeObserver;
  private _open = false;
  private _closing = false;
  private _generation = 0;
  private _opener?: HTMLElement;

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      RECORDED_MEDIA_DIMENSIONS_EVENT,
      this._handleDimensions,
    );
  }

  protected render() {
    const title = recordedMediaHeading(
      this.request,
      this.localize,
      this.api?.locale,
    );
    return html`<dialog
      popover="manual"
      tabindex="-1"
      aria-label=${title}
      @keydown=${this._handleKeyDown}
    >
      ${this._content.render({
        active: Boolean(this.request),
        overlay: true,
        api: this.api,
        localize: this.localize,
        notices: this.notices,
        request: this.request,
        close: this.close,
        mediaResizeControl: this._renderResizeHandle(),
      })}
    </dialog>`;
  }

  private _renderResizeHandle(): unknown {
    return html`<button
      class="stage-resize-handle"
      slot="media-resize-handle"
      type="button"
      role="slider"
      aria-label=${this.localize("camera.stage_height")}
      title=${this.localize("camera.stage_resize_title")}
      aria-orientation="vertical"
      @pointerdown=${this._resize.handlePointerDown}
      @pointermove=${this._resize.handlePointerMove}
      @pointerup=${this._resize.handlePointerUp}
      @pointercancel=${this._resize.handlePointerCancel}
      @lostpointercapture=${this._resize.handleLostPointerCapture}
      @dblclick=${this._resize.handleDoubleClick}
      @keydown=${this._resize.handleKeyDown}
    >
      ${renderIcon("chevronDown")}
    </button>`;
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    this._resize.observe(
      this.renderRoot.querySelector<HTMLElement>(".surface") ?? undefined,
      this.renderRoot.querySelector<HTMLButtonElement>(
        ".stage-resize-handle",
      ) ?? undefined,
    );
    if (!changed.has("request") || !this.request) return;
    this._resize.configure(this.request.id);
    if (!this._open) {
      const dialog = this._dialog();
      if (!dialog) return;
      this._opener = this._focusedElement();
      this._syncGeometry();
      const bounds = this._anchor()?.getActiveCameraStageRect();
      if (bounds)
        this._resize.setSize({
          heightRatio: bounds.height / bounds.width,
          resized: bounds.height / bounds.width > 9 / 16 + 0.005,
        });
      if (typeof dialog.showPopover === "function") dialog.showPopover();
      else dialog.show();
      this._open = true;
      this._layer.activate(dialog);
      this._observer = new ResizeObserver(this._syncGeometry);
      const card = this._layer.ownerCard;
      if (card) this._observer.observe(card);
      document.addEventListener("fullscreenchange", this._syncGeometry);
      document.addEventListener("webkitfullscreenchange", this._syncGeometry);
      window.addEventListener("resize", this._syncGeometry);
      window.addEventListener("scroll", this._syncGeometry, true);
      dialog.focus({ preventScroll: true });
      this._animate(false, true);
    } else if (this._closing) {
      this._closing = false;
      this._animate(false);
    }
  }

  public close = (): void => {
    if (!this._open || this._closing) return;
    this._closing = true;
    this._animate(true);
  };

  public disconnectedCallback(): void {
    this.removeEventListener(
      RECORDED_MEDIA_DIMENSIONS_EVENT,
      this._handleDimensions,
    );
    this._generation += 1;
    this._motion.cancel();
    this._dismiss();
    super.disconnectedCallback();
  }

  private _animate(closing: boolean, entering = false): void {
    const surface = this.renderRoot.querySelector<HTMLElement>(".surface");
    if (!surface) return;
    this._motion.stop();
    const dialog = this._dialog();
    if (dialog) dialog.style.overflow = "hidden";
    const start = entering
      ? "translateY(100%)"
      : getComputedStyle(surface).transform;
    const target = closing ? "translateY(100%)" : "translateY(0%)";
    const generation = ++this._generation;
    surface.style.transform = target;
    this._motion.start(
      surface,
      { transform: [start, target] },
      {
        duration: motionDurations.layout,
        ease: motionEasings.standard,
        onComplete: () => {
          if (generation !== this._generation) return;
          this._motion.cancel();
          surface.style.transform = target;
          if (!closing) {
            if (dialog) dialog.style.overflow = "visible";
            return;
          }
          this._dismiss();
          if (this._opener?.isConnected)
            this._opener.focus({ preventScroll: true });
          this.dispatchEvent(
            new CustomEvent(RECORDED_VIDEO_CLOSE_EVENT, {
              bubbles: true,
              composed: true,
            }),
          );
        },
      },
    );
  }

  private _dialog(): HTMLDialogElement | null {
    return this.renderRoot.querySelector("dialog");
  }

  private readonly _syncGeometry = (): void => {
    const dialog = this._dialog();
    const bounds = this._anchor()?.getActiveCameraStageRect();
    if (!dialog || !bounds) return;
    const spaceBelow = window.innerHeight - bounds.bottom - 8;
    const dockDetails = spaceBelow < 120 && isMediaFullscreenActive();
    dialog.toggleAttribute("data-dock-details", dockDetails);
    const appearance = this._anchor()?.getActiveCameraStageAppearance?.();
    const radius =
      appearance?.rounded === false ? "0px" : "var(--wzc-live-radius)";
    Object.assign(dialog.style, {
      borderRadius: radius,
      left: `${bounds.left}px`,
      top: `${bounds.top}px`,
      width: `${bounds.width}px`,
      height: `${bounds.height}px`,
    });
    dialog.style.setProperty("--wzc-recorded-details-radius", radius);
    dialog.style.setProperty(
      "--wzc-recorded-details-shadow",
      appearance?.shadow === "none"
        ? "none"
        : appearance?.shadow === "small"
          ? "var(--wzc-shadow-small)"
          : "var(--wzc-live-shadow)",
    );
    dialog.style.setProperty(
      "--wzc-recorded-details-max-height",
      `${dockDetails ? Math.min(bounds.height * 0.6, bounds.height - 96) : Math.max(120, spaceBelow)}px`,
    );
  };

  private _anchor(): RecordedMediaCameraAnchor | undefined {
    return this._layer.ownerCard as RecordedMediaCameraAnchor | undefined;
  }

  private _media(): RecordedVideoPlayer | undefined {
    return (
      this.renderRoot.querySelector<RecordedVideoPlayer>(
        "wzc-recorded-video-player, wzc-recorded-snapshot-player",
      ) ?? undefined
    );
  }

  private readonly _handleDimensions = (
    event: CustomEvent<RecordedMediaDimensions>,
  ): void => {
    event.stopPropagation();
    this._resize.setMediaDimensions(event.detail.width, event.detail.height);
  };

  private _dismiss(): void {
    this._observer?.disconnect();
    this._observer = undefined;
    document.removeEventListener("fullscreenchange", this._syncGeometry);
    document.removeEventListener("webkitfullscreenchange", this._syncGeometry);
    window.removeEventListener("resize", this._syncGeometry);
    window.removeEventListener("scroll", this._syncGeometry, true);
    this._layer.deactivate();
    const dialog = this._dialog();
    if (dialog?.matches(":popover-open")) dialog.hidePopover();
    else if (dialog?.open) dialog.close();
    this._open = false;
  }

  private _focusedElement(): HTMLElement | undefined {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement)
      active = active.shadowRoot.activeElement;
    return active instanceof HTMLElement ? active : undefined;
  }

  private readonly _handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  };

  public static styles = [
    buttonBaseStyles,
    activityActionStyles,
    stageResizeHandleStyles,
    videoOverlayStyles,
  ];
}

if (!customElements.get(RECORDED_MEDIA_VIDEO_OVERLAY_TAG)) {
  customElements.define(
    RECORDED_MEDIA_VIDEO_OVERLAY_TAG,
    RecordedMediaVideoOverlay,
  );
}
