import {
  CAMERA_NAVIGATION_MODULE_TYPE,
  CAMERA_SWITCHER_BAR_MODULE_TYPE,
  CAMERA_SWITCHER_COMPONENT_TYPE,
  CAMERA_SOURCE_COMPONENT_TYPE,
  CAMERA_MODULE_TYPE,
  CAMERA_PREVIEW_MODULE_TYPE,
  CAMERA_SUMMARY_MODULE_TYPE,
  CAMERA_MINIMAL_MODULE_TYPE,
  REVIEWS_MODULE_TYPE,
  LATEST_RIBBON_MODULE_TYPE,
  RECORDING_EVENTS_MODULE_TYPE,
  EXPORTS_MODULE_TYPE,
  LIGHT_COMPONENT_TYPE,
  RECORDING_HOURLY_MODULE_TYPE,
  RECORDING_TIMELINE_MODULE_TYPE,
  RECORDING_DETAILS_MODULE_TYPE,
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

function getModuleDefinition<T>({
  moduleDefinition,
}: {
  readonly moduleDefinition: T;
}): T {
  return moduleDefinition;
}

function getComponentDefinition<T>({
  componentDefinition,
}: {
  readonly componentDefinition: T;
}): T {
  return componentDefinition;
}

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
    dayNavigation: true,
    filter: "activity" as const,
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
  [CAMERA_SUMMARY_MODULE_TYPE]: {
    load: () => import("./modules/camera-summary").then(getModuleDefinition),
    placeholder: "activity",
  },
  [CAMERA_PREVIEW_MODULE_TYPE]: {
    load: () =>
      import("./modules/camera-preview/index").then(getModuleDefinition),
    placeholder: "activity",
  },
  [TOOLBAR_MODULE_TYPE]: {
    load: () => import("./modules/toolbar").then(getModuleDefinition),
    placeholder: "control",
  },
  [CAMERA_NAVIGATION_MODULE_TYPE]: {
    load: () => import("./modules/camera-navigation").then(getModuleDefinition),
    placeholder: "camera-navigation",
  },
  [CAMERA_SWITCHER_BAR_MODULE_TYPE]: {
    load: () =>
      import("./modules/camera-switcher-bar").then(getModuleDefinition),
    placeholder: "camera-navigation",
  },
  [REVIEWS_MODULE_TYPE]: {
    load: () => import("./modules/reviews").then(getModuleDefinition),
    navigation: { icon: "reviews", labelKey: "navigation.reviews" },
    placeholder: "review-activity",
    stackAccessories: activityStackAccessories,
  },
  [LATEST_RIBBON_MODULE_TYPE]: {
    load: () => import("./modules/latest-ribbon").then(getModuleDefinition),
  },
  [CAMERA_MODULE_TYPE]: {
    load: () => import("./modules/camera").then(getModuleDefinition),
    placeholder: "camera",
  },
  [CAMERA_MINIMAL_MODULE_TYPE]: {
    load: () => import("./modules/camera-minimal").then(getModuleDefinition),
    placeholder: "camera",
  },
  [PANEL_MODULE_TYPE]: {
    load: () => import("./modules/panel").then(getModuleDefinition),
  },
  [PTZ_PANEL_MODULE_TYPE]: {
    load: () => import("./modules/ptz-panel").then(getModuleDefinition),
    placeholder: "control",
  },
  [RECORDING_EVENTS_MODULE_TYPE]: {
    load: () => import("./modules/recording-events").then(getModuleDefinition),
    navigation: { icon: "events", labelKey: "navigation.events" },
    placeholder: "activity",
    stackAccessories: (config) => ({
      ...recordingsStackAccessories(config),
      historyDays: stackConfig(config).historyDays,
    }),
  },
  [RECORDING_HOURLY_MODULE_TYPE]: {
    load: () => import("./modules/recording-hourly").then(getModuleDefinition),
    navigation: { icon: "movie", labelKey: "recordings.hourly" },
    placeholder: "activity",
    stackAccessories: (config) => ({
      ...recordingsStackAccessories(config),
      filter: "disabled" as const,
    }),
  },
  [RECORDING_TIMELINE_MODULE_TYPE]: {
    load: () =>
      import("./modules/recording-timeline").then(getModuleDefinition),
    navigation: { icon: "movie", labelKey: "recordings.timeline" },
    placeholder: "activity",
    stackAccessories: (config) => ({
      ...recordingsStackAccessories(config),
      filter: "disabled" as const,
    }),
  },
  [RECORDING_DETAILS_MODULE_TYPE]: {
    load: () => import("./modules/recording-details").then(getModuleDefinition),
    navigation: { icon: "movie", labelKey: "recordings.details" },
    placeholder: "activity",
    stackAccessories: recordingsStackAccessories,
  },
  [EXPORTS_MODULE_TYPE]: {
    load: () => import("./modules/exports").then(getModuleDefinition),
    navigation: { icon: "export", labelKey: "navigation.exports" },
    placeholder: "activity",
    stackAccessories: exportsStackAccessories,
  },
} satisfies PlaceableLoaderMap;

const componentLoaders = {
  [ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-stack-navigation").then(
        getComponentDefinition,
      ),
    placeholder: "control",
  },
  [ACTIVITY_SLIDESHOW_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-slideshow").then(getComponentDefinition),
    placeholder: "control",
  },
  [ACTIVITY_ALERTS_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-alerts").then(getComponentDefinition),
    placeholder: "control",
  },
  [ACTIVITY_FILTER_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-filter").then(getComponentDefinition),
    placeholder: "control",
  },
  [ACTIVITY_CALENDAR_COMPONENT_TYPE]: {
    load: () =>
      import("./components/activity-calendar").then(getComponentDefinition),
    placeholder: "control",
  },
  [PTZ_PANEL_TOGGLE_COMPONENT_TYPE]: {
    load: () =>
      import("./components/ptz-panel-toggle").then(getComponentDefinition),
    placeholder: "control",
  },
  [SLIDESHOW_COMPONENT_TYPE]: {
    load: () => import("./components/slideshow").then(getComponentDefinition),
    placeholder: "control",
  },
  [CAMERA_SWITCHER_COMPONENT_TYPE]: {
    load: () =>
      import("./components/camera-switcher").then(getComponentDefinition),
    placeholder: "control",
  },
  [CAMERA_SOURCE_COMPONENT_TYPE]: {
    load: () =>
      import("./components/camera-source").then(getComponentDefinition),
  },
  [TALK_COMPONENT_TYPE]: {
    load: () =>
      import("./components/two-way-talk").then(getComponentDefinition),
    placeholder: "control",
  },
  [PTZ_COMPONENT_TYPE]: {
    load: () => import("./components/ptz").then(getComponentDefinition),
    placeholder: "control",
  },
  [LIGHT_COMPONENT_TYPE]: {
    load: () =>
      import("./components/light-control").then(getComponentDefinition),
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
