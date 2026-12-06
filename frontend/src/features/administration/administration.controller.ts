import type { ReactiveController, ReactiveControllerHost } from "lit";

import {
  requestAdministration,
  type AdministrationSettings,
} from "../../api/administration";
import type { HomeAssistant } from "../../core/home-assistant";

/** Owns settings requests and ignores replies after navigation or disconnection. */
export class AdministrationController implements ReactiveController {
  public settings?: AdministrationSettings;
  public cameras: readonly string[] = [];
  public logging = false;
  public loading = false;
  public saving = false;
  public failed = false;
  public saved = false;
  public diagnosticsUrl?: string;
  private _hass?: HomeAssistant;
  private _entryId = "";
  private _generation = 0;

  public constructor(private readonly _host: ReactiveControllerHost) {
    _host.addController(this);
  }

  public setContext(hass: HomeAssistant | undefined, entryId: string): void {
    const changed =
      entryId !== this._entryId || hass?.connection !== this._hass?.connection;
    this._hass = hass;
    if (!changed) return;
    this._generation++;
    this._entryId = entryId;
    this.settings = undefined;
    this.cameras = [];
    this.failed = false;
    this.saved = false;
    this.saving = false;
    this.loading = false;
    this._releaseDownload();
    if (hass && entryId) void this.refresh();
  }

  public hostDisconnected(): void {
    this._generation++;
    this._hass = undefined;
    this.settings = undefined;
    this.cameras = [];
    this.loading = false;
    this.saving = false;
    this._releaseDownload();
  }

  public get camerasChanged(): boolean {
    return (
      JSON.stringify(this.cameras) !==
      JSON.stringify(this.settings?.preloaded_cameras ?? [])
    );
  }

  public toggleCamera(entityId: string, selected: boolean): void {
    this.cameras = selected
      ? [...this.cameras, entityId]
      : this.cameras.filter((item) => item !== entityId);
    this.saved = false;
    this._host.requestUpdate();
  }

  public setLogging(enabled: boolean): void {
    this.logging = enabled;
    this.saved = false;
    this._host.requestUpdate();
  }

  public async refresh(diagnostics = false): Promise<void> {
    await this._request({ include_diagnostics: diagnostics }, false);
  }

  public async saveCameras(): Promise<void> {
    if (!this.camerasChanged || this.saving || this.loading) return;
    await this._request({ preloaded_cameras: [...this.cameras] }, true);
  }

  public async saveLogging(): Promise<void> {
    if (
      this.logging === this.settings?.diagnostic_logging ||
      this.saving ||
      this.loading
    )
      return;
    await this._request({ diagnostic_logging: this.logging }, true);
    // The backend applies options through its existing asynchronous listener.
    if (!this.failed) await this.refresh(true);
  }

  private async _request(
    update: Parameters<typeof requestAdministration>[2],
    writing: boolean,
  ): Promise<void> {
    if (!this._hass || !this._entryId || this.loading || this.saving) return;
    const generation = this._generation;
    const syncCameras = !this.settings || !this.camerasChanged;
    const syncLogging =
      !this.settings || this.logging === this.settings.diagnostic_logging;
    this.loading = !writing;
    this.saving = writing;
    this.failed = false;
    this.saved = false;
    this._host.requestUpdate();
    try {
      const result = await requestAdministration(
        this._hass,
        this._entryId,
        update,
      );
      if (generation !== this._generation) return;
      // Refreshes never discard an unsaved selection in the other section.
      if (syncCameras || update?.preloaded_cameras !== undefined) {
        this.cameras = result.preloaded_cameras;
      }
      if (syncLogging || update?.diagnostic_logging !== undefined) {
        this.logging = result.diagnostic_logging;
      }
      this.settings = {
        ...result,
        backend_log: result.backend_log ?? this.settings?.backend_log,
      };
      this.saved = writing;
      if (result.backend_log) {
        this._releaseDownload();
        this.diagnosticsUrl = URL.createObjectURL(
          new Blob(
            [
              JSON.stringify(
                {
                  version: result.version,
                  backend_log: result.backend_log,
                  preload_status: result.preload_status,
                },
                null,
                2,
              ),
            ],
            { type: "application/json" },
          ),
        );
      }
    } catch {
      if (generation === this._generation) this.failed = true;
    } finally {
      if (generation === this._generation) {
        this.loading = false;
        this.saving = false;
        this._host.requestUpdate();
      }
    }
  }

  private _releaseDownload(): void {
    if (this.diagnosticsUrl) URL.revokeObjectURL(this.diagnosticsUrl);
    this.diagnosticsUrl = undefined;
  }
}
