import {
  PTZ_PANEL_TOGGLE_COMPONENT_TYPE,
  PTZ_PANEL_TOGGLE_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { PtzPanelToggleComponent } from "./ptz-panel-toggle";

export interface PtzPanelToggleConfig {
  readonly targetPresentationId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  PtzPanelToggleConfig,
  "auxiliaryPresentation"
> = {
  contextKeys: ["auxiliaryPresentation"],
  type: PTZ_PANEL_TOGGLE_COMPONENT_TYPE,
  createElement: () => document.createElement(PTZ_PANEL_TOGGLE_TAG),
  define: () =>
    (definitionPromise ??= import("./ptz-panel-toggle").then(() => undefined)),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const toggle = element as PtzPanelToggleComponent;
    toggle.localize = context.localize ?? englishLocalize;
    toggle.presentationContext = context.auxiliaryPresentation;
    toggle.targetPresentationId = config.targetPresentationId;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("PTZ panel toggle configuration must be an object.");
    }
    const targetPresentationId = (value as Record<string, unknown>)
      .targetPresentationId;
    if (
      typeof targetPresentationId !== "string" ||
      targetPresentationId.length === 0
    ) {
      throw new Error("PTZ panel toggle requires a target presentation.");
    }
    return { targetPresentationId };
  },
};

export type { PtzPanelToggleComponent } from "./ptz-panel-toggle";
