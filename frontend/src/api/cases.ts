import type { HomeAssistantApi } from "../core/home-assistant";

export interface CaseScope {
  readonly entity_id: string;
  readonly id: string;
  readonly name: string;
}

export interface ExportCase {
  readonly created_time: number;
  readonly description: string | null;
  readonly download_path: string;
  readonly entity_id: string;
  readonly id: string;
  readonly name: string;
  readonly scope_id: string;
  readonly scope_name: string;
  readonly updated_time: number;
}

export interface CasesWindow {
  readonly items: readonly ExportCase[];
  readonly scopes: readonly CaseScope[];
}

export async function listCases(
  api: HomeAssistantApi,
  entityIds: readonly string[],
): Promise<CasesWindow> {
  const result = await api.callWS<CasesWindow>({
    type: "camera_optics/cases/list",
    entity_ids: entityIds,
  });
  if (!Array.isArray(result.items) || !Array.isArray(result.scopes)) {
    throw new Error("Case listing returned invalid data.");
  }
  return result;
}

export async function createCase(
  api: HomeAssistantApi,
  entityId: string,
  name: string,
  description?: string,
): Promise<ExportCase> {
  const result = await api.callWS<{ readonly item: ExportCase }>({
    type: "camera_optics/cases/create",
    entity_id: entityId,
    name,
    description: description || null,
  });
  return result.item;
}

export async function updateCase(
  api: HomeAssistantApi,
  item: ExportCase,
  name: string,
  description: string,
): Promise<ExportCase> {
  const result = await api.callWS<{ readonly item: ExportCase }>({
    type: "camera_optics/cases/update",
    entity_id: item.entity_id,
    case_id: item.id,
    name,
    description: description || null,
  });
  return result.item;
}

export async function deleteCase(
  api: HomeAssistantApi,
  item: ExportCase,
): Promise<void> {
  await api.callWS({
    type: "camera_optics/cases/delete",
    entity_id: item.entity_id,
    case_id: item.id,
  });
}
