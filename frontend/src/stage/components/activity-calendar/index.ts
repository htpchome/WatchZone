import {
  ACTIVITY_CALENDAR_COMPONENT_TAG,
  ACTIVITY_CALENDAR_COMPONENT_TYPE,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { ActivityCalendarControlComponent } from "./activity-calendar-control";

export interface ActivityCalendarControlConfig {
  readonly targetStackId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivityCalendarControlConfig,
  "cameraSelection" | "mediaDate" | "moduleStackNavigation" | "ptzPresentation"
> = {
  contextKeys: [
    "cameraSelection",
    "mediaDate",
    "moduleStackNavigation",
    "ptzPresentation",
  ],
  type: ACTIVITY_CALENDAR_COMPONENT_TYPE,
  createElement: () => document.createElement(ACTIVITY_CALENDAR_COMPONENT_TAG),
  define: () =>
    (definitionPromise ??= import("./activity-calendar-control").then(
      () => undefined,
    )),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const calendar = element as ActivityCalendarControlComponent;
    calendar.cameraSelection = context.cameraSelection;
    calendar.dateContext = context.mediaDate;
    calendar.locale = context.hass?.locale;
    calendar.localize = context.localize ?? englishLocalize;
    calendar.navigationContext = context.moduleStackNavigation;
    calendar.presentationContext = context.ptzPresentation;
    calendar.targetStackId = config.targetStackId;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Activity calendar configuration must be an object.");
    }
    const targetStackId = (value as Record<string, unknown>).targetStackId;
    if (typeof targetStackId !== "string" || targetStackId.length === 0) {
      throw new Error("Activity calendar requires a target stack.");
    }
    return { targetStackId };
  },
};

export type { ActivityCalendarControlComponent } from "./activity-calendar-control";
