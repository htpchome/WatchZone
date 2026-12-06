import type { ReactiveController, ReactiveControllerHost } from "lit";

import { listCases, type CaseScope, type ExportCase } from "../../../api/cases";
import { listExports, type ExportItem } from "../../../api/exports";
import { EXPORTS_CHANGED_EVENT } from "../../../core/constants";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  isExportJob,
  isExportStalled,
  subscribeExportJobs,
  type ExportJob,
  type ExportLibraryItem,
} from "../../../features/exports";
import type {
  CameraSelectionContext,
  CameraSelectionItem,
} from "../../camera-selection-context";
import type {
  ExportFilterContext,
  ExportFilterState,
  ExportSortDirection,
} from "../../export-filter-context";

const POLL_INTERVAL_MS = 3_000;

interface ExportsControllerConfig {
  readonly api?: HomeAssistantApi;
  readonly cameraSelection?: CameraSelectionContext;
  readonly exportFilter?: ExportFilterContext;
  readonly placeableId: string;
  readonly targetModuleId: string;
}

/** Owns mixed-camera export loading, processing refresh, and camera filtering. */
export class ExportsController implements ReactiveController {
  public cases: readonly ExportCase[] = [];
  public caseScopes: readonly CaseScope[] = [];
  public items: readonly ExportItem[] = [];
  public loading = false;
  public selectedEntityIds: readonly string[] = [];
  public sortDirection: ExportSortDirection = "descending";

  private _cameras: readonly CameraSelectionItem[] = [];
  private _connected = false;
  private _casesGeneration = 0;
  private _casesRequest?: {
    readonly api: HomeAssistantApi;
    readonly entityKey: string;
    readonly generation: number;
  };
  private readonly _deletedKeys = new Set<string>();
  private _generation = 0;
  private _jobs: readonly ExportJob[] = [];
  private _jobsApi?: HomeAssistantApi;
  private _jobsUnsubscribe?: () => void;
  private _lastApi?: HomeAssistantApi;
  private _lastEntityKey = "";
  private _lastFilter?: ExportFilterContext;
  private _lastPlaceableId = "";
  private _lastSelection?: CameraSelectionContext;
  private _lastTargetModuleId = "";
  private _pollTimer?: number;
  private _refreshAfterLoad = false;
  private _unsubscribeFilter?: () => void;
  private _unsubscribeSelection?: () => void;

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _config: () => ExportsControllerConfig,
    private readonly _onError: () => void,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    const generation = this._generation;
    this._connected = true;
    this._refreshAfterLoad = true;
    this._lastFilter = undefined;
    this._lastPlaceableId = "";
    this._lastSelection = undefined;
    this._lastTargetModuleId = "";
    window.addEventListener(EXPORTS_CHANGED_EVENT, this._exportsChanged);
    this._syncJobs(this._config().api);
    this._sync();
    // A retained library still reconciles on entry when its source is unchanged.
    if (generation === this._generation) void this._load();
  }

  public hostDisconnected(): void {
    this._connected = false;
    window.removeEventListener(EXPORTS_CHANGED_EVENT, this._exportsChanged);
    this._jobsUnsubscribe?.();
    this._jobsUnsubscribe = undefined;
    this._jobsApi = undefined;
    this._jobs = [];
    this._generation += 1;
    this._casesGeneration += 1;
    this._casesRequest = undefined;
    this._clearTimer();
    this._unsubscribeFilter?.();
    this._unsubscribeSelection?.();
    this._unsubscribeFilter = undefined;
    this._unsubscribeSelection = undefined;
    const { exportFilter, placeableId } = this._config();
    if (exportFilter && placeableId) exportFilter.clear(placeableId, this);
  }

  public hostUpdate(): void {
    this._sync();
  }

  public filteredItems(): readonly ExportLibraryItem[] {
    let items = this._libraryItems();
    if (this.selectedEntityIds.length > 0) {
      const selected = new Set(this.selectedEntityIds);
      items = items.filter((item) =>
        selected.has(isExportJob(item) ? item.entityId : item.entity_id),
      );
    }
    const direction = this.sortDirection === "ascending" ? 1 : -1;
    return [...items].sort(
      (left, right) =>
        direction * (exportCreatedTime(left) - exportCreatedTime(right)),
    );
  }

  public cameraLabel(entityId: string, fallback: string): string {
    return (
      this._cameras.find((camera) => camera.entityId === entityId)?.label ??
      fallback
    );
  }

  public refresh(): void {
    void this._load();
  }

  private readonly _exportsChanged = (): void => {
    this._refreshAfterLoad = true;
    this.refresh();
  };

  public renameItem(entityId: string, id: string, name: string): void {
    this.items = this.items.map((item) =>
      item.entity_id === entityId && item.id === id ? { ...item, name } : item,
    );
    const { exportFilter, placeableId } = this._config();
    this._publishFacets(exportFilter, placeableId);
    this._host.requestUpdate();
  }

  public removeItem(entityId: string, id: string): void {
    const key = exportKey(entityId, id);
    this._deletedKeys.add(key);
    this.items = this.items.filter(
      (item) => exportKey(item.entity_id, item.id) !== key,
    );
    const { exportFilter, placeableId } = this._config();
    this._publishFacets(exportFilter, placeableId);
    this._host.requestUpdate();
  }

  public assignCase(entityId: string, id: string, caseId: string | null): void {
    this.items = this.items.map((item) =>
      item.entity_id === entityId && item.id === id
        ? { ...item, case_id: caseId }
        : item,
    );
    this._host.requestUpdate();
  }

  public addCase(item: ExportCase): void {
    this._generation += 1;
    this._casesGeneration += 1;
    this.loading = false;
    this.cases = [
      item,
      ...this.cases.filter(
        (value) => value.id !== item.id || value.scope_id !== item.scope_id,
      ),
    ];
    this._host.requestUpdate();
  }

  public removeCase(item: ExportCase): void {
    this._generation += 1;
    this._casesGeneration += 1;
    this.loading = false;
    this.cases = this.cases.filter(
      (value) => value.id !== item.id || value.scope_id !== item.scope_id,
    );
    this.items = this.items.map((value) =>
      value.case_id === item.id && value.case_scope_id === item.scope_id
        ? { ...value, case_id: null }
        : value,
    );
    this._host.requestUpdate();
  }

  private _sync(): void {
    if (!this._connected) return;
    const config = this._config();
    this._syncJobs(config.api);
    if (
      config.cameraSelection !== this._lastSelection ||
      config.targetModuleId !== this._lastTargetModuleId
    ) {
      this._unsubscribeSelection?.();
      this._lastSelection = config.cameraSelection;
      this._lastTargetModuleId = config.targetModuleId;
      this._cameras = [];
      if (config.cameraSelection && config.targetModuleId) {
        this._unsubscribeSelection = config.cameraSelection.subscribe(
          config.targetModuleId,
          ({ items }) => {
            const metadataChanged =
              items.length !== this._cameras.length ||
              items.some(
                (item, index) =>
                  item.entityId !== this._cameras[index]?.entityId ||
                  item.label !== this._cameras[index]?.label,
              );
            this._cameras = items;
            if (!this._syncSource() && metadataChanged) {
              const { exportFilter, placeableId } = this._config();
              this._publishFacets(exportFilter, placeableId);
              this._host.requestUpdate();
            }
          },
        );
      }
    }
    if (
      config.exportFilter !== this._lastFilter ||
      config.placeableId !== this._lastPlaceableId
    ) {
      this._unsubscribeFilter?.();
      this._lastFilter = config.exportFilter;
      this._lastPlaceableId = config.placeableId;
      this.selectedEntityIds = [];
      this.sortDirection = "descending";
      if (config.exportFilter && config.placeableId) {
        this._unsubscribeFilter = config.exportFilter.subscribe(
          config.placeableId,
          (state) => this._filterChanged(state),
        );
      }
    }
    this._syncSource();
  }

  private _syncSource(): boolean {
    const config = this._config();
    const entityKey = this._cameras
      .map(({ entityId }) => entityId)
      .sort()
      .join("\n");
    if (config.api !== this._lastApi || entityKey !== this._lastEntityKey) {
      this.items = [];
      this.cases = [];
      this.caseScopes = [];
      this._lastApi = config.api;
      this._lastEntityKey = entityKey;
      void this._load();
      return true;
    }
    return false;
  }

  private _syncJobs(api: HomeAssistantApi | undefined): void {
    if (api === this._jobsApi) return;
    this._jobsUnsubscribe?.();
    this._jobsUnsubscribe = undefined;
    this._jobsApi = api;
    this._jobs = [];
    if (!api || !this._connected) return;
    this._jobsUnsubscribe = subscribeExportJobs(api, (jobs) => {
      this._jobs = jobs;
      const completed = jobs.some(
        (job) => job.status === "success" && job.completedItem,
      );
      if (completed) {
        this._refreshAfterLoad = true;
        this.refresh();
      }
      const { exportFilter, placeableId } = this._config();
      this._publishFacets(exportFilter, placeableId);
      this._host.requestUpdate();
    });
  }

  private _libraryItems(): readonly ExportLibraryItem[] {
    const activeExportIds = new Set(
      this._jobs
        .filter((job) => job.status !== "success")
        .map((job) => job.exportId)
        .filter((id): id is string => Boolean(id)),
    );
    const completed = this._jobs.flatMap((job) =>
      job.status === "success" && job.completedItem ? [job.completedItem] : [],
    );
    const providerItems = this.items.filter(
      (item) => !activeExportIds.has(item.id),
    );
    const drafts = this._jobs.filter((job) => job.status !== "success");
    const merged = new Map<string, ExportLibraryItem>();
    for (const item of providerItems) {
      merged.set(`${item.entity_id}:${item.id}`, item);
    }
    for (const item of completed) {
      const key = `${item.entity_id}:${item.id}`;
      if (!merged.has(key)) merged.set(key, item);
    }
    for (const job of drafts) merged.set(job.requestId, job);
    return [...merged.values()].sort(
      (left, right) =>
        (isExportJob(right) ? right.createdTime : right.created_time) -
        (isExportJob(left) ? left.createdTime : left.created_time),
    );
  }

  private _filterChanged(state: ExportFilterState): void {
    this.selectedEntityIds = state.selectedEntityIds;
    this.sortDirection = state.sortDirection;
    this._host.requestUpdate();
  }

  private async _load(): Promise<void> {
    const { api, exportFilter, placeableId } = this._config();
    const entityIds = this._cameras.map(({ entityId }) => entityId);
    const generation = ++this._generation;
    this._clearTimer();
    if (!api || entityIds.length === 0) {
      this._casesGeneration += 1;
      this._casesRequest = undefined;
      this.cases = [];
      this.caseScopes = [];
      this.items = [];
      this.loading = false;
      this._publishFacets(exportFilter, placeableId);
      this._clearTimer();
      this._host.requestUpdate();
      return;
    }
    this.loading = true;
    this._host.requestUpdate();
    void this._loadCases(api, entityIds);
    try {
      const items = await listExports(api, entityIds);
      if (!this._connected || generation !== this._generation) return;
      const providerKeys = new Set(
        items.map((item) => exportKey(item.entity_id, item.id)),
      );
      for (const key of this._deletedKeys) {
        if (!providerKeys.has(key)) this._deletedKeys.delete(key);
      }
      this.items = items.filter(
        (item) => !this._deletedKeys.has(exportKey(item.entity_id, item.id)),
      );
      this.loading = false;
      this._publishFacets(exportFilter, placeableId);
      const refreshAfterLoad = this._refreshAfterLoad;
      this._refreshAfterLoad = false;
      const activeJobExportIds = new Set(
        this._jobs
          .filter(
            (job) => job.status === "submitting" || job.status === "processing",
          )
          .map(({ exportId }) => exportId)
          .filter((id): id is string => Boolean(id)),
      );
      const untrackedProcessing = items.some(
        (item) =>
          item.in_progress &&
          !isExportStalled(item) &&
          !activeJobExportIds.has(item.id),
      );
      this._schedulePoll(refreshAfterLoad || untrackedProcessing);
      this._host.requestUpdate();
    } catch {
      if (!this._connected || generation !== this._generation) return;
      this.loading = false;
      this._clearTimer();
      this._onError();
      this._host.requestUpdate();
    }
  }

  private async _loadCases(
    api: HomeAssistantApi,
    entityIds: readonly string[],
  ): Promise<void> {
    const entityKey = [...entityIds].sort().join("\n");
    if (
      this._casesRequest?.api === api &&
      this._casesRequest.entityKey === entityKey &&
      this._casesRequest.generation === this._casesGeneration
    )
      return;
    const request = { api, entityKey, generation: ++this._casesGeneration };
    this._casesRequest = request;
    try {
      const casesWindow = await listCases(api, entityIds);
      if (!this._connected || request.generation !== this._casesGeneration)
        return;
      this.cases = casesWindow.items;
      this.caseScopes = casesWindow.scopes;
      this._host.requestUpdate();
    } catch {
      if (!this._connected || request.generation !== this._casesGeneration)
        return;
      // Cases are optional; their discovery must not block the export library.
      this.cases = [];
      this.caseScopes = [];
      this._host.requestUpdate();
    } finally {
      if (this._casesRequest === request) this._casesRequest = undefined;
    }
  }

  private _publishFacets(
    filter: ExportFilterContext | undefined,
    placeableId: string,
  ): void {
    if (!filter || !placeableId) return;
    const withExports = new Set(
      this._libraryItems().map((item) =>
        isExportJob(item) ? item.entityId : item.entity_id,
      ),
    );
    filter.publish(
      placeableId,
      this,
      this._cameras.filter(({ entityId }) => withExports.has(entityId)),
    );
  }

  private _schedulePoll(required: boolean): void {
    this._clearTimer();
    if (!required || !this._connected) return;
    this._pollTimer = window.setTimeout(() => this.refresh(), POLL_INTERVAL_MS);
  }

  private _clearTimer(): void {
    if (this._pollTimer === undefined) return;
    window.clearTimeout(this._pollTimer);
    this._pollTimer = undefined;
  }
}

function exportKey(entityId: string, id: string): string {
  return `${entityId}\n${id}`;
}

function exportCreatedTime(item: ExportLibraryItem): number {
  return isExportJob(item) ? item.createdTime : item.created_time;
}
