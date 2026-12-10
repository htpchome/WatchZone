import {
  ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
  ACTIVITY_STACK_NAVIGATION_TAG,
} from "../../../core/constants";
import { englishLocalize } from "../../../core/localization";
import type { ComponentDefinition } from "../../placeable";
import type { ActivityStackNavigationComponent } from "./activity-stack-navigation";

export interface ActivityStackNavigationConfig {
  readonly presentation?: "icons" | "tabs";
  readonly targetStackId: string;
}

let definitionPromise: Promise<void> | undefined;

export const componentDefinition: ComponentDefinition<
  ActivityStackNavigationConfig,
  "moduleStackNavigation" | "cameraSelection" | "mediaDate"
> = {
  contextKeys: ["moduleStackNavigation", "cameraSelection", "mediaDate"],
  type: ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
  createElement: () => document.createElement(ACTIVITY_STACK_NAVIGATION_TAG),
  define: () =>
    (definitionPromise ??= import("./activity-stack-navigation").then(
      () => undefined,
    )),
  getEntityIds: () => [],
  updateElement(element, config, context) {
    const navigation = element as ActivityStackNavigationComponent;
    navigation.localize = context.localize ?? englishLocalize;
    navigation.navigationContext = context.moduleStackNavigation;
    navigation.cameraSelection = context.cameraSelection;
    navigation.mediaDate = context.mediaDate;
    navigation.locale = context.api?.locale;
    navigation.dayNavigationOwner =
      context.stackNavigationId === config.targetStackId
        ? context.mediaDateOwner
        : undefined;
    navigation.targetStackId = config.targetStackId;
    navigation.presentation = config.presentation ?? "icons";
  },
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error(
        "Activity stack navigation configuration must be an object.",
      );
    }
    const targetStackId = (value as Record<string, unknown>).targetStackId;
    if (typeof targetStackId !== "string" || targetStackId.length === 0) {
      throw new Error("Activity stack navigation requires a target stack.");
    }
    const presentation = (value as Record<string, unknown>).presentation;
    if (
      presentation !== undefined &&
      presentation !== "icons" &&
      presentation !== "tabs"
    )
      throw new Error("Invalid stack navigation presentation.");
    return { targetStackId, ...(presentation ? { presentation } : {}) };
  },
};

export type { ActivityStackNavigationComponent } from "./activity-stack-navigation";
