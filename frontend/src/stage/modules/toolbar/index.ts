import { TOOLBAR_MODULE_TYPE, TOOLBAR_TAG } from "../../../core/constants";
import type { ModuleDefinition } from "../../placeable";

export type ToolbarModuleConfig = Readonly<Record<string, never>>;

let definitionPromise: Promise<void> | undefined;

export const moduleDefinition: ModuleDefinition<ToolbarModuleConfig, never> = {
  contextKeys: [],
  type: TOOLBAR_MODULE_TYPE,
  createElement: () => document.createElement(TOOLBAR_TAG),
  define: () =>
    (definitionPromise ??= import("./toolbar").then(() => undefined)),
  getEntityIds: () => [],
  updateElement: () => undefined,
  validateConfig(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new Error("Toolbar module configuration must be an object.");
    }
    return {};
  },
};

export type { ToolbarModule } from "./toolbar";
