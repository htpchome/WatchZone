import {
  DEFAULT_EVENT_HISTORY_DAYS,
  MAX_EVENT_HISTORY_DAYS,
  MIN_EVENT_HISTORY_DAYS,
  REVIEW_THUMBNAILS_MODULE_TYPE,
  REVIEWS_TAG,
} from "../../../core/constants";
import type { ReviewDisplayMode } from "../../../core/config";
import { englishLocalize } from "../../../core/localization";
import {
  defineReviewCollection,
  type ReviewCollection,
} from "../../activity/review-collection";
import type { ModuleDefinition } from "../../placeable";

export interface ReviewThumbnailsConfig {
  readonly targetModuleId: string;
  readonly scope: "active" | "all";
  readonly historyDays: number;
  readonly classification: ReviewDisplayMode;
  readonly highlight: ReviewDisplayMode;
  readonly roundedCorners: boolean;
}

/** Independently placeable review thumbnails, with no dependency on Camera Only. */
export const moduleDefinition: ModuleDefinition<
  ReviewThumbnailsConfig,
  "cameraSelection"
> = {
  type: REVIEW_THUMBNAILS_MODULE_TYPE,
  contextKeys: ["cameraSelection"],
  validateConfig(value) {
    if (typeof value !== "object" || value === null)
      throw new Error("Review thumbnails configuration must be an object.");
    const source = value as Record<string, unknown>;
    if (typeof source.targetModuleId !== "string" || !source.targetModuleId)
      throw new Error("Review thumbnails require a target camera module.");
    if (
      source.scope !== undefined &&
      source.scope !== "active" &&
      source.scope !== "all"
    )
      throw new Error("Review thumbnails scope must be active or all.");
    const historyDays = source.historyDays ?? DEFAULT_EVENT_HISTORY_DAYS;
    if (
      typeof historyDays !== "number" ||
      !Number.isInteger(historyDays) ||
      historyDays < MIN_EVENT_HISTORY_DAYS ||
      historyDays > MAX_EVENT_HISTORY_DAYS
    )
      throw new Error(
        "Review thumbnails historyDays is outside the supported range.",
      );
    for (const key of ["classification", "highlight"] as const) {
      if (
        source[key] !== undefined &&
        !["alerts", "detections", "both"].includes(String(source[key]))
      )
        throw new Error(
          `Review thumbnails ${key} must be alerts, detections or both.`,
        );
    }
    if (
      source.roundedCorners !== undefined &&
      typeof source.roundedCorners !== "boolean"
    )
      throw new Error("Review thumbnails roundedCorners must be a boolean.");
    return {
      targetModuleId: source.targetModuleId,
      scope: source.scope === "all" ? "all" : "active",
      historyDays,
      classification: (source.classification ?? "both") as ReviewDisplayMode,
      highlight: (source.highlight ?? "both") as ReviewDisplayMode,
      roundedCorners: source.roundedCorners !== false,
    };
  },
  getEntityIds: () => [],
  define: defineReviewCollection,
  createElement() {
    const element = document.createElement(REVIEWS_TAG);
    // Reserve the final row before the first reactive render or network response.
    element.presentation = "recent-thumbnails";
    element.setAttribute("presentation", "recent-thumbnails");
    return element;
  },
  updateElement(element, config, context) {
    const collection = element as ReviewCollection;
    collection.api = context.api;
    collection.cameraSelection = context.cameraSelection;
    collection.localize = context.localize ?? englishLocalize;
    collection.targetModuleId = config.targetModuleId;
    collection.recentScope = config.scope;
    collection.historyDays = config.historyDays;
    collection.classification = config.classification;
    collection.activityThumbnailOutlineMode = config.highlight;
    collection.roundedCorners = config.roundedCorners;
    collection.shadows = false;
    collection.presentation = "recent-thumbnails";
    collection.activityFilter = undefined;
    collection.mediaDate = undefined;
  },
};
