import {
  ACTIVITY_ACTIONS_COMPONENT_TYPE,
  ACTIVITY_ACTIONS_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { ActivityActionsComponent } from "./activity-actions";

export interface ActivityActionsConfig {
  readonly targetModuleId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivityActionsConfig,
  "cameraSelection"
> = {
  contextKeys: ["cameraSelection"],
  type: ACTIVITY_ACTIONS_COMPONENT_TYPE,
  createElement: () => document.createElement(ACTIVITY_ACTIONS_TAG),
  define: () =>
    (definitionPromise ??= import("./activity-actions").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const actions = element as ActivityActionsComponent;
    actions.cameraSelection = context.cameraSelection;
    actions.hideSlideshow =
      context.mobileStage === true &&
      context.stagePresentation === "wide-short";
    actions.localize = context.localize ?? englishLocalize;
    actions.targetModuleId = config.targetModuleId;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Activity actions configuration must be an object.");
    }
    const targetModuleId = (value as Record<string, unknown>).targetModuleId;
    if (typeof targetModuleId !== "string" || targetModuleId.length === 0) {
      throw new Error("Activity actions require a target camera module.");
    }
    return { targetModuleId };
  },
};

export type { ActivityActionsComponent } from "./activity-actions";
