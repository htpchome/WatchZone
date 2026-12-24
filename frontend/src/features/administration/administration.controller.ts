import type { ReactiveController, ReactiveControllerHost } from "lit";

import {
  requestAdministration,
  type AdministrationSettings,
} from "../../api/administration";
import type { HomeAssistant } from "../../core/home-assistant";

const PRELOAD_STATUS_REFRESH_MS = 5_000;

/** Owns settings requests and ignores replies after navigation or disconnection. */
export class AdministrationController implements ReactiveController {
  public settings?: AdministrationSettings;
  public cameras: readonly string[] = [];
  public logging = false;
  public webrtcCandidateText = "";
  public invalidWebrtcCandidates = false;
  public loading = false;
  public saving = false;
  public failed = false;
  public saved = false;
  public diagnosticsUrl?: string;
  private _hass?: HomeAssistant;
  private _entryId = "";
  private _generation = 0;
  private _statusTimer?: number;
  private _statusRequestGeneration?: number;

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
    this.webrtcCandidateText = "";
    this.invalidWebrtcCandidates = false;
    this.failed = false;
    this.saved = false;
    this.saving = false;
    this.loading = false;
    this._releaseDownload();
    if (hass && entryId) void this.refresh();
  }

  public hostDisconnected(): void {
    this.setPreloadStatusVisible(false);
    this._generation++;
    this._hass = undefined;
    this.settings = undefined;
    this.cameras = [];
    this.webrtcCandidateText = "";
    this.invalidWebrtcCandidates = false;
    this.loading = false;
    this.saving = false;
    this._releaseDownload();
  }

  public setPreloadStatusVisible(visible: boolean): void {
    if (visible && this._statusTimer === undefined) {
      this._statusTimer = window.setInterval(
        () => void this._refreshPreloadStatus(),
        PRELOAD_STATUS_REFRESH_MS,
      );
    } else if (!visible && this._statusTimer !== undefined) {
      window.clearInterval(this._statusTimer);
      this._statusTimer = undefined;
    }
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

  public setWebrtcCandidateText(text: string): void {
    this.webrtcCandidateText = text;
    this.invalidWebrtcCandidates = false;
    this.saved = false;
    this._host.requestUpdate();
  }

  public get webrtcCandidatesChanged(): boolean {
    return (
      JSON.stringify(this._candidateAddresses()) !==
      JSON.stringify(this.settings?.webrtc_candidates ?? [])
    );
  }

  public async saveWebrtcCandidates(): Promise<void> {
    if (!this.webrtcCandidatesChanged) return;
    await this._request(
      { webrtc_candidates: this._candidateAddresses() },
      true,
    );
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

  private _candidateAddresses(): string[] {
    return this.webrtcCandidateText
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  private async _refreshPreloadStatus(): Promise<void> {
    const settings = this.settings;
    const timer = this._statusTimer;
    const generation = this._generation;
    if (
      document.hidden ||
      !this._hass ||
      !settings?.preloaded_cameras.length ||
      this.loading ||
      this.saving ||
      this._statusRequestGeneration === generation
    )
      return;
    this._statusRequestGeneration = generation;
    try {
      const { preload_status } = await requestAdministration(
        this._hass,
        this._entryId,
      );
      if (
        timer !== this._statusTimer ||
        generation !== this._generation ||
        this.settings !== settings ||
        this.loading ||
        this.saving
      )
        return;
      const previous = settings.preload_status;
      if (
        preload_status.length === previous.length &&
        preload_status.every(
          (item, index) =>
            item.entity_id === previous[index].entity_id &&
            item.state === previous[index].state,
        )
      )
        return;
      this.settings = { ...settings, preload_status };
      this._host.requestUpdate();
    } catch {
      // Keep the displayed status until the next successful status read.
    } finally {
      if (this._statusRequestGeneration === generation) {
        this._statusRequestGeneration = undefined;
      }
    }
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
    const syncCandidates = !this.settings || !this.webrtcCandidatesChanged;
    this.loading = !writing;
    this.saving = writing;
    if (update?.webrtc_candidates !== undefined)
      this.invalidWebrtcCandidates = false;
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
      if (syncCandidates || update?.webrtc_candidates !== undefined) {
        this.webrtcCandidateText = result.webrtc_candidates?.join("\n") ?? "";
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
    } catch (error) {
      if (generation !== this._generation) return;
      if (
        update?.webrtc_candidates !== undefined &&
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "invalid_webrtc_candidates"
      ) {
        this.invalidWebrtcCandidates = true;
      } else {
        this.failed = true;
      }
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
