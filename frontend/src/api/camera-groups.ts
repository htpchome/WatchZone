import { INTEGRATION_ID } from "../core/constants";
import type {
  HomeAssistantApi,
  HomeAssistantConnection,
} from "../core/home-assistant";

export interface CameraGroup {
  readonly id: string;
  readonly name: string;
  readonly source: "custom" | "provider";
  readonly scope_id?: string;
  readonly scope_name?: string;
  readonly entity_ids: readonly string[];
  readonly unmapped_count: number;
  readonly can_edit: boolean;
}

export interface CameraGroupScope {
  readonly id: string;
  readonly name: string;
  readonly entity_id: string;
  readonly entity_ids: readonly string[];
  readonly can_manage: boolean;
  readonly available?: boolean;
}

export interface CameraGroupListResult {
  readonly revision: number;
  readonly can_manage: boolean;
  readonly groups: readonly CameraGroup[];
  readonly scopes: readonly CameraGroupScope[];
}

export interface SaveCameraGroupRequest {
  readonly revision: number;
  readonly id?: string;
  readonly scope_id?: string;
  readonly name: string;
  readonly entity_ids: readonly string[];
}

export interface CameraGroupMutationResult {
  readonly revision: number;
  readonly id?: string;
}

// A successful shared-data write invalidates active readers in this HA realm.
// Listeners own their lifecycle; this holds no card, timer or media session.
const readers = new WeakMap<HomeAssistantConnection, Set<() => void>>();

export function subscribeCameraGroupChanges(
  api: HomeAssistantApi,
  listener: () => void,
): () => void {
  let listeners = readers.get(api.identity);
  if (!listeners) {
    listeners = new Set();
    readers.set(api.identity, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) readers.delete(api.identity);
  };
}

export async function listCameraGroups(
  api: HomeAssistantApi,
  entityIds: readonly string[],
  allCameras = false,
): Promise<CameraGroupListResult> {
  const result = await api.callWS<CameraGroupListResult>({
    type: `${INTEGRATION_ID}/camera_groups/list`,
    entity_ids: entityIds,
    ...(allCameras ? { all_cameras: true } : {}),
  });
  if (
    !Number.isSafeInteger(result.revision) ||
    typeof result.can_manage !== "boolean" ||
    !Array.isArray(result.groups) ||
    !Array.isArray(result.scopes)
  )
    throw new Error("Camera group listing returned invalid data.");
  return result;
}

async function mutate(
  api: HomeAssistantApi,
  action: "save" | "delete" | "reorder",
  values: Readonly<Record<string, unknown>>,
): Promise<CameraGroupMutationResult> {
  const result = await api.callWS<CameraGroupMutationResult>({
    ...values,
    type: `${INTEGRATION_ID}/camera_groups/${action}`,
  });
  for (const listener of readers.get(api.identity) ?? [])
    queueMicrotask(listener);
  return result;
}

export function saveCameraGroup(
  api: HomeAssistantApi,
  request: SaveCameraGroupRequest,
): Promise<CameraGroupMutationResult> {
  const { id, ...values } = request;
  return mutate(api, "save", { ...values, ...(id ? { group_id: id } : {}) });
}

export function deleteCameraGroup(
  api: HomeAssistantApi,
  revision: number,
  id: string,
): Promise<CameraGroupMutationResult> {
  return mutate(api, "delete", { revision, group_id: id });
}

export function reorderCameraGroups(
  api: HomeAssistantApi,
  revision: number,
  groupIds: readonly string[],
): Promise<CameraGroupMutationResult> {
  return mutate(api, "reorder", { revision, group_ids: groupIds });
}
