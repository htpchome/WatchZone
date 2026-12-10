import {
  html,
  nothing,
  type ReactiveController,
  type ReactiveControllerHost,
  type TemplateResult,
} from "lit";
import { repeat } from "lit/directives/repeat.js";
import english from "../locales/en.json";

import {
  ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
  CAMERA_MODULE_TYPE,
  CAMERA_PREVIEW_MODULE_TYPE,
} from "../core/constants";
import { StageLiveActivityRegistry } from "./live-activity-context";
import type { StageNavigationContext } from "./stage-navigation-context";
import { CameraSessionContext } from "./camera-session-context";
import { CameraSelectionContext } from "./camera-selection-context";
import type { ActivityFilterContext } from "./activity/activity-filter-context";
import type { AuxiliaryPresentationContext } from "./auxiliary-presentation-context";
import type { ExportFilterContext } from "./export-filter-context";
import type { MediaDateContext } from "./media-date-context";
import { ModuleStackNavigationContext } from "./module-stack-navigation-context";
import type {
  HomeAssistant,
  HomeAssistantApi,
  HomeAssistantEntity,
} from "../core/home-assistant";
import {
  stageNodes,
  stackNavigationId,
  validateStageCatalog,
  validateStageFlow,
  type StageCatalog,
  type StageComponentNode,
  type StageContainerNode,
  type StageFlow,
  type StageLayoutProfile,
  type StageModuleNode,
  type StagePlacement,
  type StageSlotName,
  type StageStackNode,
  type StageVariantName,
} from "./layout";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import type {
  PlaceableDefinition,
  PlaceableContextKey,
  PlaceableContextBindings,
  PlaceablePreparation,
  PlaceableRuntimeContext,
  PlaceableLoaderRegistration,
} from "./placeable";

import {
  componentLoader,
  moduleLoader,
  type PlaceableLoader,
} from "./placeable-loader";

type PlaceableNode = StageModuleNode | StageComponentNode;

interface PlaceableRecord {
  config?: unknown;
  definition?: PlaceableDefinition<unknown>;
  element?: HTMLElement;
  entityRefs: ReadonlyMap<string, HomeAssistantEntity | undefined>;
  generation: number;
  node: PlaceableNode;
  scopeId: string;
  placeholder?: PlaceableLoaderRegistration["placeholder"];
  preparation?: PlaceablePreparation;
  status: "error" | "idle" | "loading" | "ready";
  visible: boolean;
}

/** Owns validated stage rendering, lazy placeable loading, and local failures. */
export class LayoutRuntime implements ReactiveController {
  private _activityFilter?: ActivityFilterContext;
  private _auxiliaryPresentation?: AuxiliaryPresentationContext;
  private _connected = false;
  private readonly _liveActivity: StageLiveActivityRegistry;
  private readonly _cameraSelection = new CameraSelectionContext();
  private readonly _cameraSession = new CameraSessionContext();
  private _exportFilter?: ExportFilterContext;
  private _mediaDate?: MediaDateContext;
  private _tabbedStacks = new Set<string>();
  private readonly _dateOwners = new Map<string, object>();
  private readonly _moduleStackNavigation = new ModuleStackNavigationContext(
    (stackId, moduleId) => this._showStackModule(stackId, moduleId),
  );
  private _context: Omit<PlaceableRuntimeContext<never>, "placeableId"> = {};
  private readonly _activeStageIds: Partial<Record<StageVariantName, string>> =
    {};
  private _catalog?: StageCatalog;
  private _designError?: string;
  private _flow?: StageFlow;
  private _flowName: StageVariantName = "default";
  private _layoutProfile?: StageLayoutProfile;
  private _stageNavigation: StageNavigationContext = {
    previewAvailable: false,
    previewActive: false,
    openPreview: () => this._openPreview(),
    openCamera: (entityId) => this._openCamera(entityId),
  };
  private readonly _records = new Map<string, PlaceableRecord>();
  private readonly _activeStackModules = new Map<string, string>();
  private _variantName: StageVariantName = "default";

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _moduleLoader: PlaceableLoader = moduleLoader,
    private readonly _componentLoader: PlaceableLoader = componentLoader,
    private readonly _showError?: (message: string, key: string) => void,
  ) {
    this._liveActivity = new StageLiveActivityRegistry(_host, {
      openCamera: (entityId) => this._openCamera(entityId, true),
      openPreview: () => this._openPreview(false),
    });
    _host.addController(this);
  }

  public hostConnected(): void {
    this._connected = true;
    for (const record of this._records.values()) {
      if (record.visible && record.status !== "ready" && !record.definition)
        this._load(record);
      else if (record.status === "ready") this._updateRecord(record, true);
    }
  }

  public hostDisconnected(): void {
    this._connected = false;
    queueMicrotask(() => {
      if (!this._connected) this._retainDateOwners(new Set());
    });
    for (const record of this._records.values())
      this._releasePreparation(record);
  }

  public hostUpdated(): void {
    this._mountSlottedComponents();
    for (const record of this._records.values()) {
      if (record.element?.isConnected) this._releasePreparation(record);
    }
  }

  public setLayoutProfile(profile: StageLayoutProfile): void {
    const firstMeasurement = !this._layoutProfile;
    const variantChanged = profile.variantName !== this._variantName;
    const presentationChanged =
      profile.presentation !== this._layoutProfile?.presentation;
    this._layoutProfile = profile;
    if (!firstMeasurement && !variantChanged && !presentationChanged) return;
    this._variantName = profile.variantName;
    if (firstMeasurement || variantChanged) this._syncActiveVariant();
    else {
      for (const record of this._records.values()) {
        if (record.status === "ready") this._updateRecord(record, true);
      }
      this._host.requestUpdate();
    }
  }

  public setFlowProfile(profile: StageVariantName): void {
    if (profile === this._flowName) return;
    this._flowName = profile;
    this._syncActiveVariant();
  }

  public setStageSet(designs: readonly unknown[], flow: unknown): void {
    try {
      const catalog = validateStageCatalog(designs);
      const validatedFlow = validateStageFlow(flow, catalog);
      this._catalog = catalog;
      this._flow = validatedFlow;
      this._liveActivity.retain(
        new Set(
          [...catalog.values()].flatMap((design) =>
            Object.values(design.variants).flatMap((variant) =>
              stageNodes(variant?.root.children ?? [])
                .filter((node) => node.kind === "module")
                .filter((node) => node.moduleType === CAMERA_MODULE_TYPE)
                .map((node) => node.id),
            ),
          ),
        ),
      );
      this._designError = undefined;
      if (this._layoutProfile)
        this._variantName = this._layoutProfile.variantName;
      for (const name of ["default", "phone"] as const) {
        const current = this._activeStageIds[name];
        if (!current || !validatedFlow[name].includes(current)) {
          this._activeStageIds[name] = validatedFlow[name][0];
        }
      }
      this._syncActiveVariant();
    } catch (error) {
      this._catalog = undefined;
      this._flow = undefined;
      this._liveActivity.retain(new Set());
      this._designError = messageFrom(
        error,
        this._localize("layout.unable_to_load"),
      );
      this._showError?.(
        this._localize("layout.unable_to_load"),
        "layout-stage",
      );
      this._retainDateOwners(new Set());
      this._removeMissingRecords(new Set());
      this._host.requestUpdate();
    }
  }

  /** Release every placeable while the application shell is intentionally inert. */
  public clearStageSet(): void {
    this._catalog = undefined;
    this._flow = undefined;
    this._liveActivity.retain(new Set());
    this._designError = undefined;
    this._retainDateOwners(new Set());
    this._removeMissingRecords(new Set());
    this._host.requestUpdate();
  }

  /** Selects a stage already present in the active physical-client flow. */
  public showStage(stageId: string): boolean {
    const flow = this._flow?.[this._flowName];
    if (!flow?.includes(stageId)) return false;
    if (this._activeStageIds[this._flowName] === stageId) return true;
    this._activeStageIds[this._flowName] = stageId;
    this._syncActiveVariant();
    return true;
  }

  public setRuntime(
    hass: HomeAssistant | undefined,
    api: HomeAssistantApi | undefined,
    localize?: LocalizeFunction,
    preview = false,
  ): void {
    const transportChanged = this._context.api?.identity !== api?.identity;
    const localeChanged = this._context.localize !== localize;
    const previewChanged = this._context.preview !== preview;
    this._context = {
      api,
      hass,
      localize,
      preview,
    };
    for (const record of this._records.values()) {
      if (record.status === "ready") {
        this._updateRecord(
          record,
          transportChanged || localeChanged || previewChanged,
        );
      }
    }
  }

  public render() {
    if (this._designError) {
      return nothing;
    }
    if (!this._layoutProfile) return nothing;
    const variant = this._activeVariant();
    if (!variant || variant.root.children.length === 0) {
      return html`<div class="layout-empty">
        ${this._localize("layout.no_modules")}
      </div>`;
    }
    const rows = gridRows(variant.root);
    return html`<div
      class="stage-grid"
      data-layout-node=${variant.root.id}
      data-stage-design=${this._activeStageId() ?? nothing}
      data-stage-presentation=${this._layoutProfile.presentation}
      data-stage-variant=${this._variantName}
      style=${`--wzc-stage-grid-columns:${variant.root.columns};--wzc-stage-grid-rows:${rows}`}
    >
      ${repeat(
        variant.root.children,
        ({ node }) => node.id,
        (placement) => this._renderPlacement(placement, variant.root.rows),
      )}
    </div>`;
  }

  private _activeVariant() {
    if (!this._layoutProfile) return undefined;
    return this._activeDesign()?.variants[this._variantName];
  }

  private _activeDesign() {
    const id = this._activeStageId();
    return id ? this._catalog?.get(id) : undefined;
  }

  private _activeStageId(): string | undefined {
    return this._activeStageIds[this._flowName];
  }

  private _syncActiveVariant(): void {
    const preview = this._findPage(CAMERA_PREVIEW_MODULE_TYPE);
    this._stageNavigation = {
      previewAvailable: !!preview,
      previewActive: preview?.stageId === this._activeStageId(),
      openPreview: () => this._openPreview(),
      openCamera: (entityId) => this._openCamera(entityId),
    };
    const variant = this._activeVariant();
    if (!variant) {
      this._moduleStackNavigation.retain(new Set());
      this._retainDateOwners(new Set());
      this._removeMissingRecords(new Set());
      this._host.requestUpdate();
      return;
    }
    this._tabbedStacks = new Set(
      stageNodes(variant.root.children)
        .filter(
          (node) =>
            node.kind === "stack" &&
            node.presentation === "tabs" &&
            node.children.length > 1,
        )
        .map((node) => node.id),
    );
    const nodes = collectPlaceables(
      variant.root.children,
      this._activeStackModules,
    );
    this._retainDateOwners(
      new Set(
        nodes.filter(({ visible }) => visible).map(({ scopeId }) => scopeId),
      ),
    );
    this._publishModuleStacks(variant.root.children);
    this._removeMissingRecords(new Set(nodes.map(({ node }) => node.id)));
    for (const { node, visible, scopeId } of nodes)
      this._syncNode(node, visible, scopeId);
    this._host.requestUpdate();
  }

  private _findPage(moduleType: string) {
    for (const stageId of this._flow?.[this._flowName] ?? []) {
      const design = this._catalog?.get(stageId);
      const variant =
        design?.variants[this._variantName] ??
        design?.variants.default ??
        design?.variants.phone;
      const module = stageNodes(variant?.root.children ?? [])
        .filter((node) => node.kind === "module")
        .find((node) => node.moduleType === moduleType);
      if (module) return { stageId, module };
    }
    return undefined;
  }

  private _openPreview(manual = true): boolean {
    if (manual) {
      const camera = this._findPage(CAMERA_MODULE_TYPE);
      if (camera) this._liveActivity.channel(camera.module.id).userNavigated();
    }
    const page = this._findPage(CAMERA_PREVIEW_MODULE_TYPE);
    return !!page && this.showStage(page.stageId);
  }

  private _openCamera(entityId: string, takeover = false): boolean {
    const page = this._findPage(CAMERA_MODULE_TYPE);
    const cameras = (
      page?.module.config as
        { cameras?: readonly { entityId: string }[] } | undefined
    )?.cameras;
    if (
      !page ||
      !Array.isArray(cameras) ||
      !cameras.some((camera) => camera?.entityId === entityId)
    )
      return false;
    if (!takeover)
      this._liveActivity.channel(page.module.id).userNavigated(entityId);
    this._cameraSelection.requestPhysical(page.module.id, entityId, takeover);
    return this.showStage(page.stageId);
  }

  private _renderPlacement(
    placement: StagePlacement,
    rowSizing: StageContainerNode["rows"],
  ): TemplateResult | typeof nothing {
    const { column, columnSpan, row, rowSpan } = placement.grid;
    const placementStyle = `grid-column:${column}/span ${columnSpan};grid-row:${row}/span ${rowSpan}`;
    if (placement.node.kind === "container") {
      return this._renderContainer(placement.node, placementStyle);
    }
    if (placement.node.kind === "stack") {
      return this._renderStack(placement.node, placementStyle);
    }
    return this._renderRecord(
      placement.node,
      rowSizing
        .slice(row - 1, row - 1 + rowSpan)
        .every((size) => size === "fraction")
        ? "stage-placement stage-flex-module"
        : "stage-placement",
      placementStyle,
    );
  }

  private _renderContainer(
    node: StageContainerNode,
    placementStyle: string,
  ): TemplateResult {
    const rows = gridRows(node);
    return html`<div
      class="stage-placement stage-container"
      data-layout-node=${node.id}
      style=${`${placementStyle};--wzc-stage-container-columns:${node.columns};--wzc-stage-container-rows:${rows}`}
    >
      ${repeat(
        node.children,
        ({ node: child }) => child.id,
        (child) => this._renderPlacement(child, node.rows),
      )}
    </div>`;
  }

  private _renderStack(
    node: StageStackNode,
    placementStyle = "",
  ): TemplateResult {
    const activeId =
      this._activeStackModules.get(node.id) ?? node.children[0]?.id;
    const active = node.children.find(({ id }) => id === activeId);
    return html`<div
      class=${`stage-placement stage-stack${node.presentation === "tabs" && node.children.length > 1 ? " stage-stack-with-tabs" : ""}${
        this._auxiliaryPresentation?.anyOpen ? " auxiliary-covered" : ""
      }`}
      data-layout-node=${node.id}
      aria-hidden=${this._auxiliaryPresentation?.anyOpen ? "true" : nothing}
      ?inert=${this._auxiliaryPresentation?.anyOpen}
      style=${placementStyle}
    >
      ${node.presentation === "tabs" && node.children.length > 1 ? this._renderRecord(stackNavigationNode(node), "stage-stack-navigation") : nothing}
      <div class="stage-stack-content">
        ${active ? (active.kind === "stack" ? this._renderStack(active) : this._renderRecord(active, "stage-stack-module")) : nothing}
      </div>
    </div>`;
  }

  private _showStackModule(stackId: string, moduleId: string): void {
    const node = stageNodes(this._activeVariant()?.root.children ?? []).find(
      (node) => node.kind === "stack" && node.id === stackId,
    );
    if (!node || node.kind !== "stack") return;
    if (!node.children.some(({ id }) => id === moduleId)) return;
    if (this._activeStackModules.get(node.id) === moduleId) {
      this._auxiliaryPresentation?.closeAll();
      return;
    }
    this._activeStackModules.set(node.id, moduleId);
    this._syncActiveVariant();
    this._auxiliaryPresentation?.closeAll();
  }

  private _publishActiveModuleStacks(): void {
    const variant = this._activeVariant();
    if (!variant) return;
    this._publishModuleStacks(variant.root.children);
    this._host.requestUpdate();
  }

  private _publishModuleStacks(placements: readonly StagePlacement[]): void {
    const stackIds = new Set<string>();
    for (const node of stageNodes(placements).filter(
      (node) => node.kind === "stack",
    )) {
      stackIds.add(node.id);
      const activeId =
        this._activeStackModules.get(node.id) ?? node.children[0]?.id;
      this._moduleStackNavigation.publish(node.id, {
        accessoriesDisabled: this._auxiliaryPresentation?.anyOpen,
        labelKey:
          node.navigation?.labelKey &&
          Object.hasOwn(english, node.navigation.labelKey)
            ? (node.navigation.labelKey as Parameters<LocalizeFunction>[0])
            : undefined,
        activeId,
        items: node.children.map((child) => {
          const leaf = this._selectedLeaf(child);
          const registration = this._moduleLoader.getRegistration(
            leaf.moduleType,
          );
          const navigation =
            child.kind === "stack"
              ? child.navigation
              : registration?.navigation;
          const accessories = registration?.stackAccessories?.(leaf.config);
          return {
            accessories:
              child.kind === "stack" && accessories
                ? { ...accessories, dayNavigation: false }
                : accessories,
            config: leaf.config,
            icon: navigation?.icon,
            id: child.id,
            labelKey:
              navigation?.labelKey &&
              Object.hasOwn(english, navigation.labelKey)
                ? (navigation.labelKey as Parameters<LocalizeFunction>[0])
                : undefined,
          };
        }),
      });
    }
    this._moduleStackNavigation.retain(stackIds);
  }

  private _selectedLeaf(
    node: StageModuleNode | StageStackNode,
  ): StageModuleNode {
    if (node.kind === "module") return node;
    const active = this._activeStackModules.get(node.id);
    return this._selectedLeaf(
      node.children.find((child) => child.id === active) ?? node.children[0]!,
    );
  }

  private _renderRecord(
    node: PlaceableNode,
    extraClass = "",
    style?: string,
  ): TemplateResult | typeof nothing {
    const record = this._records.get(node.id);
    if (!record) return nothing;
    const classes = [
      node.kind === "module" ? "module-slot" : "component-node",
      extraClass,
      `placeable-${record.status}`,
      record.placeholder ? `placeholder-${record.placeholder}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    return html`<div
      class=${classes}
      data-layout-node=${node.id}
      data-module-type=${node.kind === "module" ? node.moduleType : nothing}
      data-component-type=${
        node.kind === "component" ? node.componentType : nothing
      }
      data-control-region=${
        node.kind === "component" ? (node.controlRegion ?? nothing) : nothing
      }
      data-overlay-region=${
        node.kind === "component" ? (node.overlayRegion ?? nothing) : nothing
      }
      style=${style ?? nothing}
    >
      ${
        record.status === "ready"
          ? record.element
          : record.status === "loading"
            ? this._renderPlaceholder(record)
            : nothing
      }
    </div>`;
  }

  private _mountSlottedComponents(): void {
    const variant = this._activeVariant();
    if (!variant) return;
    for (const module of stageNodes(variant.root.children).filter(
      (node) => node.kind === "module",
    )) {
      const moduleRecord = this._records.get(module.id);
      const host = moduleRecord?.element;
      if (!host || !moduleRecord.visible) continue;
      let insertionPoint = host.firstChild;
      for (const [slotName, components] of Object.entries(
        module.slots ?? {},
      ) as Array<[StageSlotName, readonly StageComponentNode[]]>) {
        for (const [slotIndex, component] of (components ?? []).entries()) {
          const record = this._records.get(component.id);
          const element = record?.element;
          if (!element || !record?.visible || record.status !== "ready")
            continue;
          element.slot = nativeSlotName(slotName, component);
          element.classList.add("component-node", "placeable-ready");
          element.dataset.layoutNode = component.id;
          element.dataset.componentType = component.componentType;
          element.dataset.slotIndex = String(slotIndex);
          if (component.controlRegion) {
            element.dataset.controlRegion = component.controlRegion;
          } else delete element.dataset.controlRegion;
          if (component.overlayRegion) {
            element.dataset.overlayRegion = component.overlayRegion;
          } else delete element.dataset.overlayRegion;
          if (element !== insertionPoint) {
            host.insertBefore(element, insertionPoint);
          }
          insertionPoint = element.nextSibling;
        }
      }
    }
  }

  private _retainDateOwners(scopeIds: ReadonlySet<string>): void {
    for (const [id, owner] of this._dateOwners) {
      if (scopeIds.has(id)) continue;
      this._mediaDate?.releaseTemporary(owner);
      this._dateOwners.delete(id);
    }
  }

  private _dateOwner(scopeId: string): object {
    let owner = this._dateOwners.get(scopeId);
    if (!owner) {
      owner = {};
      this._dateOwners.set(scopeId, owner);
    }
    return owner;
  }

  private _syncNode(
    node: PlaceableNode,
    visible: boolean,
    scopeId: string,
  ): void {
    const existing = this._records.get(node.id);
    if (existing && placeableType(existing.node) === placeableType(node)) {
      existing.node = node;
      existing.scopeId = scopeId;
      if (existing.visible && !visible) {
        this._mediaDate?.releaseTemporary(existing.element);
        this._releasePreparation(existing);
      }
      const becameVisible = visible && !existing.visible;
      existing.visible = visible;
      if (existing.definition && existing.element) {
        try {
          existing.config = existing.definition.validateConfig(node.config);
          existing.status = "ready";
          this._updateRecord(existing, true);
        } catch {
          this._showError?.(
            this._localize("layout.invalid_module"),
            `layout-placeable-${node.id}`,
          );
          existing.status = "error";
        }
      } else if (visible && (existing.status === "error" || becameVisible)) {
        this._load(existing, true);
      }
      return;
    }
    if (existing) this._removeRecord(existing);
    const loader = this._loaderFor(node);
    const registration = loader.getRegistration(placeableType(node));
    const record: PlaceableRecord = {
      entityRefs: new Map(),
      generation: 0,
      node,
      scopeId,
      placeholder: registration?.placeholder,
      status: visible ? "loading" : "idle",
      visible,
    };
    this._records.set(node.id, record);
    if (this._connected && visible) this._load(record);
  }

  private _renderPlaceholder(record: PlaceableRecord): TemplateResult {
    const config =
      typeof record.node.config === "object" && record.node.config !== null
        ? (record.node.config as Record<string, unknown>)
        : {};
    const status = html`<span class="visually-hidden">
      ${this._localize("layout.preparing_module")}
    </span>`;
    if (
      record.placeholder === "activity" ||
      record.placeholder === "review-activity"
    ) {
      return html`<div
        class=${[
          "module-placeholder",
          "activity-skeleton",
          record.placeholder === "review-activity" &&
          this._layoutProfile?.presentation !== "wide-short"
            ? "review-skeleton"
            : "",
          config.shadows === false ? "no-shadows" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        role="status"
      >
        ${status}
        <span class="activity-skeleton-heading" aria-hidden="true"></span>
        ${Array.from(
          { length: 5 },
          () => html`<span class="activity-skeleton-row"></span>`,
        )}
      </div>`;
    }
    if (record.placeholder === "camera-navigation") {
      return html`<div
        class=${[
          "module-placeholder",
          "camera-navigation-skeleton",
          config.roundedCorners === false ? "square" : "rounded",
          config.shadows === false ? "no-shadows" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        role="status"
      >
        ${status}
        ${Array.from(
          { length: 4 },
          () => html`<span class="camera-navigation-skeleton-item"></span>`,
        )}
      </div>`;
    }
    if (record.placeholder === "control") {
      return html`<span class="control-placeholder" role="status">
        ${status}
      </span>`;
    }
    return html`<div class="module-placeholder" role="status">
      ${this._localize("layout.preparing_module")}
    </div>`;
  }

  private _load(record: PlaceableRecord, retry = false): void {
    record.status = "loading";
    const generation = ++record.generation;
    const loader = this._loaderFor(record.node);
    const request = retry
      ? loader.retry(placeableType(record.node))
      : loader.load(placeableType(record.node));
    void request
      .then(async (definition) => {
        if (!this._isCurrent(record, generation)) return;
        const config = definition.validateConfig(record.node.config);
        record.definition = definition;
        record.config = config;
        await Promise.all([
          definition.contextKeys?.includes("mediaDate") && !this._mediaDate
            ? import("./media-date-context").then(({ MediaDateContext }) => {
                this._mediaDate ??= new MediaDateContext();
              })
            : undefined,
          definition.contextKeys?.includes("activityFilter") &&
          !this._activityFilter
            ? import("./activity/activity-filter-context").then(
                ({ ActivityFilterContext }) => {
                  this._activityFilter ??= new ActivityFilterContext();
                },
              )
            : undefined,
          definition.contextKeys?.includes("exportFilter") &&
          !this._exportFilter
            ? import("./export-filter-context").then(
                ({ ExportFilterContext }) => {
                  this._exportFilter ??= new ExportFilterContext();
                },
              )
            : undefined,
          definition.contextKeys?.includes("auxiliaryPresentation") &&
          !this._auxiliaryPresentation
            ? import("./auxiliary-presentation-context").then(
                ({ AuxiliaryPresentationContext }) => {
                  this._auxiliaryPresentation ??=
                    new AuxiliaryPresentationContext(() =>
                      this._publishActiveModuleStacks(),
                    );
                },
              )
            : undefined,
        ]);
        if (!this._isCurrent(record, generation)) return;
        if (this._connected && record.visible && definition.prepare) {
          void definition
            .prepare(config, this._runtimeContext(record))
            .then((preparation) => {
              if (
                !this._isCurrent(record, generation) ||
                !this._connected ||
                !record.visible ||
                record.status === "error" ||
                record.element?.isConnected
              ) {
                preparation?.release();
              } else record.preparation = preparation;
            })
            .catch(() => undefined);
        }
        await definition.define();
        if (!this._isCurrent(record, generation)) return;
        record.element = definition.createElement();
        record.status = "ready";
        this._updateRecord(record, true);
        this._host.requestUpdate();
      })
      .catch(() => {
        if (!this._isCurrent(record, generation)) return;
        this._releasePreparation(record);
        this._showError?.(
          this._localize("layout.unable_to_load_module"),
          `layout-placeable-${record.node.id}`,
        );
        record.status = "error";
        this._host.requestUpdate();
      });
  }

  private _loaderFor(node: PlaceableNode): PlaceableLoader {
    return node.kind === "module" ? this._moduleLoader : this._componentLoader;
  }

  private _updateRecord(record: PlaceableRecord, force: boolean): void {
    const { definition, element, config } = record;
    if (!definition || !element || config === undefined) return;
    const ids = definition.getEntityIds(config);
    const nextRefs = new Map(
      ids.map((id) => [id, this._context.hass?.states[id]] as const),
    );
    if (!force && sameEntityRefs(record.entityRefs, nextRefs)) return;
    record.entityRefs = nextRefs;
    definition.updateElement(element, config, this._runtimeContext(record));
  }

  private _runtimeContext(record: PlaceableRecord): PlaceableRuntimeContext {
    const activity = this._liveActivity;
    const activityOwnerId =
      record.node.kind === "module" &&
      record.node.moduleType === CAMERA_PREVIEW_MODULE_TYPE
        ? (this._findPage(CAMERA_MODULE_TYPE)?.module.id ?? record.node.id)
        : record.node.id;
    const bindings: PlaceableContextBindings = {
      activityFilter: this._activityFilter!,
      auxiliaryPresentation: this._auxiliaryPresentation!,
      cameraSelection: this._cameraSelection,
      cameraSession: this._cameraSession,
      stageNavigation: this._stageNavigation,
      get liveActivity() {
        return activity.channel(activityOwnerId);
      },
      exportFilter: this._exportFilter!,
      mediaDate: this._mediaDate!,
      moduleStackNavigation: this._moduleStackNavigation,
    };
    const selected: Partial<
      Record<PlaceableContextKey, PlaceableContextBindings[PlaceableContextKey]>
    > = {};
    for (const key of record.definition?.contextKeys ?? [])
      selected[key] = bindings[key];
    return {
      ...this._context,
      ...selected,
      card: this._host as ReactiveControllerHost & HTMLElement,
      mobileStage: this._flowName === "phone",
      placeableId: record.node.id,
      mediaDateOwner: record.visible
        ? this._dateOwner(record.scopeId)
        : this._dateOwners.get(record.scopeId),
      stackNavigationId: this._tabbedStacks.has(record.scopeId)
        ? record.scopeId
        : undefined,
      stagePresentation: this._layoutProfile?.presentation,
    } as PlaceableRuntimeContext;
  }

  private _removeMissingRecords(ids: ReadonlySet<string>): void {
    for (const [id, record] of this._records) {
      if (ids.has(id)) continue;
      this._removeRecord(record);
      this._records.delete(id);
    }
  }

  private _removeRecord(record: PlaceableRecord): void {
    record.generation += 1;
    this._mediaDate?.releaseTemporary(record.element);
    this._releasePreparation(record);
    record.element?.remove();
  }

  private _releasePreparation(record: PlaceableRecord): void {
    record.preparation?.release();
    record.preparation = undefined;
  }

  private _isCurrent(record: PlaceableRecord, generation: number): boolean {
    return (
      record.generation === generation &&
      this._records.get(record.node.id) === record
    );
  }

  private _localize(...parameters: Parameters<LocalizeFunction>): string {
    return (this._context.localize ?? englishLocalize)(...parameters);
  }
}

function collectPlaceables(
  placements: readonly StagePlacement[],
  activeStackModules: Map<string, string>,
): Array<{
  readonly node: PlaceableNode;
  readonly visible: boolean;
  readonly scopeId: string;
}> {
  const collect = (
    node: StageContainerNode | StageModuleNode | StageStackNode,
    visible: boolean,
    scopeId?: string,
  ): Array<{
    readonly node: PlaceableNode;
    readonly visible: boolean;
    readonly scopeId: string;
  }> => {
    if (node.kind === "container")
      return node.children.flatMap(({ node: child }) =>
        collect(child, visible, scopeId),
      );
    if (node.kind === "module")
      return modulePlaceables(node, visible).map((item) => ({
        ...item,
        scopeId: scopeId ?? node.id,
      }));
    const current = activeStackModules.get(node.id);
    const active = node.children.some(({ id }) => id === current)
      ? current
      : node.children[0]?.id;
    if (active) activeStackModules.set(node.id, active);
    return [
      ...(node.presentation === "tabs" && node.children.length > 1
        ? [{ node: stackNavigationNode(node), visible, scopeId: node.id }]
        : []),
      ...node.children.flatMap((child) =>
        collect(child, visible && child.id === active, node.id),
      ),
    ];
  };
  return placements.flatMap(({ node }) => collect(node, true));
}

function stackNavigationNode(node: StageStackNode): StageComponentNode {
  return {
    componentType: ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
    config: { targetStackId: node.id, presentation: "tabs" },
    id: stackNavigationId(node.id),
    kind: "component",
  };
}

/** Stack sizing cannot impose an activity minimum on independent modules. */
function gridRows(node: StageContainerNode): string {
  const minimum = stageNodes(node.children).some(
    (child) => child.kind === "stack",
  )
    ? "var(--wzc-stage-flex-track-min,0px)"
    : "0px";
  return node.rows
    .map((size) =>
      size === "content" ? "max-content" : `minmax(${minimum},1fr)`,
    )
    .join(" ");
}

function nativeSlotName(
  slot: StageSlotName,
  component: StageComponentNode,
): string {
  if (slot === "controls") {
    return `controls-${component.controlRegion ?? "center"}`;
  }
  if (slot === "overlay") {
    return `overlay-${component.overlayRegion ?? "media"}`;
  }
  return slot;
}

function modulePlaceables(
  node: StageModuleNode,
  visible: boolean,
): Array<{ readonly node: PlaceableNode; readonly visible: boolean }> {
  return [
    { node, visible },
    ...Object.values(node.slots ?? {}).flatMap((components) =>
      (components ?? []).map((component) => ({
        node: component,
        visible,
      })),
    ),
  ];
}

function placeableType(node: PlaceableNode): string {
  return node.kind === "module" ? node.moduleType : node.componentType;
}

function sameEntityRefs(
  current: ReadonlyMap<string, HomeAssistantEntity | undefined>,
  next: ReadonlyMap<string, HomeAssistantEntity | undefined>,
): boolean {
  if (current.size !== next.size) return false;
  for (const [id, entity] of next) {
    if (current.get(id) !== entity) return false;
  }
  return true;
}

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
