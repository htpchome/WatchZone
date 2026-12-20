import {
  CAMERA_SUMMARY_MODULE_TYPE,
  CAMERA_SUMMARY_TAG,
} from "../../../core/constants";
import type { ModuleDefinition } from "../../placeable";
import type { CameraSummary } from "./summary";

export interface SummaryCamera {
  readonly entityId: string;
  readonly title?: string;
}

interface SummaryConfig {
  readonly cameras: readonly SummaryCamera[];
}

export const moduleDefinition: ModuleDefinition<
  SummaryConfig,
  "stageNavigation"
> = {
  type: CAMERA_SUMMARY_MODULE_TYPE,
  contextKeys: ["stageNavigation"],
  validateConfig(value) {
    const cameras = (value as Partial<SummaryConfig> | undefined)?.cameras;
    if (
      !Array.isArray(cameras) ||
      !cameras.every(
        (camera: SummaryCamera) =>
          typeof camera?.entityId === "string" &&
          (camera.title === undefined || typeof camera.title === "string"),
      )
    )
      throw new Error("Summary requires configured cameras.");
    return { cameras };
  },
  getEntityIds: ({ cameras }) => cameras.map(({ entityId }) => entityId),
  define: () =>
    Promise.all([
      import("./summary"),
      import("./summary-event"),
      import("../../../ui/day-stepper"),
    ]).then(() => undefined),
  createElement: () => document.createElement(CAMERA_SUMMARY_TAG),
  updateElement(element, config, context) {
    const summary = element as CameraSummary;
    summary.api = context.api;
    summary.hass = context.hass;
    summary.cameras = config.cameras;
    summary.navigation = context.stageNavigation;
    if (context.localize) summary.localize = context.localize;
  },
};
