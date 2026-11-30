import {
  ACTIVITY_ALERTS_COMPONENT_TYPE,
  ACTIVITY_TAKEOVER_TOGGLE_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ActivityTakeoverToggle } from "../../activity/activity-takeover-toggle";
import type { ComponentDefinition } from "../../placeable";

export interface ActivityAlertsConfig {
  readonly targetModuleId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivityAlertsConfig,
  "cameraSelection"
> = {
  contextKeys: ["cameraSelection"],
  type: ACTIVITY_ALERTS_COMPONENT_TYPE,
  createElement: () => document.createElement(ACTIVITY_TAKEOVER_TOGGLE_TAG),
  define: () =>
    (definitionPromise ??=
      import("../../activity/activity-takeover-toggle").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const control = element as ActivityTakeoverToggle;
    control.cameraSelection = context.cameraSelection;
    control.localize = context.localize ?? englishLocalize;
    control.targetModuleId = config.targetModuleId;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Activity alerts configuration must be an object.");
    }
    const targetModuleId = (value as Record<string, unknown>).targetModuleId;
    if (typeof targetModuleId !== "string" || targetModuleId.length === 0) {
      throw new Error("Activity alerts require a target camera module.");
    }
    return { targetModuleId };
  },
};
