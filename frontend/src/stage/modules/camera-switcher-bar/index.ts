import {
  CAMERA_SWITCHER_BAR_MODULE_TYPE,
  CAMERA_SWITCHER_BAR_TAG,
} from "../../../core/constants";
import type { ModuleDefinition } from "../../placeable";
import type { CameraSwitcherBarModule } from "./camera-switcher-bar";

interface CameraSwitcherBarConfig {
  readonly roundedCorners: boolean;
  readonly shadows: boolean;
}

let definitionPromise: Promise<void> | undefined;

export const moduleDefinition: ModuleDefinition<
  CameraSwitcherBarConfig,
  never
> = {
  contextKeys: [],
  type: CAMERA_SWITCHER_BAR_MODULE_TYPE,
  createElement: () => document.createElement(CAMERA_SWITCHER_BAR_TAG),
  define: () =>
    (definitionPromise ??= import("./camera-switcher-bar").then(
      () => undefined,
    )),
  getEntityIds: () => [],
  updateElement(element, config) {
    const bar = element as CameraSwitcherBarModule;
    bar.roundedCorners = config.roundedCorners;
    bar.shadows = config.shadows;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Camera switcher bar configuration must be an object.");
    }
    const { roundedCorners = true, shadows = true } = value as Record<
      string,
      unknown
    >;
    if (typeof roundedCorners !== "boolean" || typeof shadows !== "boolean") {
      throw new Error(
        "Camera switcher bar roundedCorners and shadows must be booleans.",
      );
    }
    return { roundedCorners, shadows };
  },
};
