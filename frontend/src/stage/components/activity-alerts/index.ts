import {
  ACTIVITY_ALERTS_COMPONENT_TYPE,
  ACTIVITY_TAKEOVER_TOGGLE_TAG,
} from "../../../core/constants";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import { englishLocalize } from "../../../core/localization";
import type { ActivityTakeoverToggle } from "../../activity/activity-takeover-toggle";
import type { ComponentDefinition } from "../../placeable";

export interface ActivityAlertsConfig {
  readonly targetModuleId: string;
  readonly presentation?: "overlay";
  readonly adaptivePlacement?: boolean;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivityAlertsConfig,
  "cameraSelection" | "cameraSession"
> = {
  contextKeys: ["cameraSelection", "cameraSession"],
  type: ACTIVITY_ALERTS_COMPONENT_TYPE,
  createElement: () => document.createElement(ACTIVITY_TAKEOVER_TOGGLE_TAG),
  define: () =>
    (definitionPromise ??=
      import("../../activity/activity-takeover-toggle").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const control = element as ActivityTakeoverToggle;
    control.cameraSelection = context.cameraSelection;
    control.cameraSession = context.cameraSession;
    control.presentation = config.presentation ?? "toolbar";
    control.toggleAttribute("phone", CLIENT_PROFILE.isPhone);
    control.toggleAttribute(
      "adaptive-placement",
      config.adaptivePlacement !== false,
    );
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
    const presentation = (value as Record<string, unknown>).presentation;
    if (presentation !== undefined && presentation !== "overlay") {
      throw new Error(
        "Activity alerts presentation must be overlay when specified.",
      );
    }
    const adaptivePlacement = (value as Record<string, unknown>)
      .adaptivePlacement;
    if (
      adaptivePlacement !== undefined &&
      typeof adaptivePlacement !== "boolean"
    )
      throw new Error("Activity alerts adaptivePlacement must be a boolean.");
    return {
      targetModuleId,
      ...(presentation ? { presentation } : {}),
      ...(adaptivePlacement === false ? { adaptivePlacement } : {}),
    };
  },
};
