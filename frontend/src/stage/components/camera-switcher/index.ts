import {
  CAMERA_SWITCHER_COMPONENT_TYPE,
  CAMERA_SWITCHER_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { CameraSwitcherComponent } from "./camera-switcher";

export interface CameraSwitcherConfig {
  readonly targetModuleId: string;
  readonly style: "full" | "icon" | "bar";
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  CameraSwitcherConfig,
  "cameraSelection" | "cameraSession" | "stageNavigation"
> = {
  contextKeys: ["cameraSelection", "cameraSession", "stageNavigation"],
  type: CAMERA_SWITCHER_COMPONENT_TYPE,
  createElement: () => document.createElement(CAMERA_SWITCHER_TAG),
  define: () =>
    (definitionPromise ??= import("./camera-switcher").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const switcher = element as CameraSwitcherComponent;
    switcher.cameraSelection = context.cameraSelection;
    switcher.stageNavigation = context.stageNavigation;
    switcher.cameraSession = context.cameraSession;
    switcher.localize = context.localize ?? englishLocalize;
    switcher.targetModuleId = config.targetModuleId;
    switcher.compact = config.style === "icon";
    switcher.bar = config.style === "bar";
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null) {
      throw new Error("Camera switcher configuration must be an object.");
    }
    const { targetModuleId, style = "full" } = value as Record<string, unknown>;
    if (typeof targetModuleId !== "string" || targetModuleId.length === 0) {
      throw new Error("Camera switcher requires a target camera module.");
    }
    if (style !== "full" && style !== "icon" && style !== "bar") {
      throw new Error("Camera switcher style must be full, icon, or bar.");
    }
    return { targetModuleId, style };
  },
};

export type { CameraSwitcherComponent } from "./camera-switcher";
