import type { HomeAssistantApi } from "../core/home-assistant";

export interface ExportItem {
  readonly camera: string;
  readonly case_id: string | null;
  readonly case_scope_id: string | null;
  readonly created_time: number;
  readonly download_path: string;
  readonly entity_id: string;
  readonly id: string;
  readonly in_progress: boolean;
  readonly name: string;
  readonly provider_name: string;
  readonly revision: string;
  readonly thumbnail_path: string | null;
  readonly video_path: string;
}

export interface ExportJobProgress {
  readonly error_message: string | null;
  readonly id: string;
  readonly progress_percent: number;
  readonly state: "completed" | "failed" | "queued" | "running";
}

interface ExportJobStatusResult {
  readonly job: ExportJobProgress | null;
  readonly supported: boolean;
}

interface ExportWindow {
  readonly items: readonly ExportItem[];
}

export interface ExportRange {
  readonly end_time: number;
  readonly entity_id: string;
  readonly start_time: number;
}

export async function prepareExport(
  api: HomeAssistantApi,
  range: ExportRange,
): Promise<string> {
  const result = await api.callWS<{ readonly name: string }>({
    type: "camera_optics/exports/prepare",
    ...range,
  });
  return result.name;
}

export async function createExport(
  api: HomeAssistantApi,
  range: ExportRange,
  name: string,
): Promise<string> {
  const result = await api.callWS<{ readonly export_id: string }>({
    type: "camera_optics/exports/create",
    ...range,
    name,
  });
  if (!result.export_id) throw new Error("Export creation returned no ID.");
  return result.export_id;
}

export async function listExports(
  api: HomeAssistantApi,
  entityIds: readonly string[],
): Promise<readonly ExportItem[]> {
  const result = await api.callWS<ExportWindow>({
    type: "camera_optics/exports/list",
    entity_ids: entityIds,
  });
  return result.items;
}

export async function renameExport(
  api: HomeAssistantApi,
  item: Pick<ExportItem, "entity_id" | "id">,
  name: string,
): Promise<void> {
  await api.callWS({
    type: "camera_optics/exports/rename",
    entity_id: item.entity_id,
    export_id: item.id,
    name,
  });
}

export async function deleteExport(
  api: HomeAssistantApi,
  item: Pick<ExportItem, "entity_id" | "id">,
): Promise<void> {
  await api.callWS({
    type: "camera_optics/exports/delete",
    entity_id: item.entity_id,
    export_id: item.id,
  });
}

export async function assignExportToCase(
  api: HomeAssistantApi,
  item: Pick<ExportItem, "entity_id" | "id">,
  caseId: string | null,
): Promise<void> {
  await api.callWS({
    type: "camera_optics/exports/assign_case",
    entity_id: item.entity_id,
    export_id: item.id,
    case_id: caseId,
  });
}

export async function getExportJobStatus(
  api: HomeAssistantApi,
  item: Pick<ExportItem, "entity_id" | "id">,
): Promise<ExportJobStatusResult> {
  try {
    const result = await api.callWS<ExportJobStatusResult>({
      type: "camera_optics/exports/job_status",
      entity_id: item.entity_id,
      export_id: item.id,
    });
    if (typeof result?.supported === "boolean") return result;
  } catch {
    // Older CameraOptics backends and transient provider failures safely use
    // the existing library-reconciliation path without repeating a mutation.
  }
  return { supported: false, job: null };
}
