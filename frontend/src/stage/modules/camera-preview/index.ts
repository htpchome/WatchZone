import { elementEntityIds } from "../../../ui/home-assistant-elements";
import {
  CAMERA_PREVIEW_MODULE_TYPE,
  CAMERA_PREVIEW_TAG,
} from "../../../core/constants";
import {
  normalizeCardConfig,
  PREVIEW_GRID_MAX_COLUMNS,
  type CameraConfig,
  type CardConfig,
  type PreviewPageConfig,
} from "../../../core/config";
import type { ModuleDefinition } from "../../placeable";
import type { CameraPreviewModule } from "./preview";

export interface CameraPreviewConfig extends Pick<
  CardConfig,
  | "alert_detection_highlight"
  | "alert_detection_takeover"
  | "start_alert_takeover_on"
> {
  readonly targetModuleId?: string;
  readonly defaultColumns?: number;
  readonly cameras: readonly CameraConfig[];
  readonly preview_page: PreviewPageConfig;
  readonly mobile_data_saving?: boolean;
  readonly preview_camera_rounded_corners: boolean;
  readonly preview_camera_shadows: boolean;
}

export const moduleDefinition: ModuleDefinition<
  CameraPreviewConfig,
  "cameraSelection" | "stageNavigation" | "liveActivity"
> = {
  contextKeys: ["cameraSelection", "stageNavigation", "liveActivity"],
  type: CAMERA_PREVIEW_MODULE_TYPE,
  validateConfig(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("Camera Preview configuration must be an object.");
    const config = normalizeCardConfig(value);
    const { targetModuleId, defaultColumns } = value as {
      targetModuleId?: unknown;
      defaultColumns?: unknown;
    };
    if (
      defaultColumns !== undefined &&
      (typeof defaultColumns !== "number" ||
        !Number.isInteger(defaultColumns) ||
        defaultColumns < 1 ||
        defaultColumns > PREVIEW_GRID_MAX_COLUMNS)
    )
      throw new Error(
        `Camera Preview default columns must be between 1 and ${PREVIEW_GRID_MAX_COLUMNS}.`,
      );
    return Object.assign(config, {
      defaultColumns,
      targetModuleId:
        typeof targetModuleId === "string" ? targetModuleId : undefined,
    });
  },
  getEntityIds: ({ cameras }) =>
    cameras.flatMap((camera) => [
      camera.entity_id,
      ...elementEntityIds(camera.home_assistant_elements),
      ...camera.lights.map((light) => light.entity_id),
    ]),
  async define() {
    await import("./preview");
  },
  createElement: () => document.createElement(CAMERA_PREVIEW_TAG),
  updateElement(element, config, context) {
    const preview = element as CameraPreviewModule;
    preview.api = context.api;
    preview.hass = context.hass;
    if (context.localize) preview.localize = context.localize;
    preview.config = config;
    preview.selection = context.cameraSelection;
    preview.navigation = context.stageNavigation;
    preview.liveActivity = context.liveActivity;
    preview.snapshotOnly = context.preview === true;
    preview.placeableId = context.placeableId;
    preview.horizontalLights = context.stagePresentation === "wide-short";
  },
};
