import type { ReactiveController, ReactiveControllerHost } from "lit";
import { listCameraGroups, type CameraGroup } from "../../../api/camera-groups";
import type { CameraConfig } from "../../../core/config";
import type { HomeAssistantApi } from "../../../core/home-assistant";

/** Visible group discovery and selection; provider/storage work stays backend-owned. */
export class PreviewGroupsController implements ReactiveController {
  public groups: readonly CameraGroup[] = [];
  public selectedId = "";
  private _api?: HomeAssistantApi;
  private _entityIds: readonly string[] = [];
  private _allowedIds: readonly string[] | null = null;
  private _key = "";
  private _generation = 0;
  private _configured = false;
  private _connected = false;

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _onError: () => void,
  ) {
    _host.addController(this);
  }

  public hostConnected(): void {
    this._connected = true;
  }

  public hostDisconnected(): void {
    this._connected = false;
    this._generation++;
    this._configured = false;
  }

  public configure(
    api: HomeAssistantApi | undefined,
    entityIds: readonly string[],
    allowedIds: readonly string[] | null = null,
  ): void {
    const key = JSON.stringify([entityIds, allowedIds]);
    if (
      this._api?.identity === api?.identity &&
      this._key === key &&
      this._configured
    )
      return;
    this._generation++;
    this._configured = false;
    if (this._api?.identity !== api?.identity) {
      this.groups = [];
      this.selectedId = "";
    }
    this._api = api;
    this._entityIds = entityIds;
    this._allowedIds = allowedIds;
    this._setGroups(this.groups);
    this._key = key;
    if (!this._connected || !api || allowedIds?.length === 0) {
      this.groups = [];
      this.selectedId = "";
      return;
    }
    this._configured = true;
    void this.refresh();
  }

  public async refresh(): Promise<void> {
    const api = this._api;
    if (!api || !this._connected || this._allowedIds?.length === 0) return;
    const generation = ++this._generation;
    try {
      const result = await listCameraGroups(api, this._entityIds);
      if (!this._connected || generation !== this._generation) return;
      this._setGroups(result.groups);
      this._host.requestUpdate();
    } catch {
      if (!this._connected || generation !== this._generation) return;
      this._onError();
    }
  }

  private _setGroups(groups: readonly CameraGroup[]): void {
    const configured = new Set(this._entityIds);
    const allowed = this._allowedIds ? new Set(this._allowedIds) : undefined;
    this.groups = groups.filter(
      (group) =>
        (!allowed || allowed.has(group.id)) &&
        group.entity_ids.some((id) => configured.has(id)),
    );
    if (!this.groups.some(({ id }) => id === this.selectedId))
      this.selectedId = "";
  }

  public select(id: string): void {
    if (id && !this.groups.some((group) => group.id === id)) return;
    this.selectedId = id;
    this._host.requestUpdate();
  }

  public get selected(): CameraGroup | undefined {
    return this.groups.find(({ id }) => id === this.selectedId);
  }

  public filter(cameras: readonly CameraConfig[]): readonly CameraConfig[] {
    const selected = this.selected;
    if (!selected) return cameras;
    const configured = new Map(
      cameras.map((camera) => [camera.entity_id, camera]),
    );
    return selected.entity_ids.flatMap((id) => {
      const camera = configured.get(id);
      return camera ? [camera] : [];
    });
  }
}
