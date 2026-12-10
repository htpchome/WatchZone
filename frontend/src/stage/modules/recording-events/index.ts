import {
  DEFAULT_EVENT_HISTORY_DAYS,
  MAX_EVENT_HISTORY_DAYS,
  MIN_EVENT_HISTORY_DAYS,
  RECORDING_EVENTS_MODULE_TYPE,
  RECORDING_EVENTS_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import { loadRecordingDayListPresentation } from "../../../features/media-viewer";
import type { ModuleDefinition } from "../../placeable";
import type { RecordingEventsModule } from "./recording-events";

export interface RecordingEventsModuleConfig {
  readonly historyDays: number;
  readonly roundedCorners: boolean;
  readonly shadows: boolean;
  readonly targetModuleId: string;
}

let definitionPromise: Promise<void> | undefined;

export const moduleDefinition: ModuleDefinition<
  RecordingEventsModuleConfig,
  "activityFilter" | "cameraSelection" | "mediaDate"
> = {
  contextKeys: ["activityFilter", "cameraSelection", "mediaDate"],
  type: RECORDING_EVENTS_MODULE_TYPE,
  validateConfig(value) {
    if (typeof value !== "object" || value === null) {
      throw new Error("Recording Events configuration must be an object.");
    }
    const source = value as Record<string, unknown>;
    if (typeof source.targetModuleId !== "string" || !source.targetModuleId) {
      throw new Error("Recording Events requires a target camera module.");
    }
    const historyDays = source.historyDays ?? DEFAULT_EVENT_HISTORY_DAYS;
    if (
      typeof historyDays !== "number" ||
      !Number.isInteger(historyDays) ||
      historyDays < MIN_EVENT_HISTORY_DAYS ||
      historyDays > MAX_EVENT_HISTORY_DAYS
    ) {
      throw new Error(
        `Recording Events historyDays must be an integer from ${MIN_EVENT_HISTORY_DAYS} to ${MAX_EVENT_HISTORY_DAYS}.`,
      );
    }
    return {
      historyDays,
      roundedCorners: source.roundedCorners !== false,
      shadows: source.shadows !== false,
      targetModuleId: source.targetModuleId,
    };
  },
  getEntityIds: () => [],
  define() {
    return (definitionPromise ??= Promise.all([
      import("./recording-events"),
      loadRecordingDayListPresentation(),
    ]).then(() => undefined));
  },
  createElement() {
    return document.createElement(RECORDING_EVENTS_TAG);
  },
  updateElement(element, config, context) {
    const events = element as RecordingEventsModule;
    events.activityFilter = context.activityFilter;
    events.api = context.api;
    events.cameraSelection = context.cameraSelection;
    events.localize = context.localize ?? englishLocalize;
    events.mediaDate = context.mediaDate;
    events.mediaDateOwner = context.mediaDateOwner;
    events.stackedNavigation = Boolean(context.stackNavigationId);
    events.historyDays = config.historyDays;
    events.roundedCorners = config.roundedCorners;
    events.shadows = config.shadows;
    events.targetModuleId = config.targetModuleId;
  },
};

export type { RecordingEventsModule } from "./recording-events";
