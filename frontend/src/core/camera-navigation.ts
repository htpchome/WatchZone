import type { HomeAssistant } from "./home-assistant";

const friendlyNames = new WeakMap<object, Map<string, string>>();
const focusedCameras = new WeakMap<
  HTMLElement,
  {
    readonly entityId: string;
    readonly presentation: boolean;
  }
>();

export function rememberFocusedCamera(
  card: HTMLElement,
  entityId: string,
  presentation: boolean,
): void {
  const previous = focusedCameras.get(card);
  if (previous?.entityId === entityId && previous.presentation === presentation)
    return;
  focusedCameras.set(card, { entityId, presentation });
}

export function lastFocusedCamera(card: HTMLElement) {
  return focusedCameras.get(card);
}

/** One naming policy for every camera selector and physical-camera caption. */
export function cameraLabel(
  hass: HomeAssistant | undefined,
  entityId: string,
  title?: string,
): string {
  let names = hass && friendlyNames.get(hass.connection);
  if (hass && !names) {
    names = new Map();
    friendlyNames.set(hass.connection, names);
  }
  const friendly = hass?.states[entityId]?.attributes.friendly_name?.trim();
  if (friendly) {
    names!.delete(entityId);
    names!.set(entityId, friendly);
    if (names!.size > 128) names!.delete(names!.keys().next().value!);
  }
  return (
    title?.trim() ||
    friendly ||
    names?.get(entityId) ||
    entityId
      .replace(/^.*?\./, "")
      .replace(/[_-]+/g, " ")
      .replace(
        /(^| )([a-z])/g,
        (_match, space: string, letter: string) => space + letter.toUpperCase(),
      )
  );
}

export interface NavigationCamera {
  readonly entityId: string;
  readonly label: string;
}
export interface NavigationCameraGroup {
  readonly id: string;
  readonly label: string;
  readonly mainEntityId: string;
  readonly secondaryEntityId: string;
  readonly layout: "side_by_side" | "stacked";
}
export interface NavigationPresentation<T extends NavigationCamera> {
  readonly id: string;
  readonly label: string;
  readonly cameras: readonly [T] | readonly [T, T];
  readonly layout?: "side_by_side" | "stacked";
}

/** Selectors share presentation order/grouping; physical tiles keep their identity. */
export function navigationPresentations<T extends NavigationCamera>(
  cameras: readonly T[],
  groups: readonly NavigationCameraGroup[],
): readonly NavigationPresentation<T>[] {
  const byId = new Map(cameras.map((camera) => [camera.entityId, camera]));
  const byMain = new Map(groups.map((group) => [group.mainEntityId, group]));
  const secondary = new Set(groups.map((group) => group.secondaryEntityId));
  return cameras
    .filter((camera) => !secondary.has(camera.entityId))
    .map((camera) => {
      const group = byMain.get(camera.entityId);
      const other = group && byId.get(group.secondaryEntityId);
      return group && other
        ? {
            id: group.id,
            label: group.label,
            layout: group.layout,
            cameras: [camera, other] as const,
          }
        : {
            id: camera.entityId,
            label: camera.label,
            cameras: [camera] as const,
          };
    });
}

export function navigationSelectionItems<T extends NavigationCamera>(
  items: readonly {
    readonly id: string;
    readonly label: string;
    readonly cameras: readonly T[];
  }[],
  classification: (entityId: string) => "alert" | "detection" | undefined,
) {
  return items.map((item) => {
    const activities = item.cameras.map((camera) =>
      classification(camera.entityId),
    );
    return {
      entityId: item.id,
      entityIds: item.cameras.map((camera) => camera.entityId),
      entityLabels: item.cameras.map(({ entityId, label }) => ({
        entityId,
        label,
      })),
      label: item.label,
      activity: activities.includes("alert")
        ? ("alert" as const)
        : activities.includes("detection")
          ? ("detection" as const)
          : undefined,
    };
  });
}
