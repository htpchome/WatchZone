import {
  CAMERA_NAVIGATION_MODULE_TYPE,
  CAMERA_SWITCHER_COMPONENT_TYPE,
  CAMERA_MODULE_TYPE,
  MINIMAL_CAMERA_MODULE_TYPE,
  REVIEWS_MODULE_TYPE,
  EVENTS_MODULE_TYPE,
  EXPORTS_MODULE_TYPE,
  LIGHT_COMPONENT_TYPE,
  RECORDINGS_MODULE_TYPE,
  SLIDESHOW_COMPONENT_TYPE,
  PTZ_COMPONENT_TYPE,
  PANEL_MODULE_TYPE,
  PTZ_PANEL_MODULE_TYPE,
  TALK_COMPONENT_TYPE,
  TOOLBAR_MODULE_TYPE,
  ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
  ACTIVITY_ALERTS_COMPONENT_TYPE,
  ACTIVITY_SLIDESHOW_COMPONENT_TYPE,
  ACTIVITY_FILTER_COMPONENT_TYPE,
  ACTIVITY_CALENDAR_COMPONENT_TYPE,
  PTZ_PANEL_TOGGLE_COMPONENT_TYPE,
} from "../core/constants";
import type {
  PlaceableDefinition,
  PlaceableLoaderMap,
  PlaceableLoaderRegistration,
} from "./placeable";

function activityStackAccessories(config: unknown) {
  const source = stackConfig(config);
  return {
    calendar: "activity" as const,
    filter: "activity" as const,
    historyDays: source.historyDays,
    targetModuleId: source.targetModuleId,
  };
}

function recordingsStackAccessories(config: unknown) {
  const source = stackConfig(config);
  return {
    calendar: "recordings" as const,
    filter: "disabled" as const,
    targetModuleId: source.targetModuleId,
  };
}

function exportsStackAccessories(config: unknown) {
  const source = stackConfig(config);
  return {
    calendar: "disabled" as const,
    filter: "exports" as const,
    targetModuleId: source.targetModuleId,
  };
}

function stackConfig(config: unknown): {
  readonly historyDays?: number;
  readonly targetModuleId?: string;
} {
  if (typeof config !== "object" || config === null) return {};
  const source = config as Record<string, unknown>;
  return {
    ...(typeof source.historyDays === "number"
      ? { historyDays: source.historyDays }
      : {}),
    ...(typeof source.targetModuleId === "string"
      ? { targetModuleId: source.targetModuleId }
      : {}),
  };
}

const moduleLoaders = {
  [TOOLBAR_MODULE_TYPE]: {
    load: () =>
      import("./modules/toolbar").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    placeholder: "control",
  },
  [CAMERA_NAVIGATION_MODULE_TYPE]: {
    load: () =>
      import("./modules/camera-navigation").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    placeholder: "camera-navigation",
  },
  [REVIEWS_MODULE_TYPE]: {
    load: () =>
      import("./modules/reviews").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    navigation: { icon: "reviews", labelKey: "navigation.reviews" },
    placeholder: "activity",
    stackAccessories: activityStackAccessories,
  },
  [CAMERA_MODULE_TYPE]: {
    load: () =>
      import("./modules/camera").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    placeholder: "camera",
  },
  [MINIMAL_CAMERA_MODULE_TYPE]: {
    load: () =>
      import("./modules/minimal-camera").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    placeholder: "camera",
  },
  [PANEL_MODULE_TYPE]: {
    load: () =>
      import("./modules/panel").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
  },
  [PTZ_PANEL_MODULE_TYPE]: {
    load: () =>
      import("./modules/ptz-panel").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    placeholder: "control",
  },
  [EVENTS_MODULE_TYPE]: {
    load: () =>
      import("./modules/events").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    navigation: { icon: "events", labelKey: "navigation.events" },
    placeholder: "activity",
    stackAccessories: activityStackAccessories,
  },
  [RECORDINGS_MODULE_TYPE]: {
    load: () =>
      import("./modules/recordings").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    navigation: { icon: "movie", labelKey: "navigation.recordings" },
    placeholder: "activity",
    stackAccessories: recordingsStackAccessories,
  },
  [EXPORTS_MODULE_TYPE]: {
    load: () =>
      import("./modules/exports").then(
        ({ moduleDefinition }) => moduleDefinition,
      ),
    navigation: { icon: "export", labelKey: "navigation.exports" },
    placeholder: "activity",
    stackAccessories: exportsStackAccessories,
  },
} satisfies PlaceableLoaderMap;

const componentLoaders = {
  [ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-stack-navigation").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [ACTIVITY_SLIDESHOW_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-slideshow").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [ACTIVITY_ALERTS_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-alerts").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [ACTIVITY_FILTER_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-filter").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [ACTIVITY_CALENDAR_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-calendar").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [PTZ_PANEL_TOGGLE_COMPONENT_TYPE]: {
    load: () =>
      import("./components/ptz-panel-toggle").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [SLIDESHOW_COMPONENT_TYPE]: {
    load: () =>
      import("./components/slideshow").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [CAMERA_SWITCHER_COMPONENT_TYPE]: {
    load: () =>
      import("./components/camera-switcher").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [TALK_COMPONENT_TYPE]: {
    load: () =>
      import("./components/two-way-talk").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [PTZ_COMPONENT_TYPE]: {
    load: () =>
      import("./components/ptz").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
  [LIGHT_COMPONENT_TYPE]: {
    load: () =>
      import("./components/light-control").then(
        ({ componentDefinition }) => componentDefinition,
      ),
    placeholder: "control",
  },
} satisfies PlaceableLoaderMap;

export class PlaceableLoader {
  private readonly _promises = new Map<
    string,
    Promise<PlaceableDefinition<unknown>>
  >();

  public constructor(
    private readonly _registrations: PlaceableLoaderMap = moduleLoaders,
  ) {}

  public getRegistration(
    type: string,
  ): PlaceableLoaderRegistration | undefined {
    return this._registrations[type];
  }

  public load(type: string): Promise<PlaceableDefinition<unknown>> {
    const existing = this._promises.get(type);
    if (existing) return existing;
    const registration = this.getRegistration(type);
    if (!registration) {
      return Promise.reject(new Error(`Unknown placeable type "${type}".`));
    }
    const promise = registration
      .load()
      .then((definition) => {
        if (definition.type !== type) {
          throw new Error(
            `Placeable "${type}" returned an invalid definition.`,
          );
        }
        return definition;
      })
      .catch((error: unknown) => {
        this._promises.delete(type);
        throw error;
      });
    this._promises.set(type, promise);
    return promise;
  }

  public retry(type: string): Promise<PlaceableDefinition<unknown>> {
    this._promises.delete(type);
    return this.load(type);
  }
}

export const moduleLoader = new PlaceableLoader();
export const componentLoader = new PlaceableLoader(componentLoaders);
