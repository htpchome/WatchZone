import type { StageType } from "../core/stage";
import type { CameraOnlyCarousel } from "../core/config";
import {
  CAMERA_MODULE_TYPE,
  ACTIVITY_CALENDAR_COMPONENT_TYPE,
  ACTIVITY_FILTER_COMPONENT_TYPE,
  RECORDING_TIMELINE_MODULE_TYPE,
} from "../core/constants";
import { RESPONSIVE_WIDTHS } from "../core/responsive-widths";

export const STAGE_SCHEMA_VERSION = 4;
export const PHONE_STAGE_MAX_INLINE_SIZE = 599;

export type StageVariantName = "default" | "phone";
export type StagePresentationClass = "compact" | "regular" | "wide-short";
export const STAGE_LAYOUT_CONTAINER = 0;
export const STAGE_LAYOUT_PHONE_BROWSER = 1;
export const STAGE_LAYOUT_COMPANION_MOBILE = 2;
export type StageLayoutClientMode =
  | typeof STAGE_LAYOUT_COMPANION_MOBILE
  | typeof STAGE_LAYOUT_CONTAINER
  | typeof STAGE_LAYOUT_PHONE_BROWSER;
export type StageProfile = "mobile" | "standard";
export type StageSlotName =
  | "center"
  | "content"
  | "controls"
  | "footer"
  | "leading"
  | "overlay"
  | "trailing";
export type StageControlRegion = "leading" | "center" | "trailing";
export type StageOverlayRegion =
  "top" | "left" | "media" | "right" | "lower" | "metadata";
export type StageGridRowSize = "content" | "fraction";

const STAGE_SLOT_NAMES = [
  "leading",
  "center",
  "trailing",
  "content",
  "controls",
  "footer",
  "overlay",
] as const satisfies readonly StageSlotName[];
const STAGE_OVERLAY_REGIONS = [
  "top",
  "left",
  "media",
  "right",
  "lower",
  "metadata",
] as const satisfies readonly StageOverlayRegion[];

export interface StageGridArea {
  readonly column: number;
  readonly columnSpan: number;
  readonly row: number;
  readonly rowSpan: number;
}

export interface StagePlacement {
  readonly grid: StageGridArea;
  readonly node: StageContainerNode | StageModuleNode | StageStackNode;
  readonly surface?: StageExteriorSurface;
}

export type StageExteriorSurface = "card-header" | "card-footer";

export interface StageContainerNode {
  readonly children: readonly StagePlacement[];
  readonly columns: number;
  readonly id: string;
  readonly kind: "container";
  readonly rows: readonly StageGridRowSize[];
}

export interface StageComponentNode {
  readonly componentType: string;
  readonly config: unknown;
  readonly controlRegion?: StageControlRegion;
  readonly id: string;
  readonly kind: "component";
  readonly overlayRegion?: StageOverlayRegion;
}

export interface StageModuleNode {
  readonly config: unknown;
  readonly id: string;
  readonly kind: "module";
  readonly moduleType: string;
  readonly slots?: Readonly<
    Partial<Record<StageSlotName, readonly StageComponentNode[]>>
  >;
}

export interface StageStackNode {
  readonly children: readonly (StageModuleNode | StageStackNode)[];
  readonly id: string;
  readonly kind: "stack";
  readonly navigation?: { readonly icon: string; readonly labelKey: string };
  readonly presentation?: "tabs" | "carousel";
  readonly carouselPlacement?: Exclude<CameraOnlyCarousel, "none">;
  readonly targetModuleId?: string;
}

export interface StageVariant {
  readonly root: StageContainerNode;
}

export interface StageLayoutProfile {
  readonly presentation: StagePresentationClass;
  readonly variantName: StageVariantName;
}

export function companionStageLayoutProfile(
  portrait: boolean,
): StageLayoutProfile {
  return portrait
    ? { presentation: "compact", variantName: "phone" }
    : { presentation: "wide-short", variantName: "default" };
}

export interface StageDesignDocument {
  readonly id: string;
  readonly name: string;
  readonly profiles: readonly StageProfile[];
  readonly revision: number;
  readonly schemaVersion: typeof STAGE_SCHEMA_VERSION;
  readonly stageType: StageType;
  readonly variants: Readonly<Partial<Record<StageVariantName, StageVariant>>>;
}

export interface StageFlow {
  readonly default: readonly string[];
  readonly phone: readonly string[];
}

export type StageCatalog = ReadonlyMap<string, StageDesignDocument>;

export function stageVariantNameForInlineSize(
  inlineSize: number,
): StageVariantName {
  return inlineSize <= PHONE_STAGE_MAX_INLINE_SIZE ? "phone" : "default";
}

export function stageLayoutProfile(
  inlineSize: number,
  availableBlockSize: number,
  clientMode: StageLayoutClientMode = STAGE_LAYOUT_CONTAINER,
): StageLayoutProfile {
  if (
    clientMode === STAGE_LAYOUT_PHONE_BROWSER ||
    (clientMode !== STAGE_LAYOUT_CONTAINER && inlineSize <= availableBlockSize)
  ) {
    return { presentation: "compact", variantName: "phone" };
  }
  if (clientMode !== STAGE_LAYOUT_CONTAINER) {
    return { presentation: "wide-short", variantName: "default" };
  }
  const variantName = stageVariantNameForInlineSize(inlineSize);
  return {
    presentation:
      variantName === "phone"
        ? "compact"
        : availableBlockSize < RESPONSIVE_WIDTHS.narrow
          ? "wide-short"
          : "regular",
    variantName,
  };
}

export function validateStageDesign(value: unknown): StageDesignDocument {
  const source = objectValue(value, "stage");
  if (source.schemaVersion !== STAGE_SCHEMA_VERSION) {
    fail("schema");
  }
  const variants = objectValue(source.variants, "stage.variants");
  const profiles = source.profiles;
  if (
    !Array.isArray(profiles) ||
    profiles.length === 0 ||
    profiles.some(
      (profile) => profile !== "standard" && profile !== "mobile",
    ) ||
    new Set(profiles).size !== profiles.length
  ) {
    fail("profiles");
  }
  const validatedVariants: Partial<Record<StageVariantName, StageVariant>> = {};
  for (const name of ["default", "phone"] as const) {
    if (variants[name] !== undefined) {
      validatedVariants[name] = validateVariant(variants[name], name);
    }
  }
  if (!validatedVariants.default && !validatedVariants.phone) {
    fail("variants.empty");
  }
  return {
    id: nonEmptyString(source.id, "stage.id"),
    name: nonEmptyString(source.name, "stage.name"),
    profiles: profiles as StageProfile[],
    revision: nonNegativeInteger(source.revision, "stage.revision"),
    schemaVersion: STAGE_SCHEMA_VERSION,
    stageType: validateStageType(source.stageType),
    variants: validatedVariants,
  };
}

function validateStageType(value: unknown): StageType {
  if (
    value !== "full" &&
    value !== "camera_only" &&
    value !== "minimal_camera_only"
  ) {
    fail("type");
  }
  return value;
}

export function validateStageCatalog(values: readonly unknown[]): StageCatalog {
  const catalog = new Map<string, StageDesignDocument>();
  for (const value of values) {
    const design = validateStageDesign(value);
    if (catalog.has(design.id)) {
      fail(`catalog.duplicate:${design.id}`);
    }
    catalog.set(design.id, design);
  }
  if (catalog.size === 0) {
    fail("catalog.empty");
  }
  return catalog;
}

export function validateStageFlow(
  value: unknown,
  catalog: StageCatalog,
): StageFlow {
  const source = objectValue(value, "flow");
  return {
    default: validateFlowEntries(source.default, "default", catalog),
    phone: validateFlowEntries(source.phone, "phone", catalog),
  };
}

function validateFlowEntries(
  value: unknown,
  variantName: StageVariantName,
  catalog: StageCatalog,
): readonly string[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail(`flow.${variantName}.empty`);
  }
  const ids = value.map((entry) => nonEmptyString(entry, "flow.id"));
  const uniqueIds = new Set(ids);
  if (uniqueIds.size !== ids.length) {
    fail(`flow.${variantName}.duplicate`);
  }
  for (const id of ids) {
    const design = catalog.get(id);
    if (!design) {
      fail(`flow.unknown:${id}`);
    }
    if (
      !design.profiles.includes(variantName === "phone" ? "mobile" : "standard")
    ) {
      fail(`flow.profile:${id}`);
    }
  }
  return ids;
}

function validateVariant(value: unknown, name: StageVariantName): StageVariant {
  const source = objectValue(value, `variant.${name}`);
  const ids = new Set<string>();
  const root = validateContainer(source.root, ids, true);
  const nodes = stageNodes(root.children);
  const cameras = new Set(
    nodes
      .filter(
        (node) =>
          node.kind === "module" && node.moduleType === CAMERA_MODULE_TYPE,
      )
      .map(({ id }) => id),
  );
  for (const node of nodes) {
    if (
      node.kind === "module" &&
      node.moduleType === RECORDING_TIMELINE_MODULE_TYPE
    ) {
      if (
        !cameras.has(
          objectValue(node.config, "timeline.config").targetModuleId as string,
        )
      )
        fail(`timeline.camera:${node.id}`);
    } else if (
      node.kind === "stack" &&
      node.presentation === "carousel" &&
      !cameras.has(node.targetModuleId!)
    ) {
      fail(`carousel.camera:${node.id}`);
    }
  }
  return { root };
}

function validateContainer(
  value: unknown,
  ids: Set<string>,
  root = false,
): StageContainerNode {
  const source = objectValue(value, "container");
  const id = uniqueId(source.id, ids);
  if (source.kind !== "container" || !Array.isArray(source.children)) {
    fail(`container:${id}`);
  }
  const columns = positiveInteger(source.columns, "grid.columns");
  const rows = validateRows(source.rows);
  return {
    children: source.children.map((child) =>
      validatePlacement(child, columns, rows.length, ids, root),
    ),
    columns,
    id,
    kind: "container",
    rows,
  };
}

function validatePlacement(
  value: unknown,
  columns: number,
  rows: number,
  ids: Set<string>,
  root: boolean,
): StagePlacement {
  const source = objectValue(value, "placement");
  const surface = source.surface;
  if (
    surface !== undefined &&
    (!root || (surface !== "card-header" && surface !== "card-footer"))
  )
    fail("placement.surface");
  const grid = objectValue(source.grid, "grid");
  const column = positiveInteger(grid.column, "grid.column");
  const columnSpan = positiveInteger(grid.columnSpan, "grid.columnSpan");
  if (column + columnSpan - 1 > columns) {
    fail("grid.column.overflow");
  }
  const row = positiveInteger(grid.row, "grid.row");
  const rowSpan = positiveInteger(grid.rowSpan, "grid.rowSpan");
  if (row + rowSpan - 1 > rows) {
    fail("grid.row.overflow");
  }
  return {
    ...(surface && { surface }),
    grid: {
      column,
      columnSpan,
      row,
      rowSpan,
    },
    node: validatePlacementNode(source.node, ids),
  };
}

function validatePlacementNode(
  value: unknown,
  ids: Set<string>,
): StageContainerNode | StageModuleNode | StageStackNode {
  const source = objectValue(value, "placement.node");
  if (source.kind === "container") return validateContainer(source, ids);
  if (source.kind === "module") return validateModule(source, ids);
  if (source.kind !== "stack") {
    fail("placement.kind");
  }
  return validateStack(source, ids);
}

function validateStack(
  source: Record<string, unknown>,
  ids: Set<string>,
): StageStackNode {
  const id = uniqueId(source.id, ids);
  if (!Array.isArray(source.children) || source.children.length === 0) {
    fail(`stack.empty:${id}`);
  }
  if (
    source.presentation !== undefined &&
    source.presentation !== "tabs" &&
    source.presentation !== "carousel"
  ) {
    fail(`stack.presentation:${id}`);
  }
  const carouselPlacement = source.carouselPlacement;
  if (
    carouselPlacement !== undefined &&
    (source.presentation !== "carousel" ||
      (carouselPlacement !== "overlay" &&
        carouselPlacement !== "side_drawer" &&
        carouselPlacement !== "bottom_drawer"))
  )
    fail(`carousel.placement:${id}`);
  if (source.presentation === "tabs" && source.children.length > 1)
    uniqueId(stackNavigationId(id), ids);
  if (source.presentation === "carousel") {
    uniqueId(`${id}:${ACTIVITY_CALENDAR_COMPONENT_TYPE}`, ids);
    uniqueId(`${id}:${ACTIVITY_FILTER_COMPONENT_TYPE}`, ids);
  }
  const navigation =
    source.navigation === undefined
      ? undefined
      : objectValue(source.navigation, "stack.navigation");
  return {
    children: source.children.map((child) => {
      const node = objectValue(child, "stack.child");
      return node.kind === "stack"
        ? validateStack(node, ids)
        : validateModule(node, ids);
    }),
    id,
    kind: "stack",
    ...(navigation
      ? {
          navigation: {
            icon: nonEmptyString(navigation.icon, "stack.icon"),
            labelKey: nonEmptyString(navigation.labelKey, "stack.label"),
          },
        }
      : {}),
    ...(source.presentation
      ? { presentation: source.presentation as "tabs" | "carousel" }
      : {}),
    ...(source.presentation === "carousel"
      ? {
          targetModuleId: nonEmptyString(
            source.targetModuleId,
            "carousel.target",
          ),
          ...(carouselPlacement !== undefined ? { carouselPlacement } : {}),
        }
      : {}),
  };
}

/** Reserved identity for Stage-generated navigation of a tabbed stack. */
export function stackNavigationId(stackId: string): string {
  return `${stackId}:navigation`;
}

/** Stage-owned structural traversal; includes inactive stack descendants. */
export function stageNodes(
  placements: readonly StagePlacement[],
): (StageContainerNode | StageModuleNode | StageStackNode)[] {
  const descendants = (
    node: StageContainerNode | StageModuleNode | StageStackNode,
  ): (StageContainerNode | StageModuleNode | StageStackNode)[] => [
    node,
    ...(node.kind === "container"
      ? stageNodes(node.children)
      : node.kind === "stack"
        ? node.children.flatMap(descendants)
        : []),
  ];
  return placements.flatMap(({ node }) => descendants(node));
}

function validateRows(value: unknown): readonly StageGridRowSize[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail("grid.rows.empty");
  }
  return value.map((row) => {
    if (row !== "content" && row !== "fraction") {
      fail("grid.rows.value");
    }
    return row;
  });
}

function validateModule(value: unknown, ids: Set<string>): StageModuleNode {
  const source = objectValue(value, "module");
  const id = uniqueId(source.id, ids);
  if (source.kind !== "module") {
    fail(`module.kind:${id}`);
  }
  const slots =
    source.slots === undefined ? undefined : validateSlots(source.slots, ids);
  return {
    config: source.config,
    id,
    kind: "module",
    moduleType: nonEmptyString(source.moduleType, "module.type"),
    ...(slots ? { slots } : {}),
  };
}

function validateSlots(
  value: unknown,
  ids: Set<string>,
): Partial<Record<StageSlotName, readonly StageComponentNode[]>> {
  const source = objectValue(value, "module.slots");
  const result: Partial<Record<StageSlotName, readonly StageComponentNode[]>> =
    {};
  const unknownSlot = Object.keys(source).find(
    (name) => !STAGE_SLOT_NAMES.includes(name as StageSlotName),
  );
  if (unknownSlot) {
    fail(`slot.unknown:${unknownSlot}`);
  }
  for (const name of STAGE_SLOT_NAMES) {
    const nodes = source[name];
    if (nodes === undefined) continue;
    if (!Array.isArray(nodes)) {
      fail(`slot:${name}`);
    }
    result[name] = nodes.map((node) => validateComponent(node, ids, name));
  }
  return result;
}

function validateComponent(
  value: unknown,
  ids: Set<string>,
  slot: StageSlotName,
): StageComponentNode {
  const source = objectValue(value, "component");
  const id = uniqueId(source.id, ids);
  if (source.kind !== "component") {
    fail(`component.kind:${id}`);
  }
  const controlRegion = source.controlRegion;
  if (
    controlRegion !== undefined &&
    controlRegion !== "leading" &&
    controlRegion !== "center" &&
    controlRegion !== "trailing"
  ) {
    fail(`control.region:${id}`);
  }
  if (controlRegion !== undefined && slot !== "controls") {
    fail(`control.slot:${id}`);
  }
  const overlayRegion = source.overlayRegion;
  if (
    overlayRegion !== undefined &&
    !STAGE_OVERLAY_REGIONS.includes(overlayRegion as StageOverlayRegion)
  ) {
    fail(`overlay.region:${id}`);
  }
  if (overlayRegion !== undefined && slot !== "overlay") {
    fail(`overlay.slot:${id}`);
  }
  return {
    componentType: nonEmptyString(source.componentType, "component.type"),
    config: source.config,
    ...(controlRegion ? { controlRegion } : {}),
    id,
    kind: "component",
    ...(overlayRegion
      ? { overlayRegion: overlayRegion as StageOverlayRegion }
      : {}),
  };
}

function uniqueId(value: unknown, ids: Set<string>): string {
  const id = nonEmptyString(value, "node.id");
  if (ids.has(id)) fail(`node.duplicate:${id}`);
  ids.add(id);
  return id;
}

function objectValue(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(`${label}.object`);
  }
  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(`${label}.text`);
  }
  return value.trim();
}

function nonNegativeInteger(value: unknown, label: string): number {
  if (!Number.isInteger(value) || (value as number) < 0) {
    fail(`${label}.nonnegative`);
  }
  return value as number;
}

function positiveInteger(value: unknown, label: string): number {
  if (!Number.isInteger(value) || (value as number) < 1) {
    fail(`${label}.positive`);
  }
  return value as number;
}

function fail(code: string): never {
  throw new Error(`Invalid Stage: ${code}`);
}
