import type { MediaDateContext } from "./media-date-context";
import type { ActivityFilterContext } from "./activity/activity-filter-context";
import type { ExportFilterContext } from "./export-filter-context";
import type { AuxiliaryPresentationContext } from "./auxiliary-presentation-context";
import type { PlaceableContextKey } from "./placeable";

/** Runtime-owned state; optional capabilities are constructed only on demand. */
export interface OptionalStageContexts {
  mediaDate?: MediaDateContext;
  activityFilter?: ActivityFilterContext;
  exportFilter?: ExportFilterContext;
  auxiliaryPresentation?: AuxiliaryPresentationContext;
}

/** Shared lazy construction boundary for the four optional Stage contexts. */
export async function prepareStageContexts(
  keys: readonly PlaceableContextKey[],
  contexts: OptionalStageContexts,
  auxiliaryChanged: () => void,
): Promise<void> {
  await Promise.all([
    keys.includes("mediaDate") && !contexts.mediaDate
      ? import("./media-date-context").then(({ MediaDateContext }) => {
          contexts.mediaDate ??= new MediaDateContext();
        })
      : undefined,
    keys.includes("activityFilter") && !contexts.activityFilter
      ? import("./activity/activity-filter-context").then(
          ({ ActivityFilterContext }) => {
            contexts.activityFilter ??= new ActivityFilterContext();
          },
        )
      : undefined,
    keys.includes("exportFilter") && !contexts.exportFilter
      ? import("./export-filter-context").then(({ ExportFilterContext }) => {
          contexts.exportFilter ??= new ExportFilterContext();
        })
      : undefined,
    keys.includes("auxiliaryPresentation") && !contexts.auxiliaryPresentation
      ? import("./auxiliary-presentation-context").then(
          ({ AuxiliaryPresentationContext }) => {
            contexts.auxiliaryPresentation ??= new AuxiliaryPresentationContext(
              auxiliaryChanged,
            );
          },
        )
      : undefined,
  ]);
}
