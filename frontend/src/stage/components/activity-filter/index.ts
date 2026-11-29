import {
  ACTIVITY_FILTER_COMPONENT_TAG,
  ACTIVITY_FILTER_COMPONENT_TYPE,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { ActivityFilterControlComponent } from "./activity-filter-control";

export interface ActivityFilterControlConfig {
  readonly targetStackId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivityFilterControlConfig,
  | "activityFilter"
  | "cameraSelection"
  | "exportFilter"
  | "moduleStackNavigation"
  | "ptzPresentation"
> = {
  contextKeys: [
    "activityFilter",
    "cameraSelection",
    "exportFilter",
    "moduleStackNavigation",
    "ptzPresentation",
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
    filter.presentationContext = context.ptzPresentation;
    filter.targetStackId = config.targetStackId;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Activity filter configuration must be an object.");
    }
    const targetStackId = (value as Record<string, unknown>).targetStackId;
    if (typeof targetStackId !== "string" || targetStackId.length === 0) {
      throw new Error("Activity filter requires a target stack.");
    }
    return { targetStackId };
  },
};

export type { ActivityFilterControlComponent } from "./activity-filter-control";
