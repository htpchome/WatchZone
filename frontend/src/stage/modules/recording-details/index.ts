import {
  RECORDING_DETAILS_MODULE_TYPE,
  RECORDING_DETAILS_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import {
  validateRecordingConfig,
  type RecordingModuleConfig,
} from "../../../features/recording-browser";
import type { ModuleDefinition } from "../../placeable";
import type { RecordingDetailsModule } from "./recording-details";

let definitionPromise: Promise<void> | undefined;
export const moduleDefinition: ModuleDefinition<
  RecordingModuleConfig,
  "activityFilter" | "cameraSelection" | "cameraSession" | "mediaDate"
> = {
  contextKeys: [
    "activityFilter",
    "cameraSelection",
    "cameraSession",
    "mediaDate",
  ],
  type: RECORDING_DETAILS_MODULE_TYPE,
  validateConfig: validateRecordingConfig,
  getEntityIds: () => [],
  define() {
    return (definitionPromise ??= import("./recording-details").then(
      () => undefined,
    ));
  },
  createElement() {
    return document.createElement(RECORDING_DETAILS_TAG);
  },
  updateElement(element, config, context) {
    const view = element as RecordingDetailsModule;
    view.api = context.api;
    view.cameraSelection = context.cameraSelection;
    view.cameraSession = context.cameraSession;
    view.activityFilter = context.activityFilter;
    view.mediaDate = context.mediaDate;
    view.mediaDateOwner = context.mediaDateOwner;
    view.stackedNavigation = Boolean(context.stackNavigationId);
    view.localize = context.localize ?? englishLocalize;
    view.targetModuleId = config.targetModuleId;
    view.roundedCorners = config.roundedCorners;
    view.shadows = config.shadows;
  },
};
