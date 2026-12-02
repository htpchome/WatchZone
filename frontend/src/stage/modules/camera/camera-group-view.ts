import { LitElement } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  CAMERA_GROUP_VIEW_TAG,
  CAMERA_OVERLAY_VISIBILITY_EVENT,
  CAMERA_VIEW_TAG,
} from "../../../core/constants";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { MediaOverlayVisibilityController } from "../../../ui/media-overlay/visibility.controller";
import { mediaInteractionOriginatesFromControl } from "../../../ui/zoom";
import type { CameraSessionContext } from "../../camera-session-context";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../../../core/config";
import type { CameraView } from "../../camera-presentation/camera-view";
import "../../camera-presentation/camera-view";
import { cameraGroupViewStyles } from "./camera-group-view.styles";

export type CameraGroupMode = "combined" | "main" | "secondary";

export interface GroupCameraItem {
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

const cameraViewTag = unsafeStatic(CAMERA_VIEW_TAG);

/** Renders a grouped pair as media only while publishing the primary session. */
export class CameraGroupView extends LitElement {
  public static properties = {
    active: { attribute: false, type: Boolean },
    api: { attribute: false },
    cameraSession: { attribute: false },
    cameras: { attribute: false },
    layout: { attribute: false },
    localize: { attribute: false },
    mode: { attribute: false },
    presentationId: { attribute: false },
    preview: { attribute: false, type: Boolean },
  };

  private readonly _overlay = new MediaOverlayVisibilityController(this, {
    onVisibilityChange: (visible) => this._emitOverlayVisibility(visible),
  });
  private _touchSurfaceActivation = false;

  public active = false;
  public api?: HomeAssistantApi;
  public cameraSession?: CameraSessionContext;
  public cameras: readonly [GroupCameraItem, GroupCameraItem] | readonly [] =
    [];
  public layout: "side_by_side" | "stacked" = "side_by_side";
  public localize: LocalizeFunction = englishLocalize;
  public mode: CameraGroupMode = "combined";
  public presentationId?: string;
  public preview = false;

  protected render() {
    if (this.cameras.length !== 2) return staticHtml``;
    return staticHtml`<div
      class="group"
      @camera-view-session-changed=${this._handleSessionChanged}
      @pointerenter=${this._handlePointerEnter}
      @pointermove=${this._handlePointerMove}
      @pointerleave=${this._handlePointerLeave}
      @pointerdown=${this._handlePointerDown}
      @pointerup=${this._handlePointerEnd}
      @pointercancel=${this._handlePointerCancel}
      @click=${this._handleClick}
      @focusin=${this._overlay.handleFocusIn}
      @focusout=${this._overlay.handleFocusOut}
    >
      <div class=${`feeds ${
        this.mode === "combined"
          ? this.layout === "stacked"
            ? "stacked"
            : "side-by-side"
          : "solo"
      }`}>
        ${this.cameras.map(
          (camera, index) => staticHtml`<div
            class=${
              this.mode === "combined" ||
              (this.mode === "main" && index === 0) ||
              (this.mode === "secondary" && index === 1)
                ? "feed"
                : "feed hidden"
            }
          >
            <${cameraViewTag}
              .active=${
                this.active &&
                (this.mode === "secondary" ? index === 1 : index === 0)
              }
              .connect=${this.active && this.mode !== (index === 0 ? "secondary" : "main")}
              .publishSession=${false}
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
              .overlayVisible=${this._overlay.visible}
              .discardSessionsOnDisconnect=${this.preview}
              .posterUrl=${camera.posterUrl}
              .startUnmutedPcTablet=${camera.startUnmutedPcTablet}
              .startUnmutedPhone=${camera.startUnmutedPhone}
            ></${cameraViewTag}>
          </div>`,
        )}
      </div>
    </div>`;
  }

  protected willUpdate(): void {
    this._overlay.setActive(this.active);
  }

  protected updated(): void {
    this._publishSession();
  }

  public disconnectedCallback(): void {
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

  private _publishSession(): void {
    if (!this.active) {
      this.cameraSession?.clear(this);
      return;
    }
    const focused =
      this._views[this.mode === "secondary" ? 1 : 0]?.getSession();
    if (!focused) return;
    this.cameraSession?.publish(this, {
      ...focused,
      overlayVisible: this._overlay.visible,
      overlayOwner: this,
      holdOverlay: () => this._overlay.hold(),
      revealOverlay: () => this._overlay.reveal(),
    });
  }

  private readonly _handleSessionChanged = (event: Event): void => {
    event.stopPropagation();
    this._publishSession();
  };

  private readonly _handlePointerEnter = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") this._overlay.handlePointerEnter(event);
  };

  private readonly _handlePointerMove = (event: PointerEvent): void => {
    this._overlay.handlePointerMove(event);
  };

  private readonly _handlePointerLeave = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") this._overlay.handlePointerLeave(event);
  };

  private readonly _handlePointerDown = (event: PointerEvent): void => {
    this._touchSurfaceActivation = false;
    if (event.pointerType !== "touch") {
      this._overlay.handlePointerDown(event);
      return;
    }
    if (!mediaInteractionOriginatesFromControl(event)) {
      this._touchSurfaceActivation = true;
    }
  };

  private readonly _handlePointerEnd = (event: PointerEvent): void => {
    this._overlay.handlePointerEnd(event);
  };

  private readonly _handlePointerCancel = (event: PointerEvent): void => {
    this._touchSurfaceActivation = false;
    this._overlay.handlePointerEnd(event);
  };

  private readonly _handleClick = (event: MouseEvent): void => {
    if (mediaInteractionOriginatesFromControl(event)) return;
    if (this._touchSurfaceActivation) {
      this._touchSurfaceActivation = false;
      this._overlay.revealFromTouch();
      return;
    }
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

  static styles = cameraGroupViewStyles;
}

if (!customElements.get(CAMERA_GROUP_VIEW_TAG)) {
  customElements.define(CAMERA_GROUP_VIEW_TAG, CameraGroupView);
}

declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_GROUP_VIEW_TAG]: CameraGroupView;
  }
}
