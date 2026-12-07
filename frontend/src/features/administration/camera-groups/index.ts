export type { CameraGroupsPanel } from "./panel";

let definitionPromise: Promise<void> | undefined;

/** Keep the shared sorter and the group editor as independent lazy entries. */
export function ensureCameraGroupsPanel(): Promise<void> {
  return (definitionPromise ??= Promise.all([
    import("../../../ui/sortable-list"),
    import("../../../ui/toast/region"),
    import("./panel"),
  ])
    .then(() => undefined)
    .catch((error: unknown) => {
      definitionPromise = undefined;
      throw error;
    }));
}
