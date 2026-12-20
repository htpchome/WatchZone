import { activityClassificationModeIncludes } from "../../activity/classification";
import {
  cameraLabel,
  navigationPresentations,
  navigationSelectionItems,
} from "../../../core/camera-navigation";
import { cameraPresentationItems } from "../../../core/camera-groups";
import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { ref } from "lit/directives/ref.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { renderIcon } from "../../../ui/icons";
import { syncHomeAssistantButtonPopup } from "../../../ui/controls/ha-button-popup";
import {
  CAMERA_PREVIEW_TAG,
  APP_NAME,
  PREVIEW_TILE_TAG,
  PREVIEW_CAMERA_SELECT_EVENT,
  ACTIVITY_TAKEOVER_TOGGLE_TAG,
  SEGMENTED_CONTROL_TAG,
  SEGMENTED_CONTROL_VALUE_EVENT,
  TOAST_REGION_TAG,
} from "../../../core/constants";
import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  type CameraConfig,
} from "../../../core/config";
import type {
  HomeAssistant,
  HomeAssistantApi,
} from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { PreviewGridController } from "./preview-grid.controller";
import { getMediaSessionManager } from "../../../core/media-session-manager";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { StageNavigationContext } from "../../stage-navigation-context";
import { PageLiveActivityController } from "../../activity/page-live-activity.controller";
import type { StageLiveActivityContext } from "../../live-activity-context";
import "../../activity/activity-takeover-toggle";
import "./preview-tile";
import { cameraPreviewStyles } from "./preview.styles";
import { cameraGroupLabel } from "../../../ui/camera-group-label";
import type { CameraGroup } from "../../../api/camera-groups";
import { PreviewGroupsController } from "./preview-groups.controller";
import { AnchoredPopoverController } from "../../../ui/popover/anchored-popover.controller";
import { ToastManager } from "../../../ui/toast/manager";
import { PopoverInteractionController } from "../../../ui/popover/interaction.controller";
import "../../../ui/segmented-control";
import type { SegmentedControlValueDetail } from "../../../ui/segmented-control";
import type { CameraPreviewConfig } from "./index";

const tileTag = unsafeStatic(PREVIEW_TILE_TAG);
const takeoverTag = unsafeStatic(ACTIVITY_TAKEOVER_TOGGLE_TAG);
const previewSelectionEvent = unsafeStatic(PREVIEW_CAMERA_SELECT_EVENT);
const segmentedTag = unsafeStatic(SEGMENTED_CONTROL_TAG);
const groupSelectionEvent = unsafeStatic(SEGMENTED_CONTROL_VALUE_EVENT);
const toastTag = unsafeStatic(TOAST_REGION_TAG);

/** Preview owns the camera collection; Stage owns page navigation and geometry. */
export class CameraPreviewModule extends LitElement {
  static properties = {
    config: { attribute: false },
    hass: { attribute: false },
    api: { attribute: false },
    navigation: { attribute: false },
    liveActivity: { attribute: false },
    selection: { attribute: false },
    placeableId: { attribute: false },
    localize: { attribute: false },
    horizontalLights: { attribute: false },
    _groupMenuOpen: { state: true },
    _refreshRevision: { state: true },
  };
  public config: CameraPreviewConfig = {
    cameras: [],
    preview_page: DEFAULT_PREVIEW_PAGE_CONFIG,
    alert_detection_highlight: "both",
    alert_detection_takeover: "both",
    start_alert_takeover_on: false,
    mobile_data_saving: false,
    preview_camera_rounded_corners: true,
    preview_camera_shadows: true,
  };
  public hass?: HomeAssistant;
  public api?: HomeAssistantApi;
  public navigation?: StageNavigationContext;
  public liveActivity?: StageLiveActivityContext;
  public selection?: CameraSelectionContext;
  public placeableId = "";
  public localize: LocalizeFunction = englishLocalize;
  public horizontalLights = false;
  private readonly _grid = new PreviewGridController(this);
  private _groupMenuOpen = false;
  private readonly _toasts = new ToastManager(this);
  private readonly _groups = new PreviewGroupsController(this, () => {
    this._toasts.error(this.localize("camera_groups.load_failed"), {
      key: "groups-load",
    });
  });
  private readonly _groupInteraction = new PopoverInteractionController(
    this,
    () => this._groupMenuOpen,
    (open) => {
      this._groupMenuOpen = open;
    },
    ".group-trigger",
  );
  private readonly _groupPopover = new AnchoredPopoverController(
    this,
    () => this._groupMenuOpen,
    ".group-trigger",
    ".group-popover",
  );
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
      entityIds: this.config.cameras.map((camera) => camera.entity_id),
      highlightMode: "both",
      takeoverMode: this.config.alert_detection_takeover,
      startTakeoverEnabled: this.config.start_alert_takeover_on,
      onTakeover: (entityId) => this.navigation?.openCamera(entityId, true),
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
    const previous = changed.get("config") as CameraPreviewConfig | undefined;
    const settings = this.config.preview_page;
    if (changed.has("config") && previous?.preview_page !== settings)
      this._startSnapshotTimer();
    this._groups.configure(
      settings.camera_groups?.length === 0 ? undefined : this.api,
      this.config.cameras.map(({ entity_id }) => entity_id),
      settings.camera_groups,
    );
    if (!this._groups.groups.length) this._groupMenuOpen = false;
    getMediaSessionManager().setCameraRetentionPreference(
      this,
      this.config.cameras.map((camera) => camera.entity_id),
      this.config.mobile_data_saving ? "reduced_bandwidth" : "automatic",
    );
  }

  protected render() {
    const hidden = document.visibilityState !== "visible";
    const columns = this._grid.columns;
    const { toggle, maxColumns } = this._grid.profile;
    const {
      preview_page: settings,
      preview_camera_rounded_corners: roundedCorners,
      preview_camera_shadows: shadows,
    } = this.config;
    const cameras = this._groups.filter(this.config.cameras);
    const groups = this._groups.groups;
    const selected = this._groups.selected;
    const allCameras = this.localize("camera_groups.all");
    const groupLabel = (group: CameraGroup) =>
      cameraGroupLabel(
        group,
        groups,
        this.localize("camera_groups.custom_source", { app: APP_NAME }),
        this.localize("camera_groups.provider_source"),
      );
    return staticHtml`<section
      class="viewport"
      aria-label=${this.localize("preview.title")}
    >
      <header class="toolbar">
        <div class="toolbar-leading">
        ${
          groups.length
            ? html`
                <ha-button
                  with-caret
                  appearance="accent"
                  variant="brand"
                  size="s"
                  class="group-trigger"
                  aria-haspopup="dialog"
                  aria-expanded=${String(this._groupMenuOpen)}
                  aria-controls="preview-group-picker"
                  ${ref((trigger) => {
                    if (trigger instanceof HTMLElement)
                      void syncHomeAssistantButtonPopup(trigger);
                  })}
                  @click=${() => {
                    this._groupMenuOpen = !this._groupMenuOpen;
                    if (this._groupMenuOpen) void this._groups.refresh();
                  }}
                >
                  ${selected ? groupLabel(selected) : allCameras}
                </ha-button>
              `
            : html`<h2>${this.localize("preview.title")}</h2>`
        }
        ${
          this.navigation?.openSummary && cameras.length
            ? html`<ha-button
                appearance="accent"
                variant="brand"
                size="s"
                @click=${() => this.navigation?.openSummary?.(cameras.map(({ entity_id }) => entity_id))}
                >${this.localize("summary.title")}</ha-button
              >`
            : nothing
        }
        </div>
        ${staticHtml`<${takeoverTag} .cameraSelection=${this.selection} .targetModuleId=${this.placeableId} .localize=${this.localize}></${takeoverTag}>`}
        ${
          toggle
            ? html`
                <button
                  class="wzc-toolbar-icon-button"
                  type="button"
                  aria-label=${this.localize(columns > 1 ? "preview.list" : "preview.grid")}
                  title=${this.localize(columns > 1 ? "preview.list" : "preview.grid")}
                  aria-pressed=${String(columns > 1)}
                  @click=${() => {
                    this._grid.setColumns(columns > 1 ? 1 : 2);
                  }}
                >
                  ${renderIcon(columns > 1 ? "viewList" : "viewGrid")}
                </button>
              `
            : html`
                <button
                  class="wzc-toolbar-icon-button"
                  type="button"
                  aria-label=${this.localize("preview.fewer_columns")}
                  title=${this.localize("preview.fewer_columns")}
                  ?disabled=${columns <= 1}
                  @click=${() => {
                    this._grid.setColumns(columns - 1);
                  }}
                >
                  ${renderIcon("viewGridMinus")}
                </button>
                <button
                  class="wzc-toolbar-icon-button"
                  type="button"
                  aria-label=${this.localize("preview.more_columns")}
                  title=${this.localize("preview.more_columns")}
                  ?disabled=${columns >= maxColumns}
                  @click=${() => {
                    this._grid.setColumns(columns + 1);
                  }}
                >
                  ${renderIcon("viewGridPlus")}
                </button>
              `
        }
      </header>
      <div
        style=${styleMap({ "--wzc-preview-columns": String(columns) })}
        class=${`tiles${columns > 1 ? " grid" : ""}${roundedCorners ? "" : " square"}${shadows ? "" : " no-shadows"}`}
        @${previewSelectionEvent}=${this._selectCamera}
      >
        ${repeat(
          cameras,
          (camera) => camera.entity_id,
          (camera) => {
            const label = this._label(camera);
            const classification = this._activity.classifications.get(
              camera.entity_id,
            );
            const live =
              settings.live === "always" ||
              this._activity.hasActivity(
                camera.entity_id,
                settings.live === "both" ? undefined : settings.live,
              );
            const highlight =
              classification &&
              activityClassificationModeIncludes(
                this.config.alert_detection_highlight,
                classification,
              )
                ? classification
                : undefined;
            return staticHtml`<${tileTag} data-entity-id=${camera.entity_id} .api=${this.api} .hass=${this.hass} .camera=${camera} .label=${label} .live=${live} .visible=${!hidden && this._visible.has(camera.entity_id)} .showMeta=${settings.show_meta} .classification=${highlight} .refreshRevision=${this._refreshRevision} .localize=${this.localize} .horizontalLights=${this.horizontalLights}></${tileTag}>`;
          },
        )}
        ${cameras.length === 0 ? html`<div class="empty">${this.localize("preview.empty")}</div>` : nothing}
      </div>
      ${
        this._groupMenuOpen
          ? staticHtml`
        <div id="preview-group-picker" class="popover group-popover" popover="auto" role="dialog" aria-label=${this.localize("camera_groups.select")} @toggle=${(
          event: Event,
        ) => {
          if ((event as ToggleEvent).newState === "closed")
            this._groupMenuOpen = false;
        }}>
          <${segmentedTag} class="group-options" mode="radio" .label=${this.localize("camera_groups.select")} .value=${this._groups.selectedId} .options=${[
            { value: "", label: allCameras },
            ...groups.map((group) => ({
              value: group.id,
              label: groupLabel(group),
            })),
          ]} @${groupSelectionEvent}=${(
            event: CustomEvent<SegmentedControlValueDetail>,
          ) => {
            this._groups.select(event.detail.value);
            this._groupMenuOpen = false;
            this.renderRoot
              .querySelector<HTMLElement>(".group-trigger")
              ?.focus();
          }}></${segmentedTag}>
        </div>
      `
          : nothing
      }
      <${toastTag} .notices=${this._toasts.notices}></${toastTag}>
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
        items: navigationSelectionItems(
          navigationPresentations(
            this.config.cameras.map((camera) => ({
              entityId: camera.entity_id,
              label: this._label(camera),
            })),
            cameraPresentationItems(this.config.cameras).flatMap((item) =>
              item.cameras.length === 2
                ? [
                    {
                      id: item.id,
                      label: item.label || this._label(item.cameras[0]),
                      layout: item.layout!,
                      mainEntityId: item.cameras[0].entity_id,
                      secondaryEntityId: item.cameras[1].entity_id,
                    },
                  ]
                : [],
            ),
          ),
          (entityId) => this._activity.classifications.get(entityId),
        ),
        takeoverAvailable: this.config.alert_detection_takeover !== "off",
        takeoverEnabled: this._activity.takeoverEnabled,
      },
      (entityId) => this.navigation?.openCamera(entityId, true),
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

  private _label(camera: CameraConfig): string {
    return cameraLabel(this.hass, camera.entity_id, camera.title);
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
      }, this.config.preview_page.snapshot_interval * 1000);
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
