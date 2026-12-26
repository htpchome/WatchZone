import type { ReactiveController, ReactiveControllerHost } from "lit";

import { CARD_PRESENTATION_CHANGE_EVENT } from "../../core/constants";
import { CLIENT_PROFILE } from "../../core/client-profile";
import { RESPONSIVE_WIDTHS } from "../../core/responsive-widths";
import {
  activeCardHeightMode,
  type CardConfig,
  type CardHeightMode,
} from "../../core/config";
import {
  companionStageLayoutProfile,
  PHONE_STAGE_MAX_INLINE_SIZE,
  STAGE_LAYOUT_COMPANION_MOBILE,
  STAGE_LAYOUT_CONTAINER,
  STAGE_LAYOUT_PHONE_BROWSER,
  stageLayoutProfile,
  type StageLayoutProfile,
} from "../../stage/layout";
import { HomeAssistantLayoutBridge } from "./home-assistant-layout-bridge";
import type {
  CompanionStageGeometry,
  CompanionRotationSettlement,
} from "./companion-rotation-settlement";
import { ViewportFitController } from "./viewport-fit.controller";

export { HomeAssistantLayoutBridge } from "./home-assistant-layout-bridge";
export { ViewportFitController } from "./viewport-fit.controller";

interface CardLayoutHost extends ReactiveControllerHost, HTMLElement {
  readonly preview?: boolean;
  readonly renderRoot: DocumentFragment | HTMLElement;
}

const IMMERSIVE_GEOMETRY_PROPERTIES = [
  ["--wzc-immersive-safe-bottom", "safeBottom"],
  ["--wzc-immersive-safe-left", "safeLeft"],
  ["--wzc-immersive-safe-right", "safeRight"],
  ["--wzc-immersive-safe-top", "safeTop"],
  ["--wzc-immersive-viewport-height", "viewportHeight"],
  ["--wzc-immersive-viewport-left", "viewportLeft"],
  ["--wzc-immersive-viewport-top", "viewportTop"],
  ["--wzc-immersive-viewport-width", "viewportWidth"],
] as const satisfies readonly (readonly [
  string,
  keyof CompanionStageGeometry,
])[];

const STAGE_LAYOUT_CLIENT_MODE =
  CLIENT_PROFILE.isCompanionApp && CLIENT_PROFILE.isMobile
    ? STAGE_LAYOUT_COMPANION_MOBILE
    : CLIENT_PROFILE.isPhone ||
        (CLIENT_PROFILE.hasTouch &&
          (screen.width <= PHONE_STAGE_MAX_INLINE_SIZE ||
            screen.height <= PHONE_STAGE_MAX_INLINE_SIZE))
      ? STAGE_LAYOUT_PHONE_BROWSER
      : STAGE_LAYOUT_CONTAINER;
export const USES_MOBILE_STAGE =
  STAGE_LAYOUT_CLIENT_MODE !== STAGE_LAYOUT_CONTAINER;
const USE_MOBILE_HEIGHT_MODE = USES_MOBILE_STAGE;
const WIDE_EDITOR_PREVIEW_SCALE = "--wzc-wide-editor-preview-scale";

/** Owns card sizing and the feature-detected Home Assistant layout bridge. */
export class CardLayoutController implements ReactiveController {
  private readonly _companionPortraitQuery =
    STAGE_LAYOUT_CLIENT_MODE === STAGE_LAYOUT_COMPANION_MOBILE
      ? window.matchMedia("(orientation: portrait)")
      : undefined;
  private readonly _haLayout: HomeAssistantLayoutBridge;
  private _heightMode: CardHeightMode = "auto";
  private _wideEditorPreview = false;
  private _committedCompanionPortrait?: boolean;
  private _manualCompanionPortrait?: boolean;
  private _immersiveEligible = false;
  private _companionPendingPortrait?: boolean;
  private _companionSettlement?: Promise<CompanionRotationSettlement>;
  private _companionTransaction = 0;
  private _stageDialog?: HTMLDialogElement;
  private _stageDialogModal = false;
  private _dialogWarningReported = false;
  private _resizeFrame?: number;
  private readonly _resizeObserver =
    typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver(() => this._scheduleMeasure());
  private _sizeBoundary?: HTMLElement;
  private readonly _viewportFit: ViewportFitController;

  public constructor(
    private readonly _host: CardLayoutHost,
    private readonly _setLayoutProfile: (profile: StageLayoutProfile) => void,
    private readonly _hasWideEditorLayout: () => boolean,
  ) {
    this._haLayout = new HomeAssistantLayoutBridge(_host);
    this._viewportFit = new ViewportFitController(_host, this._scheduleMeasure);
    _host.addController(this);
  }

  public configure(config: CardConfig): void {
    const edgeToEdge = config.edge_to_edge_phone && CLIENT_PROFILE.isPhone;
    const mode = activeCardHeightMode(config, USE_MOBILE_HEIGHT_MODE);
    this._heightMode = mode;
    const fitViewport = mode === "fit_viewport";
    const companionFitViewport =
      edgeToEdge && CLIENT_PROFILE.isCompanionApp && fitViewport;
    const browserEdgeToEdge =
      fitViewport && edgeToEdge && CLIENT_PROFILE.application === "browser";
    const wasImmersiveEligible = this._immersiveEligible;
    this._immersiveEligible = config.stage_type === "full";

    this._host.classList.toggle("mobile-stage", USES_MOBILE_STAGE);
    this._host.classList.toggle("mobile-edge-to-edge", edgeToEdge);
    this._host.classList.toggle(
      "companion-edge-to-edge-fit-viewport",
      companionFitViewport,
    );
    this._haLayout.configure(edgeToEdge);
    this._viewportFit.configure(fitViewport, browserEdgeToEdge);
    if (!this._immersiveEligible) {
      if (wasImmersiveEligible) {
        this._manualCompanionPortrait = undefined;
        this._cancelCompanionSettlement();
        this._releaseCompanionTopLayer();
      }
    } else if (
      !wasImmersiveEligible &&
      this._committedCompanionPortrait === false
    ) {
      this._beginCompanionSettlement(false);
    }
    for (const value of ["auto", "fit-viewport", "fill-container"]) {
      this._host.classList.toggle(
        `height-mode-${value}`,
        value === mode.replaceAll("_", "-"),
      );
    }
    this._scheduleMeasure();
  }

  public hostConnected(): void {
    if (
      CLIENT_PROFILE.isAndroid &&
      STAGE_LAYOUT_CLIENT_MODE === STAGE_LAYOUT_COMPANION_MOBILE
    )
      this._host.classList.add("android-companion");
    this._companionPortraitQuery?.addEventListener(
      "change",
      this._handleCompanionOrientationChange,
    );
    window.addEventListener("resize", this._scheduleMeasure);
    window.visualViewport?.addEventListener("resize", this._scheduleMeasure);
  }

  public hostUpdated(): void {
    const widePreview =
      this._host.preview === true &&
      !USES_MOBILE_STAGE &&
      this._hasWideEditorLayout();
    if (widePreview !== this._wideEditorPreview) {
      this._wideEditorPreview = widePreview;
      this._host.classList.toggle("wide-editor-preview", widePreview);
      if (widePreview) this._resizeObserver?.observe(this._host);
      else {
        this._resizeObserver?.unobserve(this._host);
        this._host.style.removeProperty(WIDE_EDITOR_PREVIEW_SCALE);
      }
      this._scheduleMeasure();
    }
    const stageDialog =
      this._host.renderRoot.querySelector<HTMLDialogElement>(
        ".companion-stage-dialog",
      ) ?? undefined;
    if (stageDialog !== this._stageDialog) {
      this._stageDialog?.removeEventListener(
        "cancel",
        this._preventDialogClose,
      );
      this._stageDialog = stageDialog;
      this._stageDialog?.addEventListener("cancel", this._preventDialogClose);
      if (
        this._stageDialog &&
        this._committedCompanionPortrait === false &&
        this._host.classList.contains("companion-landscape-immersive") &&
        this._canUseCompanionTopLayer()
      ) {
        this._enterCompanionTopLayer();
      }
    }
    const boundary =
      this._host.renderRoot.querySelector<HTMLElement>(".shell") ?? undefined;
    if (!boundary || boundary === this._sizeBoundary) return;
    if (this._sizeBoundary) this._resizeObserver?.unobserve(this._sizeBoundary);
    this._sizeBoundary = boundary;
    this._resizeObserver?.observe(boundary);
    this._scheduleMeasure();
  }

  public hostDisconnected(): void {
    this._companionPortraitQuery?.removeEventListener(
      "change",
      this._handleCompanionOrientationChange,
    );
    window.removeEventListener("resize", this._scheduleMeasure);
    window.visualViewport?.removeEventListener("resize", this._scheduleMeasure);
    this._resizeObserver?.disconnect();
    this._sizeBoundary = undefined;
    this._wideEditorPreview = false;
    this._host.classList.remove("wide-editor-preview");
    this._host.style.removeProperty(WIDE_EDITOR_PREVIEW_SCALE);
    this._stageDialog?.removeEventListener("cancel", this._preventDialogClose);
    if (this._stageDialog?.open) this._stageDialog.close();
    this._stageDialog = undefined;
    this._stageDialogModal = false;
    if (this._resizeFrame !== undefined)
      cancelAnimationFrame(this._resizeFrame);
    this._resizeFrame = undefined;
    this._cancelCompanionSettlement();
    this._releaseCompanionTopLayer();
    this._committedCompanionPortrait = undefined;
    this._manualCompanionPortrait = undefined;
    this._haLayout.release();
  }

  private readonly _handleCompanionOrientationChange = (
    event: MediaQueryListEvent,
  ): void => {
    this._manualCompanionPortrait = undefined;
    this._beginCompanionSettlement(event.matches);
    this._scheduleMeasure();
  };

  private get _companionPortrait(): boolean | undefined {
    return (
      this._manualCompanionPortrait ?? this._companionPortraitQuery?.matches
    );
  }

  public readonly toggleCompanionLayout = (): void => {
    const portrait = this._companionPortrait;
    if (portrait === undefined || !this._canUseCompanionTopLayer()) return;
    this._manualCompanionPortrait = !portrait;
    this._beginCompanionSettlement(!portrait);
  };

  private readonly _scheduleMeasure = (event?: Event): void => {
    if (
      event?.type === "resize" &&
      this._companionPortraitQuery &&
      this._sizeBoundary
    ) {
      const portrait = this._companionPortrait!;
      if (
        this._committedCompanionPortrait !== undefined &&
        this._committedCompanionPortrait !== portrait &&
        this._companionPendingPortrait !== portrait
      )
        this._beginCompanionSettlement(portrait);
      if (this._companionPendingPortrait !== undefined)
        void this._companionSettlement?.then((controller) =>
          controller.refresh(),
        );
    }
    if (this._resizeFrame !== undefined)
      cancelAnimationFrame(this._resizeFrame);
    this._resizeFrame = requestAnimationFrame(() => {
      this._resizeFrame = undefined;
      const boundary = this._sizeBoundary;
      if (!boundary) return;
      let layoutWidth: number | undefined;
      if (this._wideEditorPreview) {
        const paneWidth = this._host.clientWidth;
        if (paneWidth <= 0) return;
        layoutWidth = Math.max(paneWidth, RESPONSIVE_WIDTHS.medium);
        const scale = String(paneWidth / layoutWidth);
        if (
          this._host.style.getPropertyValue(WIDE_EDITOR_PREVIEW_SCALE) !== scale
        )
          this._host.style.setProperty(WIDE_EDITOR_PREVIEW_SCALE, scale);
      }
      const bounds = boundary.getBoundingClientRect();
      const viewportBlockSize =
        window.visualViewport?.height ?? window.innerHeight;
      const constrainedBlockSize =
        this._heightMode === "fit_viewport"
          ? this._viewportFit.blockSize
          : this._heightMode === "fill_container" && bounds.height > 0
            ? bounds.height
            : undefined;
      const availableBlockSize = Math.min(
        constrainedBlockSize ?? viewportBlockSize,
        viewportBlockSize,
      );
      if (bounds.width <= 0 || availableBlockSize <= 0) return;
      if (this._companionPortraitQuery) {
        const portrait = this._companionPortrait!;
        if (
          !this._canUseCompanionTopLayer() &&
          bounds.width <= PHONE_STAGE_MAX_INLINE_SIZE
        ) {
          if (this._companionPendingPortrait !== undefined)
            this._cancelCompanionSettlement();
          if (this._committedCompanionPortrait !== true)
            this._commitCompanionProfile(true);
          return;
        }
        if (
          this._committedCompanionPortrait === undefined &&
          portrait &&
          this._companionPendingPortrait === undefined
        ) {
          this._commitCompanionProfile(true);
        } else if (
          this._committedCompanionPortrait !== portrait &&
          this._companionPendingPortrait !== portrait
        ) {
          this._beginCompanionSettlement(portrait);
        }
        return;
      }
      this._setLayoutProfile(
        stageLayoutProfile(
          layoutWidth ?? bounds.width,
          availableBlockSize,
          STAGE_LAYOUT_CLIENT_MODE,
        ),
      );
    });
  };

  private _beginCompanionSettlement(portrait: boolean): void {
    const transaction = ++this._companionTransaction;
    this._companionPendingPortrait = portrait;
    this._host.classList.add("companion-rotation-settling");
    const settlement = (this._companionSettlement ??=
      import("./companion-rotation-settlement").then(
        ({ CompanionRotationSettlement }) =>
          new CompanionRotationSettlement(this._host, CLIENT_PROFILE.isAndroid),
      ));
    void settlement.then((controller) => {
      if (transaction !== this._companionTransaction) return;
      const boundary = this._sizeBoundary;
      if (!boundary || this._companionPortrait !== portrait) {
        this._companionPendingPortrait = undefined;
        return;
      }
      controller.start(
        boundary,
        this._companionPortraitQuery!.matches,
        (geometry) => {
          if (transaction !== this._companionTransaction) return;
          this._viewportFit.useLayoutViewport(true);
          this._presentCompanionProfile(portrait, geometry);
          void this._finishCompanionProfileCommit(transaction, false);
        },
        (geometry) => {
          if (transaction !== this._companionTransaction) return;
          this._companionPendingPortrait = undefined;
          if (this._companionPortrait !== portrait) return;
          this._viewportFit.useLayoutViewport(false);
          this._presentCompanionProfile(portrait, geometry);
          void this._finishCompanionProfileCommit(transaction);
        },
      );
    });
  }

  private _commitCompanionProfile(
    portrait: boolean,
    geometry?: CompanionStageGeometry,
  ): void {
    const transaction = ++this._companionTransaction;
    this._presentCompanionProfile(portrait, geometry);
    void this._finishCompanionProfileCommit(transaction);
  }

  private _presentCompanionProfile(
    portrait: boolean,
    geometry?: CompanionStageGeometry,
  ): void {
    const immersive =
      !portrait && Boolean(geometry) && this._canUseCompanionTopLayer();
    if (immersive && geometry) {
      this._applyCompanionImmersiveGeometry(geometry);
      this._host.classList.add("companion-landscape-immersive");
    }
    if (immersive) this._enterCompanionTopLayer();
    else this._releaseCompanionTopLayer();
    this._committedCompanionPortrait = portrait;
    this._setLayoutProfile(companionStageLayoutProfile(portrait));
  }

  private async _finishCompanionProfileCommit(
    transaction: number,
    settled = true,
  ): Promise<void> {
    await this._host.updateComplete;
    if (transaction !== this._companionTransaction) return;
    if (settled) this._host.classList.remove("companion-rotation-settling");
    this._host.dispatchEvent(
      new CustomEvent(CARD_PRESENTATION_CHANGE_EVENT, {
        detail: { settled },
      }),
    );
    this._scheduleMeasure();
  }

  private _canUseCompanionTopLayer(): boolean {
    return (
      this._immersiveEligible &&
      !this._host.classList.contains("card-picker-preview-host") &&
      this._host.preview !== true
    );
  }

  private _applyCompanionImmersiveGeometry(
    geometry: CompanionStageGeometry,
  ): void {
    for (const [property, key] of IMMERSIVE_GEOMETRY_PROPERTIES) {
      this._host.style.setProperty(property, `${geometry[key]}px`);
    }
  }

  private _releaseCompanionTopLayer(): void {
    this._host.classList.remove("companion-landscape-immersive");
    for (const [property] of IMMERSIVE_GEOMETRY_PROPERTIES) {
      this._host.style.removeProperty(property);
    }
    this._leaveCompanionTopLayer();
  }

  private _cancelCompanionSettlement(): void {
    ++this._companionTransaction;
    this._viewportFit.useLayoutViewport(false);
    this._companionPendingPortrait = undefined;
    this._host.classList.remove("companion-rotation-settling");
    void this._companionSettlement?.then((controller) => {
      if (this._companionPendingPortrait === undefined) controller.cancel();
    });
  }

  private readonly _preventDialogClose = (event: Event): void => {
    event.preventDefault();
  };

  private _enterCompanionTopLayer(): void {
    const dialog = this._stageDialog;
    if (!dialog || this._stageDialogModal) return;
    try {
      if (dialog.open) dialog.close();
      dialog.showModal();
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("role", "dialog");
      this._stageDialogModal = true;
    } catch (error) {
      if (!dialog.open && dialog.isConnected) dialog.show();
      if (!this._dialogWarningReported) {
        this._dialogWarningReported = true;
        console.warn(
          "CameraOptics could not enter the Companion Stage top layer.",
          error,
        );
      }
    }
  }

  private _leaveCompanionTopLayer(): void {
    const dialog = this._stageDialog;
    if (!dialog || !this._stageDialogModal) return;
    if (dialog.open) dialog.close();
    if (dialog.isConnected) dialog.show();
    dialog.removeAttribute("aria-modal");
    dialog.setAttribute("role", "region");
    this._stageDialogModal = false;
  }
}

/** Projects device-specific appearance onto the stable presentation fields. */
export function activeDeviceAppearanceConfig(
  config: CardConfig,
  isPhone: boolean,
): CardConfig {
  if (!isPhone) return config;
  return {
    ...config,
    camera_bar_rounded_corners: config.camera_bar_rounded_corners_phone,
    camera_bar_shadows: config.camera_bar_shadows_phone,
    camera_rounded_corners: config.camera_rounded_corners_phone,
    camera_shadows: config.camera_shadows_phone,
    preview_camera_rounded_corners: config.preview_camera_rounded_corners_phone,
    preview_camera_shadows: config.preview_camera_shadows_phone,
    event_rounded_corners: config.event_rounded_corners_phone,
    event_shadows: config.event_shadows_phone,
    outer_padding: config.outer_padding_phone,
    outer_shadows: config.outer_shadows_phone,
    rounded_outer_corners: config.rounded_outer_corners_phone,
  };
}
