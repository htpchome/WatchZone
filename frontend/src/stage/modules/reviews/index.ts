import {
  REVIEWS_MODULE_TYPE,
  REVIEWS_TAG,
  MAX_EVENT_HISTORY_DAYS,
  MIN_EVENT_HISTORY_DAYS,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ActivityClassificationMode } from "../../../core/config";
import type { ModuleDefinition } from "../../placeable";
import type { StagePresentationClass } from "../../layout";
import type { ReviewsModule } from "./reviews";

function reviewPresentation(
  stagePresentation: StagePresentationClass | undefined,
): "compact" | "compact-dense" | "standard" {
  if (stagePresentation === "compact") return "compact";
  if (stagePresentation === "wide-short") return "compact-dense";
  return "standard";
}

export interface ReviewsModuleConfig {
  readonly activityThumbnailOutlineMode: ActivityClassificationMode;
  readonly displayEventTypeBadges: boolean;
  readonly displayObjectBadges: boolean;
  readonly displayZone: boolean;
  readonly historyDays: number;
  readonly hoverPreviewEnabled: boolean;
  readonly roundedCorners: boolean;
  readonly shadows: boolean;
  readonly targetModuleId: string;
  readonly presentation?: "thumbnail" | "recent-thumbnails";
  readonly recentScope?: "active" | "all";
  readonly thumbnailMode?: "static" | "timelapse";
}

let definitionPromise: Promise<void> | undefined;

export const moduleDefinition: ModuleDefinition<
  ReviewsModuleConfig,
  "activityFilter" | "cameraSelection" | "mediaDate"
> = {
  contextKeys: ["activityFilter", "cameraSelection", "mediaDate"],
  type: REVIEWS_MODULE_TYPE,
  validateConfig(value) {
    if (typeof value !== "object" || value === null) {
      throw new Error("Reviews module configuration must be an object.");
    }
    const source = value as Record<string, unknown>;
    if (typeof source.targetModuleId !== "string" || !source.targetModuleId) {
      throw new Error("Reviews modules require a target camera module.");
    }
    if (
      source.activityThumbnailOutlineMode !== undefined &&
      source.activityThumbnailOutlineMode !== "off" &&
      source.activityThumbnailOutlineMode !== "alerts" &&
      source.activityThumbnailOutlineMode !== "detections" &&
      source.activityThumbnailOutlineMode !== "both"
    ) {
      throw new Error(
        "Reviews module requires a valid activity thumbnail outline mode.",
      );
    }
    if (typeof source.roundedCorners !== "boolean") {
      throw new Error("Reviews module roundedCorners must be a boolean.");
    }
    if (typeof source.shadows !== "boolean") {
      throw new Error("Reviews module shadows must be a boolean.");
    }
    if (typeof source.displayEventTypeBadges !== "boolean") {
      throw new Error(
        "Reviews module displayEventTypeBadges must be a boolean.",
      );
    }
    if (typeof source.displayObjectBadges !== "boolean") {
      throw new Error("Reviews module displayObjectBadges must be a boolean.");
    }
    if (typeof source.displayZone !== "boolean") {
      throw new Error("Reviews module displayZone must be a boolean.");
    }
    if (
      typeof source.historyDays !== "number" ||
      !Number.isInteger(source.historyDays) ||
      source.historyDays < MIN_EVENT_HISTORY_DAYS ||
      source.historyDays > MAX_EVENT_HISTORY_DAYS
    ) {
      throw new Error(
        `Reviews module historyDays must be an integer from ${MIN_EVENT_HISTORY_DAYS} to ${MAX_EVENT_HISTORY_DAYS}.`,
      );
    }
    if (typeof source.hoverPreviewEnabled !== "boolean") {
      throw new Error("Reviews module hoverPreviewEnabled must be a boolean.");
    }
    if (
      source.presentation !== undefined &&
      source.presentation !== "thumbnail" &&
      source.presentation !== "recent-thumbnails"
    ) {
      throw new Error(
        "Reviews module presentation must be thumbnail or recent-thumbnails when supplied.",
      );
    }
    if (
      source.recentScope !== undefined &&
      !["active", "all"].includes(String(source.recentScope))
    )
      throw new Error("Invalid recent alerts scope.");
    if (
      source.thumbnailMode !== undefined &&
      !["static", "timelapse"].includes(String(source.thumbnailMode))
    )
      throw new Error("Invalid recent alerts thumbnail mode.");
    return {
      ...(source.presentation === "recent-thumbnails"
        ? {
            presentation: "recent-thumbnails" as const,
            recentScope:
              source.recentScope === "all"
                ? ("all" as const)
                : ("active" as const),
            thumbnailMode:
              source.thumbnailMode === "timelapse"
                ? ("timelapse" as const)
                : ("static" as const),
          }
        : {}),
      ...(source.presentation === "thumbnail"
        ? { presentation: "thumbnail" as const }
        : {}),
      activityThumbnailOutlineMode:
        source.activityThumbnailOutlineMode === "off" ||
        source.activityThumbnailOutlineMode === "alerts" ||
        source.activityThumbnailOutlineMode === "detections"
          ? source.activityThumbnailOutlineMode
          : "both",
      displayEventTypeBadges: source.displayEventTypeBadges,
      displayObjectBadges: source.displayObjectBadges,
      displayZone: source.displayZone,
      historyDays: source.historyDays,
      hoverPreviewEnabled: source.hoverPreviewEnabled,
      roundedCorners: source.roundedCorners,
      shadows: source.shadows,
      targetModuleId: source.targetModuleId,
    };
  },
  getEntityIds: () => [],
  define() {
    return (definitionPromise ??= import("./reviews").then(() => undefined));
  },
  createElement() {
    return document.createElement(REVIEWS_TAG);
  },
  updateElement(element, config, context) {
    const reviews = element as ReviewsModule;
    reviews.activityFilter =
      config.presentation === "recent-thumbnails"
        ? undefined
        : context.activityFilter;
    reviews.activityThumbnailOutlineMode = config.activityThumbnailOutlineMode;
    reviews.api = context.api;
    reviews.cameraSelection = context.cameraSelection;
    reviews.displayEventTypeBadges = config.displayEventTypeBadges;
    reviews.displayObjectBadges = config.displayObjectBadges;
    reviews.displayZone = config.displayZone;
    reviews.historyDays = config.historyDays;
    reviews.hoverPreviewEnabled = config.hoverPreviewEnabled;
    reviews.localize = context.localize ?? englishLocalize;
    reviews.mediaDate =
      config.presentation === "recent-thumbnails"
        ? undefined
        : context.mediaDate;
    reviews.presentation =
      config.presentation ?? reviewPresentation(context.stagePresentation);
    reviews.recentScope = config.recentScope ?? "active";
    reviews.thumbnailMode = config.thumbnailMode ?? "static";
    reviews.roundedCorners = config.roundedCorners;
    reviews.shadows = config.shadows;
    reviews.targetModuleId = config.targetModuleId;
  },
};

export type { ReviewsModule } from "./reviews";
