import {
  CAMERA_SOURCE_COMPONENT_TYPE,
  CAMERA_SOURCE_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { CameraSourceComponent } from "./camera-source";

interface CameraSourceConfig {
  readonly targetModuleId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  CameraSourceConfig,
  "cameraSession"
> = {
  contextKeys: ["cameraSession"],
  type: CAMERA_SOURCE_COMPONENT_TYPE,
  createElement: () => document.createElement(CAMERA_SOURCE_TAG),
  define: () =>
    (definitionPromise ??= import("./camera-source").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const source = element as CameraSourceComponent;
    source.cameraSession = context.cameraSession;
    source.localize = context.localize ?? englishLocalize;
    source.targetModuleId = config.targetModuleId;
  },
  validateConfig(value) {
    const targetModuleId =
      value && typeof value === "object" && "targetModuleId" in value
        ? value.targetModuleId
        : undefined;
    if (typeof targetModuleId !== "string" || !targetModuleId.trim())
      throw new Error("Camera source requires a target camera module.");
    return { targetModuleId };
  },
};
