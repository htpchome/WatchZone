import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { repeat } from "lit/directives/repeat.js";
import { renderIcon } from "../../../ui/icons";
import {
  CAMERA_PREVIEW_TAG,
  PREVIEW_TILE_TAG,
  PREVIEW_CAMERA_SELECT_EVENT,
  ACTIVITY_TAKEOVER_TOGGLE_TAG,
} from "../../../core/constants";
import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  activityClassificationModeIncludes,
  type CameraConfig,
  type PreviewPageConfig,
} from "../../../core/config";
import type {
  HomeAssistant,
  HomeAssistantApi,
} from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import { getMediaSessionManager } from "../../../core/media-session-manager";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { StageNavigationContext } from "../../stage-navigation-context";
import { PageLiveActivityController } from "../../activity/page-live-activity.controller";
import type { StageLiveActivityContext } from "../../live-activity-context";
import "../../activity/activity-takeover-toggle";
import "./preview-tile";
import { cameraPreviewStyles } from "./preview.styles";

const tileTag = unsafeStatic(PREVIEW_TILE_TAG);
const takeoverTag = unsafeStatic(ACTIVITY_TAKEOVER_TOGGLE_TAG);
const previewSelectionEvent = unsafeStatic(PREVIEW_CAMERA_SELECT_EVENT);
const PREVIEW_SIZES = [
  "small",
  "medium",
  "large",
  "extra_large",
  "full",
] as const;

/** Preview owns the camera collection; Stage owns page navigation and geometry. */
export class CameraPreviewModule extends LitElement {
  static properties = {
    cameras: { attribute: false },
    settings: { attribute: false },
    hass: { attribute: false },
    api: { attribute: false },
    navigation: { attribute: false },
    liveActivity: { attribute: false },
    selection: { attribute: false },
    placeableId: { attribute: false },
    localize: { attribute: false },
    mobileDataSaving: { attribute: false },
    roundedCorners: { attribute: false },
    shadows: { attribute: false },
    _grid: { state: true },
    _sizeIndex: { state: true },
    _refreshRevision: { state: true },
  };
  public cameras: readonly CameraConfig[] = [];
  public settings: PreviewPageConfig = DEFAULT_PREVIEW_PAGE_CONFIG;
  public hass?: HomeAssistant;
  public api?: HomeAssistantApi;
  public navigation?: StageNavigationContext;
  public liveActivity?: StageLiveActivityContext;
  public selection?: CameraSelectionContext;
  public placeableId = "";
  public localize: LocalizeFunction = englishLocalize;
  public mobileDataSaving = false;
  public roundedCorners = true;
  public shadows = true;
  private _grid = true;
  private _sizeIndex = 0;
  private _refreshRevision = 0;
  private _observer?: IntersectionObserver;
  private readonly _observed = new Set<Element>();
  private readonly _visible = new Set<string>();
  private _snapshotTimer?: ReturnType<typeof setInterval>;
  private _publishedSelection?: CameraSelectionContext;
  private _publishedId = "";
  private readonly _activity = new PageLiveActivityController(
    this,
    () => ({
      api: this.api,
      entityIds: this.cameras.map((camera) => camera.entity_id),
      highlightMode: "both",
      takeoverMode: this.settings.takeover,
      startTakeoverEnabled: this.settings.takeover !== "off",
      onTakeover: (entityId) => this.navigation?.openCamera(entityId),
      onTakeoverEnd: () => true,
    }),
    () => this.liveActivity,
    "preview",
  );

  public connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("visibilitychange", this._visibilityChanged);
    this._startSnapshotTimer();
    this.requestUpdate();
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("settings")) this._startSnapshotTimer();
    getMediaSessionManager().setCameraRetentionPreference(
      this,
      this.cameras.map((camera) => camera.entity_id),
      this.mobileDataSaving ? "reduced_bandwidth" : "automatic",
    );
  }

  protected render() {
    const hidden = document.visibilityState !== "visible";
    const size = PREVIEW_SIZES[this._sizeIndex] ?? "small";
    const nextSize =
      PREVIEW_SIZES[(this._sizeIndex + 1) % PREVIEW_SIZES.length] ?? "small";
    const grid = CLIENT_PROFILE.isPhone ? this._grid : size !== "full";
    const sizeLabel = CLIENT_PROFILE.isPhone
      ? this.localize(this._grid ? "preview.list" : "preview.grid")
      : this.localize("preview.size_control", {
          current: this.localize(`preview.size_${size}`),
          next: this.localize(`preview.size_${nextSize}`),
        });
    return staticHtml`<section
      class="viewport"
      aria-label=${this.localize("preview.title")}
    >
      <header class="toolbar">
        <h2>${this.localize("preview.title")}</h2>
        ${staticHtml`<${takeoverTag} .cameraSelection=${this.selection} .targetModuleId=${this.placeableId} .localize=${this.localize}></${takeoverTag}>`}
        <button
          class="wzc-toolbar-icon-button"
          type="button"
          data-preview-size-control
          aria-label=${sizeLabel}
          title=${sizeLabel}
          aria-pressed=${CLIENT_PROFILE.isPhone ? String(this._grid) : nothing}
          @click=${this._cycleSize}
        >
          ${renderIcon(CLIENT_PROFILE.isPhone && this._grid ? "viewList" : "viewGrid")}
        </button>
      </header>
      <div
        data-size=${CLIENT_PROFILE.isPhone ? (this._grid ? "grid" : "full") : size}
        class=${`tiles${grid ? " grid" : ""}${CLIENT_PROFILE.isPhone ? " phone" : ""}${this.roundedCorners ? "" : " square"}${this.shadows ? "" : " no-shadows"}`}
        @${previewSelectionEvent}=${this._selectCamera}
      >
        ${repeat(
          this.cameras,
          (camera) => camera.entity_id,
          (camera) => {
            const label = this._label(camera);
            const classification = this._activity.classifications.get(
              camera.entity_id,
            );
            const live =
              this.settings.live === "always" ||
              this._activity.hasActivity(
                camera.entity_id,
                this.settings.live === "both" ? undefined : this.settings.live,
              );
            const highlight =
              classification &&
              activityClassificationModeIncludes(
                this.settings.highlight,
                classification,
              )
                ? classification
                : undefined;
            return staticHtml`<${tileTag} data-entity-id=${camera.entity_id} .api=${this.api} .hass=${this.hass} .camera=${camera} .label=${label} .live=${live} .visible=${!hidden && this._visible.has(camera.entity_id)} .showMeta=${this.settings.show_meta} .classification=${highlight} .refreshRevision=${this._refreshRevision} .localize=${this.localize}></${tileTag}>`;
          },
        )}
        ${this.cameras.length === 0 ? html`<div class="empty">${this.localize("preview.empty")}</div>` : nothing}
      </div>
    </section>`;
  }

  protected updated(): void {
    if (!this.isConnected) return;
    if (
      this._publishedSelection !== this.selection ||
      this._publishedId !== this.placeableId
    ) {
      this._publishedSelection?.clear(this._publishedId, this);
      this._publishedSelection = this.selection;
      this._publishedId = this.placeableId;
    }
    this.selection?.publish(
      this.placeableId,
      this,
      {
        items: this.cameras.map((camera) => ({
          entityId: camera.entity_id,
          label: this._label(camera),
          activity: this._activity.classifications.get(camera.entity_id),
        })),
        takeoverAvailable: this.settings.takeover !== "off",
        takeoverEnabled: this._activity.takeoverEnabled,
      },
      (entityId) => this.navigation?.openCamera(entityId),
      () => this._activity.toggleTakeover(),
    );
    const root = this.renderRoot.querySelector<HTMLElement>(".tiles");
    if (!root) return;
    this._observer ??= new IntersectionObserver(
      (entries) => {
        let changed = false;
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.entityId;
          if (!id) continue;
          const visible =
            entry.isIntersecting &&
            entry.intersectionRect.width > 0 &&
            entry.intersectionRect.height > 0;
          if (this._visible.has(id) === visible) continue;
          if (visible) this._visible.add(id);
          else this._visible.delete(id);
          changed = true;
        }
        if (changed) this.requestUpdate();
      },
      // The viewport root also clips through the collection and card's
      // ancestors. A collection-root observer considers an offscreen collection
      // fully visible, which would keep snapshots and live leases running.
      { root: null, threshold: 0 },
    );
    const current = new Set(root.children);
    for (const child of this._observed) {
      if (current.has(child)) continue;
      this._observer.unobserve(child);
      this._observed.delete(child);
      this._visible.delete((child as HTMLElement).dataset.entityId ?? "");
    }
    for (const child of current) {
      if (!this._observed.has(child)) {
        this._observer.observe(child);
        this._observed.add(child);
      }
    }
  }

  public disconnectedCallback(): void {
    document.removeEventListener("visibilitychange", this._visibilityChanged);
    this._observer?.disconnect();
    this._observer = undefined;
    this._observed.clear();
    this._visible.clear();
    if (this._snapshotTimer !== undefined) clearInterval(this._snapshotTimer);
    this._snapshotTimer = undefined;
    this._publishedSelection?.clear(this._publishedId, this);
    this._publishedSelection = undefined;
    getMediaSessionManager().clearCameraActivity(this);
    super.disconnectedCallback();
  }

  private readonly _cycleSize = (): void => {
    if (CLIENT_PROFILE.isPhone) this._grid = !this._grid;
    else this._sizeIndex = (this._sizeIndex + 1) % PREVIEW_SIZES.length;
  };

  private _label(camera: CameraConfig): string {
    const friendly =
      this.hass?.states[camera.entity_id]?.attributes.friendly_name;
    return (
      camera.title ||
      (typeof friendly === "string" ? friendly : camera.entity_id)
    );
  }
  private readonly _selectCamera = (event: CustomEvent<string>): void => {
    this.navigation?.openCamera(event.detail);
  };
  private readonly _visibilityChanged = (): void => {
    this._startSnapshotTimer();
    this._refreshRevision++;
  };
  private _startSnapshotTimer(): void {
    if (this._snapshotTimer !== undefined) clearInterval(this._snapshotTimer);
    this._snapshotTimer = undefined;
    if (this.isConnected && document.visibilityState === "visible")
      this._snapshotTimer = setInterval(() => {
        this._refreshRevision++;
      }, this.settings.snapshot_interval * 1000);
  }
  static styles = cameraPreviewStyles;
}

if (!customElements.get(CAMERA_PREVIEW_TAG))
  customElements.define(CAMERA_PREVIEW_TAG, CameraPreviewModule);
declare global {
  interface HTMLElementTagNameMap {
    [CAMERA_PREVIEW_TAG]: CameraPreviewModule;
  }
}
