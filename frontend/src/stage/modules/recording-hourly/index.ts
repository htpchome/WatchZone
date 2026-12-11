import {
  RECORDING_HOURLY_MODULE_TYPE,
  RECORDING_HOURLY_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import {
  validateRecordingConfig,
  type RecordingModuleConfig,
} from "../../../features/recording-browser";
import type { ModuleDefinition } from "../../placeable";
import type { RecordingHourlyModule } from "./recording-hourly";

let definitionPromise: Promise<void> | undefined;
export const moduleDefinition: ModuleDefinition<
  RecordingModuleConfig,
  "cameraSelection" | "cameraSession" | "mediaDate"
> = {
  contextKeys: ["cameraSelection", "cameraSession", "mediaDate"],
  type: RECORDING_HOURLY_MODULE_TYPE,
  validateConfig: validateRecordingConfig,
  getEntityIds: () => [],
  define() {
    return (definitionPromise ??= import("./recording-hourly").then(
      () => undefined,
    ));
  },
  createElement() {
    return document.createElement(RECORDING_HOURLY_TAG);
  },
  updateElement(element, config, context) {
    const view = element as RecordingHourlyModule;
    view.api = context.api;
    view.presentation = config.presentation;
    view.cameraSelection = context.cameraSelection;
    view.cameraSession = context.cameraSession;
    view.mediaDate = context.mediaDate;
    view.mediaDateOwner = context.mediaDateOwner;
    view.stackedNavigation = Boolean(context.stackNavigationId);
    view.localize = context.localize ?? englishLocalize;
    view.targetModuleId = config.targetModuleId;
    view.roundedCorners = config.roundedCorners;
    view.shadows = config.shadows;
  },
};
