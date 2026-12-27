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
  TOOLBAR_MODULE_TYPE,
} from "../core/constants";
import { StageLiveActivityRegistry } from "./live-activity-context";
import type { LiveOverlayButtonsPosition } from "../core/config";
import type { StageNavigationContext } from "./stage-navigation-context";
import { CameraSessionContext } from "./camera-session-context";
import { CameraSelectionContext } from "./camera-selection-context";
import type { OptionalStageContexts } from "./optional-contexts";
import type { CarouselStackController } from "./carousel-stack.controller";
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
  type StageDesignDocument,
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

export interface StageNavigationSnapshot {
  readonly stageId?: string;
  readonly stackSelections: ReadonlyMap<string, string>;
}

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
  #connected = false;
  readonly #optionalContexts: OptionalStageContexts = {};
  readonly #liveActivity: StageLiveActivityRegistry;
  readonly #cameraSelection = new CameraSelectionContext();
  readonly #cameraSession = new CameraSessionContext();
  #tabbedStacks = new Set<string>();
  #carousel?: CarouselStackController;
  #carouselLoading?: Promise<void>;
  #overlayButtonsPosition: LiveOverlayButtonsPosition = "right";
  readonly #dateOwners = new Map<string, object>();
  readonly #moduleStackNavigation = new ModuleStackNavigationContext(
    (stackId, moduleId) => this.#showStackModule(stackId, moduleId),
  );
  #context: Omit<PlaceableRuntimeContext<never>, "placeableId"> = {};
  readonly #activeStageIds: Partial<Record<StageVariantName, string>> = {};
  #catalog?: StageCatalog;
  #designError?: string;
  #flow?: StageFlow;
  #flowName: StageVariantName = "default";
  #layoutProfile?: StageLayoutProfile;
  #summaryNavigation?: () => Pick<
    StageNavigationContext,
    | "openSummary"
    | "returnFromSummary"
    | "summaryCameraIds"
    | "summaryBackLabel"
  >;
  #stageNavigation!: StageNavigationContext;
  readonly #records = new Map<string, PlaceableRecord>();
  readonly #activeStackModules = new Map<string, string>();
  #variantName: StageVariantName = "default";

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _moduleLoader: PlaceableLoader = moduleLoader,
    private readonly _componentLoader: PlaceableLoader = componentLoader,
    private readonly _showError?: (message: string, key: string) => void,
  ) {
    this.#liveActivity = new StageLiveActivityRegistry(_host, {
      openCamera: (entityId) => this.#openCamera(entityId, true),
      openPreview: () => this.#openPreview(false),
    });
    _host.addController(this);
  }

  public hostConnected(): void {
    this.#connected = true;
    this.#syncCarouselOverlay();
    for (const record of this.#records.values()) {
      if (record.visible && record.status !== "ready" && !record.definition)
        this.#load(record);
      else if (record.status === "ready") this.#updateRecord(record, true);
    }
  }

  public hostDisconnected(): void {
    this.#connected = false;
    this.#carousel?.disconnect();
    queueMicrotask(() => {
      if (!this.#connected) {
        this.#retainDateOwners(new Set());
        this.#carousel?.openStacks.clear();
      }
    });
    for (const record of this.#records.values())
      this.#releasePreparation(record);
  }

  public hostUpdated(): void {
    this.#mountSlottedComponents();
    for (const record of this.#records.values()) {
      if (record.element?.isConnected) this.#releasePreparation(record);
    }
  }

  public setLayoutProfile(profile: StageLayoutProfile): void {
    const firstMeasurement = !this.#layoutProfile;
    const variantChanged = profile.variantName !== this.#variantName;
    const presentationChanged =
      profile.presentation !== this.#layoutProfile?.presentation;
    this.#layoutProfile = profile;
    if (!firstMeasurement && !variantChanged && !presentationChanged) return;
    this.#variantName = profile.variantName;
    if (firstMeasurement || variantChanged) this.#syncActiveVariant();
    else {
      for (const record of this.#records.values()) {
        if (record.status === "ready") this.#updateRecord(record, true);
      }
      this._host.requestUpdate();
    }
  }

  public setFlowProfile(profile: StageVariantName): void {
    if (profile === this.#flowName) return;
    this.#flowName = profile;
    this.#syncActiveVariant();
  }

  public setStageSet(
    designs: readonly unknown[],
    flow: unknown,
    overlayButtonsPosition: LiveOverlayButtonsPosition = "right",
    summaryNavigation?: () => Pick<
      StageNavigationContext,
      | "openSummary"
      | "returnFromSummary"
      | "summaryCameraIds"
      | "summaryBackLabel"
    >,
  ): void {
    try {
      const catalog = validateStageCatalog(designs);
      const validatedFlow = validateStageFlow(flow, catalog);
      this.#catalog = catalog;
      this.#flow = validatedFlow;
      this.#summaryNavigation = summaryNavigation;
      this.#overlayButtonsPosition = overlayButtonsPosition;
      this.#liveActivity.retain(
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
      this.#designError = undefined;
      if (this.#layoutProfile)
        this.#variantName = this.#layoutProfile.variantName;
      for (const name of ["default", "phone"] as const) {
        const current = this.#activeStageIds[name];
        if (!current || !validatedFlow[name].includes(current)) {
          this.#activeStageIds[name] = validatedFlow[name][0];
        }
      }
      this.#syncActiveVariant();
    } catch (error) {
      this.#catalog = undefined;
      this.#flow = undefined;
      this.#liveActivity.retain(new Set());
      this.#designError = messageFrom(
        error,
        this.#localize("layout.unable_to_load"),
      );
      this._showError?.(
        this.#localize("layout.unable_to_load"),
        "layout-stage",
      );
      this.#retainDateOwners(new Set());
      this.#removeMissingRecords(new Set());
      this._host.requestUpdate();
    }
  }

  /** Release every placeable while the application shell is intentionally inert. */
  public clearStageSet(): void {
    this.#catalog = undefined;
    this.#flow = undefined;
    this.#liveActivity.retain(new Set());
    this.#designError = undefined;
    this.#retainDateOwners(new Set());
    this.#removeMissingRecords(new Set());
    this._host.requestUpdate();
  }

  /** Selects a stage already present in the active physical-client flow. */
  public showStage(stageId: string): boolean {
    const flow = this.#flow?.[this.#flowName];
    if (!flow?.includes(stageId)) return false;
    if (this.#activeStageIds[this.#flowName] === stageId) return true;
    this.#activeStageIds[this.#flowName] = stageId;
    this.#syncActiveVariant();
    return true;
  }

  public navigationSnapshot(): StageNavigationSnapshot {
    return {
      stageId: this.activeStageId,
      stackSelections: new Map(this.#activeStackModules),
    };
  }

  public restoreNavigation(snapshot: StageNavigationSnapshot): void {
    for (const [stackId, childId] of snapshot.stackSelections)
      this.#activeStackModules.set(stackId, childId);
    const { stageId } = snapshot;
    if (stageId && this.#flow?.[this.#flowName]?.includes(stageId))
      this.#activeStageIds[this.#flowName] = stageId;
    this.#syncActiveVariant();
  }

  public setRuntime(
    hass: HomeAssistant | undefined,
    api: HomeAssistantApi | undefined,
    localize?: LocalizeFunction,
    preview = false,
    cameraPositioningPreview = false,
  ): void {
    const transportChanged = this.#context.api?.identity !== api?.identity;
    const localeChanged = this.#context.localize !== localize;
    const previewChanged =
      this.#context.preview !== preview ||
      this.#context.cameraPositioningPreview !== cameraPositioningPreview;
    this.#context = {
      api,
      hass,
      localize,
      preview,
      cameraPositioningPreview,
    };
    for (const record of this.#records.values()) {
      if (record.status === "ready") {
        this.#updateRecord(
          record,
          transportChanged || localeChanged || previewChanged,
        );
      }
    }
  }

  public render() {
    if (this.#designError) {
      return nothing;
    }
    if (!this.#layoutProfile) return nothing;
    const root = this.activeRoot;
    if (!root?.children.length) {
      return html`<div class="layout-empty">
        ${this.#localize("layout.no_modules")}
      </div>`;
    }
    return this.#renderContainer(root);
  }

  public get defaultRoot(): StageContainerNode | undefined {
    return this.#activeDesign()?.variants.default?.root;
  }

  public get activeRoot(): StageContainerNode | undefined {
    return this.#activeVariant()?.root;
  }

  public get stageNavigation(): StageNavigationContext | undefined {
    return this.#flow && this.#stageNavigation;
  }

  public get activeStageId(): string | undefined {
    return this.#activeStageIds[this.#flowName];
  }

  #activeVariant() {
    if (!this.#layoutProfile) return undefined;
    const design = this.#activeDesign();
    return design?.variants[this.#resolveVariantName(design)];
  }

  #resolveVariantName(design?: StageDesignDocument): StageVariantName {
    if (design?.variants[this.#variantName]) return this.#variantName;
    return design?.variants.default ? "default" : "phone";
  }

  #activeDesign() {
    const id = this.activeStageId;
    return id ? this.#catalog?.get(id) : undefined;
  }

  #syncActiveVariant(): void {
    const preview = this.#findPage(CAMERA_PREVIEW_MODULE_TYPE);
    this.#stageNavigation = {
      previewAvailable: !!preview,
      previewActive: preview?.stageId === this.activeStageId,
      openPreview: () => this.#openPreview(),
      returnFromSummary: () => this.#openPreview(),
      ...this.#summaryNavigation?.(),
      openCamera: (entityId, presentation) =>
        this.#openCamera(entityId, false, presentation),
    };
    const variant = this.#activeVariant();
    if (!variant) {
      this.#syncCarouselOverlay();
      this.#moduleStackNavigation.retain(new Set());
      this.#retainDateOwners(new Set());
      this.#removeMissingRecords(new Set());
      this._host.requestUpdate();
      return;
    }
    this.#tabbedStacks = new Set(
      stageNodes(variant.root.children)
        .filter(
          (node) =>
            node.kind === "stack" &&
            node.presentation === "tabs" &&
            node.children.length > 1,
        )
        .map((node) => node.id),
    );
    this.#syncCarouselOverlay();
    const nodes = collectPlaceables(
      variant.root.children,
      this.#activeStackModules,
      this.#carousel,
    );
    this.#retainDateOwners(
      new Set(
        nodes.filter(({ visible }) => visible).map(({ scopeId }) => scopeId),
      ),
    );
    this.#publishModuleStacks(variant.root.children);
    this.#removeMissingRecords(new Set(nodes.map(({ node }) => node.id)));
    for (const { node, visible, scopeId } of nodes)
      this.#syncNode(node, visible, scopeId);
    this._host.requestUpdate();
  }

  #syncCarouselOverlay(): void {
    const nodes = stageNodes(this.#activeVariant()?.root.children ?? []).filter(
      (node): node is StageStackNode =>
        node.kind === "stack" && node.presentation === "carousel",
    );
    if (this.#carousel) this.#carousel.configure(nodes, this.#connected);
    else if (nodes.length && this.#connected && !this.#carouselLoading)
      this.#carouselLoading = import("./carousel-stack.controller")
        .then(({ CarouselStackController }) => {
          this.#carousel = new CarouselStackController({
            host: this._host,
            cameraSession: this.#cameraSession,
            navigation: this.#moduleStackNavigation,
            overlayButtonsPosition: () => this.#overlayButtonsPosition,
            localize: (...parameters) => this.#localize(...parameters),
            changed: () => this.#syncActiveVariant(),
            renderRecord: (node, className) =>
              this.#renderRecord(node, className),
            renderStack: (node) => this.#renderStack(node),
          });
          this.#syncActiveVariant();
        })
        .catch(() => {
          this.#carouselLoading = undefined;
          this._showError?.(
            this.#localize("layout.unable_to_load_module"),
            "layout-carousel",
          );
        });
  }

  #findPage(moduleType: string) {
    const flow = this.#flow?.[this.#flowName] ?? [];
    for (const stageId of [this.activeStageId, ...flow]) {
      if (!stageId) continue;
      const design = this.#catalog?.get(stageId);
      const variant = design?.variants[this.#resolveVariantName(design)];
      const module = stageNodes(variant?.root.children ?? []).find(
        (node): node is StageModuleNode =>
          node.kind === "module" &&
          node.moduleType === moduleType &&
          (moduleType !== CAMERA_PREVIEW_MODULE_TYPE ||
            (node.config as { presentation?: string } | undefined)
              ?.presentation !== "embedded"),
      );
      if (module) return { stageId, module };
    }
    return undefined;
  }

  #openPreview(manual = true): boolean {
    if (manual) {
      const camera = this.#findPage(CAMERA_MODULE_TYPE);
      if (camera) this.#liveActivity.channel(camera.module.id).userNavigated();
    }
    const page = this.#findPage(CAMERA_PREVIEW_MODULE_TYPE);
    return !!page && this.showStage(page.stageId);
  }

  #openCamera(
    entityId: string | undefined,
    takeover = false,
    presentation = false,
  ): boolean {
    const page = this.#findPage(CAMERA_MODULE_TYPE);
    if (!entityId) return !!page && this.showStage(page.stageId);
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
      this.#liveActivity.channel(page.module.id).userNavigated(entityId);
    this.#cameraSelection.requestCamera(page.module.id, {
      entityId,
      takeover,
      kind: presentation ? "presentation" : "physical",
    });
    return this.showStage(page.stageId);
  }

  public renderPlacement(
    placement: StagePlacement,
    rowSizing: StageContainerNode["rows"],
  ): TemplateResult | typeof nothing {
    const { column, columnSpan, row, rowSpan } = placement.grid;
    const placementStyle = `grid-column:${column}/span ${columnSpan};grid-row:${row}/span ${rowSpan}`;
    if (placement.node.kind === "container") {
      return this.#renderContainer(placement.node, placementStyle);
    }
    if (placement.node.kind === "stack") {
      return this.#renderStack(placement.node, placementStyle);
    }
    return this.#renderRecord(
      placement.node,
      rowSizing
        .slice(row - 1, row - 1 + rowSpan)
        .every((size) => size === "fraction")
        ? "stage-placement stage-flex-module"
        : "stage-placement",
      placementStyle,
    );
  }

  #renderContainer(
    node: StageContainerNode,
    placementStyle = "",
  ): TemplateResult {
    const root = !placementStyle;
    const kind = root ? "grid" : "container";
    return html`<div
      class=${root ? "stage-grid" : "stage-placement stage-container"}
      data-layout-node=${node.id}
      ?data-stage-activity=${
        node.children.some(
          ({ node: child }) =>
            child.kind === "module" && child.moduleType === TOOLBAR_MODULE_TYPE,
        ) &&
        node.children.some(
          ({ node: child }) =>
            child.kind === "stack" && child.presentation !== "carousel",
        )
      }
      data-stage-design=${root ? this.activeStageId : nothing}
      data-stage-presentation=${root ? this.#layoutProfile?.presentation : nothing}
      data-stage-variant=${
        root ? this.#resolveVariantName(this.#activeDesign()) : nothing
      }
      style=${`${placementStyle};--wzc-stage-${kind}-columns:${node.columns};--wzc-stage-${kind}-rows:${gridRows(node)}`}
    >
      ${repeat(
        node.children.filter(({ surface }) => !surface),
        ({ node: child }) => child.id,
        (child) => this.renderPlacement(child, node.rows),
      )}
    </div>`;
  }

  #renderStack(node: StageStackNode, placementStyle = ""): TemplateResult {
    const activeId =
      this.#activeStackModules.get(node.id) ?? node.children[0]?.id;
    const active = node.children.find(({ id }) => id === activeId);
    if (node.presentation === "carousel")
      return (
        this.#carousel?.render(
          node,
          placementStyle,
          activeId,
          this.#records.get(node.targetModuleId ?? "")?.element,
        ) ?? html``
      );
    return html`<div
      class=${`stage-placement stage-stack${node.presentation === "tabs" && node.children.length > 1 ? " stage-stack-with-tabs" : ""}${
        this.#optionalContexts.auxiliaryPresentation?.anyOpen
          ? " auxiliary-covered"
          : ""
      }`}
      data-layout-node=${node.id}
      aria-hidden=${this.#optionalContexts.auxiliaryPresentation?.anyOpen ? "true" : nothing}
      ?inert=${this.#optionalContexts.auxiliaryPresentation?.anyOpen}
      style=${placementStyle}
    >
      ${node.presentation === "tabs" && node.children.length > 1 ? this.#renderRecord(stackNavigationNode(node), "stage-stack-navigation") : nothing}
      <div class="stage-stack-content">
        ${active ? (active.kind === "stack" ? this.#renderStack(active) : this.#renderRecord(active, "stage-stack-module")) : nothing}
      </div>
    </div>`;
  }

  #showStackModule(stackId: string, moduleId: string): void {
    const node = stageNodes(this.#activeVariant()?.root.children ?? []).find(
      (node) => node.kind === "stack" && node.id === stackId,
    );
    if (!node || node.kind !== "stack") return;
    if (!node.children.some(({ id }) => id === moduleId)) return;
    if (this.#activeStackModules.get(node.id) === moduleId) {
      this.#optionalContexts.auxiliaryPresentation?.closeAll();
      return;
    }
    this.#activeStackModules.set(node.id, moduleId);
    this.#syncActiveVariant();
    this.#optionalContexts.auxiliaryPresentation?.closeAll();
  }

  #publishActiveModuleStacks(): void {
    const variant = this.#activeVariant();
    if (!variant) return;
    this.#publishModuleStacks(variant.root.children);
    this._host.requestUpdate();
  }

  #publishModuleStacks(placements: readonly StagePlacement[]): void {
    const stackIds = new Set<string>();
    for (const node of stageNodes(placements).filter(
      (node) => node.kind === "stack",
    )) {
      stackIds.add(node.id);
      const activeId =
        this.#activeStackModules.get(node.id) ?? node.children[0]?.id;
      this.#moduleStackNavigation.publish(node.id, {
        accessoriesDisabled:
          this.#optionalContexts.auxiliaryPresentation?.anyOpen,
        labelKey:
          node.navigation?.labelKey &&
          Object.hasOwn(english, node.navigation.labelKey)
            ? (node.navigation.labelKey as Parameters<LocalizeFunction>[0])
            : undefined,
        activeId,
        items: node.children.map((child) => {
          const leaf = this.#selectedLeaf(child);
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
    this.#moduleStackNavigation.retain(stackIds);
  }

  #selectedLeaf(node: StageModuleNode | StageStackNode): StageModuleNode {
    if (node.kind === "module") return node;
    const active = this.#activeStackModules.get(node.id);
    return this.#selectedLeaf(
      node.children.find((child) => child.id === active) ?? node.children[0]!,
    );
  }

  #renderRecord(
    node: PlaceableNode,
    extraClass = "",
    style?: string,
  ): TemplateResult | typeof nothing {
    const record = this.#records.get(node.id);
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
            ? this.#renderPlaceholder(record)
            : nothing
      }
    </div>`;
  }

  #mountSlottedComponents(): void {
    const variant = this.#activeVariant();
    if (!variant) return;
    for (const module of stageNodes(variant.root.children).filter(
      (node) => node.kind === "module",
    )) {
      const moduleRecord = this.#records.get(module.id);
      const host = moduleRecord?.element;
      if (!host || !moduleRecord.visible) continue;
      let insertionPoint = host.firstChild;
      for (const [slotName, components] of Object.entries(
        module.slots ?? {},
      ) as Array<[StageSlotName, readonly StageComponentNode[]]>) {
        for (const [slotIndex, component] of (components ?? []).entries()) {
          const record = this.#records.get(component.id);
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

  #retainDateOwners(scopeIds: ReadonlySet<string>): void {
    for (const [id, owner] of this.#dateOwners) {
      if (scopeIds.has(id)) continue;
      this.#optionalContexts.mediaDate?.releaseTemporary(owner);
      this.#dateOwners.delete(id);
    }
  }

  #dateOwner(scopeId: string): object {
    let owner = this.#dateOwners.get(scopeId);
    if (!owner) {
      owner = {};
      this.#dateOwners.set(scopeId, owner);
    }
    return owner;
  }

  #syncNode(node: PlaceableNode, visible: boolean, scopeId: string): void {
    const existing = this.#records.get(node.id);
    if (existing && placeableType(existing.node) === placeableType(node)) {
      existing.node = node;
      existing.scopeId = scopeId;
      if (existing.visible && !visible) {
        this.#optionalContexts.mediaDate?.releaseTemporary(existing.element);
        this.#releasePreparation(existing);
      }
      const becameVisible = visible && !existing.visible;
      existing.visible = visible;
      if (existing.definition && existing.element) {
        try {
          existing.config = existing.definition.validateConfig(node.config);
          existing.status = "ready";
          this.#updateRecord(existing, true);
        } catch {
          this._showError?.(
            this.#localize("layout.invalid_module"),
            `layout-placeable-${node.id}`,
          );
          existing.status = "error";
        }
      } else if (visible && (existing.status === "error" || becameVisible)) {
        this.#load(existing, true);
      }
      return;
    }
    if (existing) this.#removeRecord(existing);
    const loader = this.#loaderFor(node);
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
    this.#records.set(node.id, record);
    if (this.#connected && visible) this.#load(record);
  }

  #renderPlaceholder(record: PlaceableRecord): TemplateResult {
    const config =
      typeof record.node.config === "object" && record.node.config !== null
        ? (record.node.config as Record<string, unknown>)
        : {};
    const status = html`<span class="visually-hidden">
      ${this.#localize("layout.preparing_module")}
    </span>`;
    const activity =
      record.placeholder === "activity" ||
      record.placeholder === "review-activity";
    const navigation = record.placeholder === "camera-navigation";
    if (activity || navigation) {
      return html`<div
        class=${[
          "module-placeholder",
          activity ? "activity-skeleton" : "camera-navigation-skeleton",
          record.placeholder === "review-activity" &&
          this.#layoutProfile?.presentation !== "wide-short"
            ? "review-skeleton"
            : "",
          navigation
            ? config.roundedCorners === false
              ? "square"
              : "rounded"
            : "",
          config.shadows === false ? "no-shadows" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        role="status"
      >
        ${status}
        ${activity ? html`<span class="activity-skeleton-heading" aria-hidden="true"></span>` : nothing}
        ${Array.from({ length: activity ? 5 : 4 }, () => html`<span class=${activity ? "activity-skeleton-row" : "camera-navigation-skeleton-item"}></span>`)}
      </div>`;
    }
    if (record.placeholder === "control") {
      return html`<span class="control-placeholder" role="status">
        ${status}
      </span>`;
    }
    return html`<div class="module-placeholder" role="status">
      ${this.#localize("layout.preparing_module")}
    </div>`;
  }

  #load(record: PlaceableRecord, retry = false): void {
    record.status = "loading";
    const generation = ++record.generation;
    const loader = this.#loaderFor(record.node);
    const request = retry
      ? loader.retry(placeableType(record.node))
      : loader.load(placeableType(record.node));
    void request
      .then(async (definition) => {
        if (!this.#isCurrent(record, generation)) return;
        const config = definition.validateConfig(record.node.config);
        record.definition = definition;
        record.config = config;
        const contextKeys = definition.contextKeys ?? [];
        if (
          contextKeys.some((key) =>
            [
              "mediaDate",
              "activityFilter",
              "exportFilter",
              "auxiliaryPresentation",
            ].includes(key),
          )
        ) {
          const { prepareStageContexts } = await import("./optional-contexts");
          await prepareStageContexts(contextKeys, this.#optionalContexts, () =>
            this.#publishActiveModuleStacks(),
          );
        }
        if (!this.#isCurrent(record, generation)) return;
        if (this.#connected && record.visible && definition.prepare) {
          void definition
            .prepare(config, this.#runtimeContext(record))
            .then((preparation) => {
              if (
                !this.#isCurrent(record, generation) ||
                !this.#connected ||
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
        if (!this.#isCurrent(record, generation)) return;
        record.element = definition.createElement();
        record.status = "ready";
        this.#updateRecord(record, true);
        this._host.requestUpdate();
      })
      .catch(() => {
        if (!this.#isCurrent(record, generation)) return;
        this.#releasePreparation(record);
        this._showError?.(
          this.#localize("layout.unable_to_load_module"),
          `layout-placeable-${record.node.id}`,
        );
        record.status = "error";
        this._host.requestUpdate();
      });
  }

  #loaderFor(node: PlaceableNode): PlaceableLoader {
    return node.kind === "module" ? this._moduleLoader : this._componentLoader;
  }

  #updateRecord(record: PlaceableRecord, force: boolean): void {
    const { definition, element, config } = record;
    if (!definition || !element || config === undefined) return;
    const ids = definition.getEntityIds(config);
    const nextRefs = new Map(
      ids.map((id) => [id, this.#context.hass?.states[id]] as const),
    );
    if (!force && sameEntityRefs(record.entityRefs, nextRefs)) return;
    record.entityRefs = nextRefs;
    definition.updateElement(element, config, this.#runtimeContext(record));
  }

  #runtimeContext(record: PlaceableRecord): PlaceableRuntimeContext {
    const activity = this.#liveActivity;
    const activityOwnerId =
      record.node.kind === "module" &&
      record.node.moduleType === CAMERA_PREVIEW_MODULE_TYPE
        ? (this.#findPage(CAMERA_MODULE_TYPE)?.module.id ?? record.node.id)
        : record.node.id;
    const bindings: PlaceableContextBindings = {
      ...(this.#optionalContexts as Required<OptionalStageContexts>),
      cameraSelection: this.#cameraSelection,
      cameraSession: this.#cameraSession,
      stageNavigation: this.#stageNavigation,
      get liveActivity() {
        return activity.channel(activityOwnerId);
      },
      moduleStackNavigation: this.#moduleStackNavigation,
    };
    const selected: Partial<
      Record<PlaceableContextKey, PlaceableContextBindings[PlaceableContextKey]>
    > = {};
    for (const key of record.definition?.contextKeys ?? [])
      selected[key] = bindings[key];
    return {
      ...this.#context,
      ...selected,
      card: this._host as ReactiveControllerHost & HTMLElement,
      mobileStage: this.#flowName === "phone",
      placeableId: record.node.id,
      mediaDateOwner: record.visible
        ? this.#dateOwner(record.scopeId)
        : this.#dateOwners.get(record.scopeId),
      stackNavigationId: this.#tabbedStacks.has(record.scopeId)
        ? record.scopeId
        : undefined,
      cameraCarousel: this.#carousel?.cameraOptions(
        record.node.id,
        record.element,
      ),
      stagePresentation: this.#layoutProfile?.presentation,
    } as PlaceableRuntimeContext;
  }

  #removeMissingRecords(ids: ReadonlySet<string>): void {
    for (const [id, record] of this.#records) {
      if (ids.has(id)) continue;
      this.#removeRecord(record);
      this.#records.delete(id);
    }
  }

  #removeRecord(record: PlaceableRecord): void {
    record.generation += 1;
    this.#optionalContexts.mediaDate?.releaseTemporary(record.element);
    this.#releasePreparation(record);
    record.element?.remove();
  }

  #releasePreparation(record: PlaceableRecord): void {
    record.preparation?.release();
    record.preparation = undefined;
  }

  #isCurrent(record: PlaceableRecord, generation: number): boolean {
    return (
      record.generation === generation &&
      this.#records.get(record.node.id) === record
    );
  }

  #localize(...parameters: Parameters<LocalizeFunction>): string {
    return (this.#context.localize ?? englishLocalize)(...parameters);
  }
}

function collectPlaceables(
  placements: readonly StagePlacement[],
  activeStackModules: Map<string, string>,
  carousel?: CarouselStackController,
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
      ...(node.presentation === "carousel"
        ? (carousel?.accessories(node) ?? []).map((accessory) => ({
            node: accessory,
            visible: visible && carousel?.openStacks.has(node.id) === true,
            scopeId: node.id,
          }))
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
  return node.rows
    .map((size, index) => {
      if (size === "content") return "max-content";
      const row = index + 1;
      const containsStack = node.children.some(
        (placement) =>
          !placement.surface &&
          row >= placement.grid.row &&
          row < placement.grid.row + placement.grid.rowSpan &&
          stageNodes([placement]).some(
            (child) =>
              child.kind === "stack" && child.presentation !== "carousel",
          ),
      );
      return containsStack
        ? "minmax(var(--wzc-stage-flex-track-min,0px),1fr)"
        : "minmax(0px,1fr)";
    })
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
