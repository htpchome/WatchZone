import {
  ACTIVITY_SLIDESHOW_COMPONENT_TYPE,
  ACTIVITY_SLIDESHOW_TOGGLE_TAG,
} from "../../../core/constants";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import { englishLocalize } from "../../../core/localization";
import type { ActivitySlideshowToggle } from "../../activity/activity-slideshow-toggle";
import type { ComponentDefinition } from "../../placeable";

export interface ActivitySlideshowConfig {
  readonly targetModuleId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivitySlideshowConfig,
  "cameraSelection"
> = {
  contextKeys: ["cameraSelection"],
  type: ACTIVITY_SLIDESHOW_COMPONENT_TYPE,
  createElement: () => document.createElement(ACTIVITY_SLIDESHOW_TOGGLE_TAG),
  define: () =>
    (definitionPromise ??=
      import("../../activity/activity-slideshow-toggle").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const control = element as ActivitySlideshowToggle;
    control.cameraSelection = context.cameraSelection;
    control.toggleAttribute("phone", CLIENT_PROFILE.isPhone);
    control.toggleAttribute("adaptive-placement", true);
    control.localize = context.localize ?? englishLocalize;
    control.targetModuleId = config.targetModuleId;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Activity slideshow configuration must be an object.");
    }
    const targetModuleId = (value as Record<string, unknown>).targetModuleId;
    if (typeof targetModuleId !== "string" || targetModuleId.length === 0) {
      throw new Error("Activity slideshow requires a target camera module.");
    }
    return { targetModuleId };
  },
};
