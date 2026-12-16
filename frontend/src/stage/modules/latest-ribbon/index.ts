import {
  DEFAULT_EVENT_HISTORY_DAYS,
  LATEST_RIBBON_MODULE_TYPE,
  LATEST_RIBBON_TAG,
  MAX_EVENT_HISTORY_DAYS,
  MIN_EVENT_HISTORY_DAYS,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type {
  LatestRibbonData,
  LatestRibbonSize,
  ReviewDisplayMode,
} from "../../../core/config";
import type { ModuleDefinition } from "../../placeable";
import type { LatestRibbon } from "./latest-ribbon";

interface LatestRibbonConfig {
  readonly targetModuleId: string;
  readonly historyDays: number;
  readonly classification: ReviewDisplayMode;
  readonly data: LatestRibbonData;
  readonly boundingBoxes: boolean;
  readonly hoverPreviewEnabled: boolean;
  readonly roundedCorners: boolean;
  readonly size: LatestRibbonSize;
}

let definition: Promise<void> | undefined;

export const moduleDefinition: ModuleDefinition<
  LatestRibbonConfig,
  "cameraSelection"
> = {
  type: LATEST_RIBBON_MODULE_TYPE,
  contextKeys: ["cameraSelection"],
  createElement: () => document.createElement(LATEST_RIBBON_TAG),
  define: () =>
    (definition ??= import("./latest-ribbon").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    Object.assign(element as LatestRibbon, config, {
      api: context.api,
      cameraSelection: context.cameraSelection,
      localize: context.localize ?? englishLocalize,
    });
  },
  validateConfig(value) {
    const source = value as Partial<LatestRibbonConfig> | null;
    if (
      !source ||
      typeof source.targetModuleId !== "string" ||
      !source.targetModuleId
    )
      throw new Error("Latest Ribbon requires a target Camera module.");
    const classification = source.classification ?? "both";
    if (
      classification !== "alerts" &&
      classification !== "detections" &&
      classification !== "both"
    )
      throw new Error("Latest Ribbon requires a valid Review classification.");
    const historyDays = source.historyDays ?? DEFAULT_EVENT_HISTORY_DAYS;
    const size = source.size ?? "medium";
    const data = source.data ?? "all_cameras";
    if (data !== "active_camera" && data !== "all_cameras")
      throw new Error("Latest Ribbon requires a valid Review scope.");
    if (size !== "small" && size !== "medium" && size !== "large")
      throw new Error("Latest Ribbon requires a valid thumbnail size.");
    if (
      !Number.isInteger(historyDays) ||
      historyDays < MIN_EVENT_HISTORY_DAYS ||
      historyDays > MAX_EVENT_HISTORY_DAYS
    )
      throw new Error("Latest Ribbon requires a valid Review history window.");
    return {
      targetModuleId: source.targetModuleId,
      historyDays,
      classification,
      data,
      boundingBoxes: source.boundingBoxes !== false,
      hoverPreviewEnabled: source.hoverPreviewEnabled !== false,
      roundedCorners: source.roundedCorners !== false,
      size,
    };
  },
};
