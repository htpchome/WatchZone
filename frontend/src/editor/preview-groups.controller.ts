import type { ReactiveController, ReactiveControllerHost } from "lit";
import { listCameraGroups, type CameraGroup } from "../api/camera-groups";
import type { HomeAssistantApi } from "../core/home-assistant";

/** Owns one bounded editor catalog, never shared-group mutations or card drafts. */
export class PreviewGroupsEditorController implements ReactiveController {
  public groups: readonly CameraGroup[] = [];
  public loading = false;
  public failed = false;
  private _api?: HomeAssistantApi;
  private _entityIds: readonly string[] = [];
  private _key = "";
  private _active = false;
  private _attempted = false;
  private _connected = false;
  private _generation = 0;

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
    this.loading = false;
    this._attempted = false;
  }
  public configure(
    api: HomeAssistantApi | undefined,
    entityIds: readonly string[],
    active: boolean,
  ): void {
    const key = JSON.stringify(entityIds);
    if (this._api?.identity !== api?.identity || this._key !== key) {
      this._generation++;
      this._api = api;
      this._entityIds = entityIds;
      this._key = key;
      this.groups = [];
      this.loading = false;
      this.failed = false;
      this._attempted = false;
    }
    const becameActive = !this._active && active;
    this._active = active;
    if (!active && this.loading) {
      this._generation++;
      this.loading = false;
      this._attempted = false;
    }
    if (this._connected && active && api && (!this._attempted || becameActive))
      void this._load();
  }
  public retry(): void {
    if (!this.loading && this._active && this._connected && this._api)
      void this._load();
  }
  private async _load(): Promise<void> {
    const api = this._api;
    if (!api) return;
    const generation = ++this._generation;
    this._attempted = true;
    this.loading = true;
    this.failed = false;
    this._host.requestUpdate();
    try {
      const result = await listCameraGroups(api, this._entityIds);
      if (generation !== this._generation || !this._connected || !this._active)
        return;
      this.groups = result.groups;
    } catch {
      if (generation !== this._generation || !this._connected || !this._active)
        return;
      this.failed = true;
      this._onError();
    } finally {
      if (generation === this._generation) {
        this.loading = false;
        this._host.requestUpdate();
      }
    }
  }
}
