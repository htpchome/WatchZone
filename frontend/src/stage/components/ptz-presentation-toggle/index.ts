import {
  PTZ_PRESENTATION_TOGGLE_COMPONENT_TYPE,
  PTZ_PRESENTATION_TOGGLE_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { PtzPresentationToggleComponent } from "./ptz-presentation-toggle";

export interface PtzPresentationToggleConfig {
  readonly targetPresentationId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  PtzPresentationToggleConfig,
  "ptzPresentation"
> = {
  contextKeys: ["ptzPresentation"],
  type: PTZ_PRESENTATION_TOGGLE_COMPONENT_TYPE,
  createElement: () => document.createElement(PTZ_PRESENTATION_TOGGLE_TAG),
  define: () =>
    (definitionPromise ??= import("./ptz-presentation-toggle").then(
      () => undefined,
    )),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const toggle = element as PtzPresentationToggleComponent;
    toggle.localize = context.localize ?? englishLocalize;
    toggle.presentationContext = context.ptzPresentation;
    toggle.targetPresentationId = config.targetPresentationId;
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error(
        "PTZ presentation toggle configuration must be an object.",
      );
    }
    const targetPresentationId = (value as Record<string, unknown>)
      .targetPresentationId;
    if (
      typeof targetPresentationId !== "string" ||
      targetPresentationId.length === 0
    ) {
      throw new Error(
        "PTZ presentation toggle requires a target presentation.",
      );
    }
    return { targetPresentationId };
  },
};

export type { PtzPresentationToggleComponent } from "./ptz-presentation-toggle";
