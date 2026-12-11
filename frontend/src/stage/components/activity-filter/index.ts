import {
  ACTIVITY_FILTER_COMPONENT_TAG,
  ACTIVITY_FILTER_COMPONENT_TYPE,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { ActivityFilterControlComponent } from "./activity-filter-control";

export interface ActivityFilterControlConfig {
  readonly targetStackId: string;
  readonly presentation: "popover" | "card-modal";
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivityFilterControlConfig,
  | "activityFilter"
  | "cameraSelection"
  | "exportFilter"
  | "moduleStackNavigation"
> = {
  contextKeys: [
    "activityFilter",
    "cameraSelection",
    "exportFilter",
    "moduleStackNavigation",
  ],
  type: ACTIVITY_FILTER_COMPONENT_TYPE,
  createElement: () => document.createElement(ACTIVITY_FILTER_COMPONENT_TAG),
  define: () =>
    (definitionPromise ??= import("./activity-filter-control").then(
      () => undefined,
    )),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const filter = element as ActivityFilterControlComponent;
    filter.activityFilter = context.activityFilter;
    filter.cameraSelection = context.cameraSelection;
    filter.exportFilter = context.exportFilter;
    filter.locale = context.hass?.locale;
    filter.localize = context.localize ?? englishLocalize;
    filter.navigationContext = context.moduleStackNavigation;
    filter.targetStackId = config.targetStackId;
    filter.presentation = config.presentation;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Activity filter configuration must be an object.");
    }
    const targetStackId = (value as Record<string, unknown>).targetStackId;
    if (typeof targetStackId !== "string" || targetStackId.length === 0) {
      throw new Error("Activity filter requires a target stack.");
    }
    const presentation = (value as Record<string, unknown>).presentation;
    if (
      presentation !== undefined &&
      presentation !== "popover" &&
      presentation !== "card-modal"
    ) {
      throw new Error("Activity accessory requires a valid presentation.");
    }
    return {
      targetStackId,
      presentation: presentation === "card-modal" ? "card-modal" : "popover",
    };
  },
};

export type { ActivityFilterControlComponent } from "./activity-filter-control";
