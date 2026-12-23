import { activityClassificationModeIncludes } from "../../activity/classification";
import {
  cameraLabel,
  navigationSelectionItems,
} from "../../../core/camera-navigation";
import { cameraPresentationItems } from "../../../core/camera-groups";
import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { repeat } from "lit/directives/repeat.js";
import { renderIcon } from "../../../ui/icons";
import { syncHomeAssistantButtonPopup } from "../../../ui/controls/ha-button-popup";
import {
  CAMERA_PREVIEW_TAG,
  APP_NAME,
  PREVIEW_TILE_TAG,
  PREVIEW_CAMERA_SELECT_EVENT,
  ACTIVITY_TAKEOVER_TOGGLE_TAG,
  TOAST_REGION_TAG,
  STAGE_PREFERRED_BLOCK_SIZE_EVENT,
} from "../../../core/constants";
import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  type CameraConfig,
} from "../../../core/config";
import { CLIENT_PROFILE } from "../../../core/client-profile";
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
import type { PreviewTile } from "./preview-tile";
import "./preview-tile";
import { cameraPreviewStyles } from "./preview.styles";
import { cameraGroupLabel } from "../../../ui/camera-group-label";
import type { CameraGroup } from "../../../api/camera-groups";
import { PreviewGroupsController } from "./preview-groups.controller";
import { AnchoredPopoverController } from "../../../ui/popover/anchored-popover.controller";
import { ToastManager } from "../../../ui/toast/manager";
import { PopoverInteractionController } from "../../../ui/popover/interaction.controller";
import type { CameraPreviewConfig } from "./index";

const tileTag = unsafeStatic(PREVIEW_TILE_TAG);
const takeoverTag = unsafeStatic(ACTIVITY_TAKEOVER_TOGGLE_TAG);
const previewSelectionEvent = unsafeStatic(PREVIEW_CAMERA_SELECT_EVENT);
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
    snapshotOnly: { attribute: false },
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
  public snapshotOnly = false;
  private readonly _grid = new PreviewGridController(this);
  private _groupMenuOpen = false;
  private readonly _toasts = new ToastManager(this);
  private readonly _groups = new PreviewGroupsController(this, () => {
    this._toasts.error(this.localize("camera_groups.load_failed"), {
      key: "groups-load",
    });
  });
  private _refreshRevision = 0;
  private _observer?: IntersectionObserver;
  private _sizeObserver?: ResizeObserver;
  private _sizeFrame?: number;
  private _sizingElements?: readonly [HTMLElement, HTMLElement, HTMLElement?];
  private _preferredBlockSize?: number;
  private readonly _observed = new Map<PreviewTile, boolean>();
  private _snapshotTimer?: ReturnType<typeof setInterval>;
  private _publishedSelection?: CameraSelectionContext;
  private _publishedId = "";
  private _unsubscribeFocus?: () => void;
  private _focusedEntityIds?: readonly string[];
  private readonly _activity = new PageLiveActivityController(
    this,
    () => ({
      api: this.api,
      entityIds: this.config.cameras.map((camera) => camera.entity_id),
      sensorsByEntity: new Map(
        this.config.cameras.flatMap(({ entity_id, activity_sensors }) =>
          activity_sensors ? [[entity_id, activity_sensors] as const] : [],
        ),
      ),
      highlightMode: "both",
      takeoverMode: this.config.alert_detection_takeover,
      startTakeoverEnabled: this.config.start_alert_takeover_on,
      onTakeover: (entityId) => this.navigation?.openCamera(entityId, true),
      onTakeoverEnd: () => true,
    }),
    () => this.liveActivity,
    "preview",
    () => !!this.config.targetModuleId,
  );

  public constructor() {
    super();
    const isGroupMenuOpen = () => this._groupMenuOpen;
    new PopoverInteractionController(
      this,
      isGroupMenuOpen,
      (open) => {
        this._groupMenuOpen = open;
      },
      ".group-trigger",
    );
    new AnchoredPopoverController(
      this,
      isGroupMenuOpen,
      ".group-trigger",
      ".popover",
      undefined,
      { alignment: "start" },
    );
  }

  public connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("visibilitychange", this._visibilityChanged);
    this._startSnapshotTimer();
    this.requestUpdate();
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    const previous = changed.get("config") as CameraPreviewConfig | undefined;
    const {
      targetModuleId: target,
      preview_page: settings,
      cameras,
    } = this.config;
    const entityIds = cameras.map(({ entity_id }) => entity_id);
    this._grid.configureDefault(
      this.config.defaultColumns ??
        (CLIENT_PROFILE.isPhone
          ? settings.grid_columns_phone
          : settings.grid_columns),
    );
    if (
      changed.has("config") &&
      previous?.preview_page.snapshot_interval !== settings.snapshot_interval
    )
      this._startSnapshotTimer();
    if (
      !this._unsubscribeFocus ||
      changed.has("selection") ||
      (previous && previous.targetModuleId !== target)
    ) {
      this._unsubscribeFocus?.();
      this._focusedEntityIds = undefined;
      this._unsubscribeFocus = target
        ? this.selection?.subscribe(target, ({ activeEntityIds }) => {
            if (this._focusedEntityIds === activeEntityIds) return;
            this._focusedEntityIds = activeEntityIds;
            this.requestUpdate();
          })
        : undefined;
    }
    this._groups.configure(this.api, entityIds, settings.camera_groups);
    if (!this._groups.groups.length) this._groupMenuOpen = false;
    getMediaSessionManager().setCameraRetentionPreference(
      this,
      entityIds,
      this.config.mobile_data_saving ? "reduced_bandwidth" : "automatic",
    );
  }

  protected render() {
    const { toggle } = this._grid.profile;
    const {
      targetModuleId: embedded,
      preview_page: settings,
      preview_camera_rounded_corners: roundedCorners,
      preview_camera_shadows: shadows,
    } = this.config;
    const columns = this._grid.columns;
    const cameras = this._groups.filter(this.config.cameras);
    const groups = this._groups.groups;
    const selected = this._groups.selected;
    const title = this.localize("preview.title");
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
      aria-label=${title}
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
                            aria-expanded=${this._groupMenuOpen}
                            aria-controls="preview-group-picker"
                            @click=${(event: MouseEvent) => {
                              this._groupMenuOpen = !this._groupMenuOpen;
                              if (!this._groupMenuOpen) return;
                              void this._groups.refresh();
                              if (event.detail === 0)
                                void this.updateComplete.then(() => {
                                  this.renderRoot
                                    .querySelector<HTMLElement>(
                                      '.option[aria-pressed="true"]',
                                    )
                                    ?.focus();
                                });
                            }}
                          >
                            ${selected ? groupLabel(selected) : allCameras}
                          </ha-button>
                        `
                      : html`<h2>${title}</h2>`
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
        ${embedded ? nothing : staticHtml`<${takeoverTag} .cameraSelection=${this.selection} .targetModuleId=${this.placeableId} .localize=${this.localize}></${takeoverTag}>`}
                ${
                  toggle
                    ? this._columnButton(
                        this.localize(
                          columns > 1 ? "preview.list" : "preview.grid",
                        ),
                        columns > 1 ? "viewList" : "viewGrid",
                        columns > 1 ? 1 : 2,
                        columns > 1,
                      )
                    : [
                        this._columnButton(
                          this.localize("preview.fewer_columns"),
                          "viewGridMinus",
                          columns - 1,
                        ),
                        this._columnButton(
                          this.localize("preview.more_columns"),
                          "viewGridPlus",
                          columns + 1,
                        ),
                      ]
                }
              </header>
      <div
        style=${`--wzc-preview-columns:${columns}`}
        class=${`tiles${roundedCorners ? "" : " square"}${shadows ? "" : " no-shadows"}`}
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
            // A retained video element can only be attached to one surface.
            const live =
              !this.snapshotOnly &&
              (!embedded ||
                (!!this._focusedEntityIds?.length &&
                  !this._focusedEntityIds.includes(camera.entity_id))) &&
              (settings.live === "always" ||
                this._activity.hasActivity(
                  camera.entity_id,
                  settings.live === "both" ? undefined : settings.live,
                ));
            const highlight =
              classification &&
              activityClassificationModeIncludes(
                this.config.alert_detection_highlight,
                classification,
              )
                ? classification
                : undefined;
            return staticHtml`<${tileTag} data-entity-id=${camera.entity_id} .api=${this.api} .hass=${this.hass} .camera=${camera} .label=${label} .live=${live} .showMeta=${settings.show_meta} .classification=${highlight} .refreshRevision=${this._refreshRevision} .localize=${this.localize} .horizontalLights=${this.horizontalLights}></${tileTag}>`;
          },
        )}
        ${cameras.length === 0 ? html`<div class="empty">${this.localize("preview.empty")}</div>` : nothing}
      </div>
      ${
        this._groupMenuOpen
          ? html`
              <div
                id="preview-group-picker"
                class="popover"
                popover
                role="dialog"
                aria-label=${this.localize("camera_groups.select")}
                @keydown=${this._moveGroupFocus}
                @toggle=${(event: Event) => {
                  if ((event as ToggleEvent).newState === "closed")
                    this._groupMenuOpen = false;
                }}
              >
                ${[
                  { value: "", label: allCameras },
                  ...groups.map((group) => ({
                    value: group.id,
                    label: groupLabel(group),
                  })),
                ].map(
                  ({ value, label }) => html`
                    <button
                      class="option"
                      type="button"
                      aria-pressed=${value === this._groups.selectedId}
                      @click=${() => {
                        this._groups.select(value);
                        this._groupMenuOpen = false;
                        this.renderRoot
                          .querySelector<HTMLElement>(".group-trigger")
                          ?.focus();
                      }}
                    >
                      ${label}
                    </button>
                  `,
                )}
              </div>
            `
          : nothing
      }
      <${toastTag} .notices=${this._toasts.notices}></${toastTag}>
    </section>`;
  }

  private readonly _moveGroupFocus = (event: KeyboardEvent): void => {
    const { key } = event;
    if (
      key !== "ArrowDown" &&
      key !== "ArrowUp" &&
      key !== "Home" &&
      key !== "End"
    )
      return;
    const options = Array.from(
      (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(
        ".option",
      ),
    );
    const current = options.findIndex((option) => option === event.target);
    const step = key === "ArrowDown" ? 1 : -1;
    const index =
      key === "Home"
        ? 0
        : key === "End"
          ? options.length - 1
          : (current + step + options.length) % options.length;
    event.preventDefault();
    options[index]?.focus();
  };

  private _columnButton(
    label: string,
    icon: Parameters<typeof renderIcon>[0],
    columns: number,
    pressed?: boolean,
  ) {
    return html`<button
      class="wzc-toolbar-icon-button"
      type="button"
      aria-label=${label}
      title=${label}
      aria-pressed=${pressed ?? nothing}
      ?disabled=${columns < 1 || columns > this._grid.profile.maxColumns}
      @click=${() => this._grid.setColumns(columns)}
    >
      ${renderIcon(icon)}
    </button>`;
  }

  protected updated(): void {
    if (!this.isConnected) return;
    const trigger =
      this.renderRoot.querySelector<HTMLElement>(".group-trigger");
    if (trigger) void syncHomeAssistantButtonPopup(trigger);
    if (this.config.targetModuleId) {
      this.dataset.previewColumns = String(this._grid.columns);
      this.toggleAttribute(
        "data-preview-meta",
        this.config.preview_page.show_meta,
      );
    }
    const selection = this.config.targetModuleId ? undefined : this.selection;
    if (
      this._publishedSelection !== selection ||
      this._publishedId !== this.placeableId
    ) {
      this._publishedSelection?.clear(this._publishedId, this);
      this._publishedSelection = selection;
      this._publishedId = this.placeableId;
    }
    selection?.publish(
      this.placeableId,
      this,
      {
        items: navigationSelectionItems(
          cameraPresentationItems(this.config.cameras).map(
            ({ id, label, cameras }) => ({
              id,
              label: label || this._label(cameras[0]),
              cameras: cameras.map((camera) => ({
                entityId: camera.entity_id,
                label: this._label(camera),
              })),
            }),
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
    const toolbar = this.renderRoot.querySelector<HTMLElement>(".toolbar");
    if (this.config.targetModuleId && root && toolbar)
      this._observePreferredSize(toolbar, root);
    if (!root) return;
    // The default viewport root also clips through the collection and card's
    // ancestors, so offscreen collections release their snapshot and live work.
    this._observer ??= new IntersectionObserver((entries) => {
      const foreground = document.visibilityState === "visible";
      for (const entry of entries) {
        const tile = entry.target as PreviewTile;
        if (!this._observed.has(tile)) continue;
        const visible =
          entry.isIntersecting &&
          entry.intersectionRect.width > 0 &&
          entry.intersectionRect.height > 0;
        this._observed.set(tile, visible);
        tile.visible = foreground && visible;
      }
    });
    for (const tile of this._observed.keys()) {
      if (tile.parentElement === root) continue;
      this._observer.unobserve(tile);
      this._observed.delete(tile);
    }
    for (const tile of root.querySelectorAll(PREVIEW_TILE_TAG)) {
      if (!this._observed.has(tile)) {
        tile.visible = false;
        this._observer.observe(tile);
        this._observed.set(tile, false);
      }
    }
  }

  private _observePreferredSize(
    toolbar: HTMLElement,
    tiles: HTMLElement,
  ): void {
    const tile = tiles.firstElementChild as HTMLElement | null;
    const previous = this._sizingElements;
    if (
      previous?.[0] === toolbar &&
      previous[1] === tiles &&
      previous[2] === (tile ?? undefined)
    )
      return;
    this._sizingElements = [toolbar, tiles, tile ?? undefined];
    this._measurePreferredSize();
    if (typeof ResizeObserver === "undefined") return;
    this._sizeObserver ??= new ResizeObserver(() => {
      if (this._sizeFrame !== undefined) return;
      this._sizeFrame = requestAnimationFrame(() => {
        this._sizeFrame = undefined;
        this._measurePreferredSize();
      });
    });
    this._sizeObserver.disconnect();
    this._sizeObserver.observe(toolbar);
    if (tile) this._sizeObserver.observe(tile);
  }

  private readonly _measurePreferredSize = (): void => {
    if (!this._sizingElements) return;
    const [toolbar, tiles, tile] = this._sizingElements;
    const padding = getComputedStyle(tiles);
    const blockSize =
      toolbar.offsetHeight +
      (tile?.offsetHeight ?? 0) +
      (Number.parseFloat(padding.paddingBlockStart) || 0) +
      (Number.parseFloat(padding.paddingBlockEnd) || 0);
    if (this._preferredBlockSize === blockSize) return;
    this._preferredBlockSize = blockSize;
    this.dispatchEvent(
      new CustomEvent(STAGE_PREFERRED_BLOCK_SIZE_EVENT, {
        detail: blockSize,
        bubbles: true,
        composed: true,
      }),
    );
  };

  public disconnectedCallback(): void {
    this._sizeObserver?.disconnect();
    if (this._sizeFrame !== undefined) cancelAnimationFrame(this._sizeFrame);
    this._sizeFrame = undefined;
    this._sizingElements = undefined;
    this._preferredBlockSize = undefined;
    document.removeEventListener("visibilitychange", this._visibilityChanged);
    this._observer?.disconnect();
    this._observer = undefined;
    for (const tile of this._observed.keys()) tile.visible = false;
    this._observed.clear();
    clearInterval(this._snapshotTimer);
    this._snapshotTimer = undefined;
    this._publishedSelection?.clear(this._publishedId, this);
    this._publishedSelection = undefined;
    this._unsubscribeFocus?.();
    this._unsubscribeFocus = undefined;
    this._focusedEntityIds = undefined;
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
    const foreground = document.visibilityState === "visible";
    for (const [tile, visible] of this._observed)
      tile.visible = foreground && visible;
    this._refreshRevision++;
  };
  private _startSnapshotTimer(): void {
    clearInterval(this._snapshotTimer);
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
