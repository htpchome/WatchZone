import {
  html,
  type ReactiveController,
  type ReactiveControllerHost,
} from "lit";

import {
  listLiveSources,
  resolveLiveSource,
  type LiveSourceOption,
} from "../api/live-source";
import type { PtzCapability } from "../api/ptz";
import {
  createDefaultCameraConfig,
  type CameraConfig,
  type LiveConnectionType,
} from "../core/config";
import type { HomeAssistantApi } from "../core/home-assistant";
import { PtzSourceResolver } from "../providers/ptz-source-resolver";
import { TalkSourceResolver } from "../providers/talk-source-resolver";

type CameraLens = "main" | "secondary";
type FrigateDefaults = Pick<
  CameraConfig,
  "connection" | "ptz_enabled" | "two_way_talk_enabled"
>;

export interface FrigateImportProgress {
  readonly completed: number;
  readonly total: number;
}

/** Owns cancellable capability probes for the camera currently edited. */
export class CameraCapabilityController implements ReactiveController {
  public talk?: boolean;
  public talkPending = false;
  public ptz?: PtzCapability;
  public ptzPending = false;
  public frigateAvailable = false;
  public frigatePending = false;
  public frigateStreams: readonly LiveSourceOption[] = [];
  public frigateCameras?: readonly string[];
  public frigateImportProgress?: FrigateImportProgress;
  private _catalog?: Promise<readonly string[] | undefined>;
  private _catalogConnection?: HomeAssistantApi["identity"];
  private readonly _defaults = new Map<CameraLens, object>();

  private _talkGeneration = 0;
  private _ptzGeneration = 0;
  private _frigateGeneration = 0;
  private readonly _talkResolver = new TalkSourceResolver();
  private readonly _ptzResolver = new PtzSourceResolver();

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _api: () => HomeAssistantApi | undefined,
  ) {
    _host.addController(this);
  }

  public hostDisconnected(): void {
    this.reset();
    this._catalog = undefined;
    this._catalogConnection = undefined;
    this.frigateCameras = undefined;
  }

  public loadFrigateCameras(): Promise<readonly string[] | undefined> {
    const api = this._api();
    if (!api) return Promise.resolve(undefined);
    if (this._catalog && this._catalogConnection === api.identity) {
      return this._catalog;
    }
    this._catalogConnection = api.identity;
    this.frigateCameras = undefined;
    const request = Promise.resolve()
      .then(() =>
        api.callWS<{ entities: readonly { ei: string; pl: string }[] }>({
          // Older HA releases accept only the command type.
          type: "config/entity_registry/list_for_display",
        }),
      )
      .then(({ entities }) =>
        entities
          .filter(({ ei, pl }) => pl === "frigate" && ei.startsWith("camera."))
          .map(({ ei }) => ei)
          .sort(),
      )
      .catch(() => undefined)
      .then((cameras) => {
        if (this._catalog === request) {
          this.frigateCameras = cameras;
          this._host.requestUpdate();
        }
        return cameras;
      });
    return (this._catalog = request);
  }

  public get defaultsPending(): boolean {
    return this._defaults.size > 0;
  }

  public cancelDefaults(lens: CameraLens): void {
    this._defaults.delete(lens);
  }

  public async initializeCamera(
    lens: CameraLens,
    entityId: string,
    apply: (defaults?: Partial<FrigateDefaults>) => void,
  ): Promise<void> {
    const job = {};
    this._defaults.set(lens, job);
    this._host.requestUpdate();
    const api = this._validApi(entityId);
    try {
      const cameras = api ? await this.loadFrigateCameras() : undefined;
      if (this._defaults.get(lens) !== job) return;
      const defaults: Partial<FrigateDefaults> | undefined =
        api && cameras?.includes(entityId)
          ? lens === "main"
            ? await this._frigateDefaults(api, entityId)
            : { connection: "frigate_go2rtc" }
          : undefined;
      if (
        this._defaults.get(lens) === job &&
        (!api || api.identity === this._api()?.identity)
      )
        apply(defaults);
    } finally {
      if (this._defaults.get(lens) === job) {
        this._defaults.delete(lens);
        this._host.requestUpdate();
      }
    }
  }

  public async buildFrigateCameras(
    entityIds: readonly string[],
  ): Promise<readonly CameraConfig[]> {
    const api = this._api();
    const catalog = this._catalog;
    if (!api || !entityIds.length || this.frigateImportProgress) return [];
    const total = entityIds.length;
    let completed = 0;
    this.frigateImportProgress = { completed, total };
    this._host.requestUpdate();
    const cameras: CameraConfig[] = [];
    try {
      for (let index = 0; index < entityIds.length; index += 3) {
        if (this._catalog !== catalog || this._api()?.identity !== api.identity)
          return [];
        const batch = await Promise.all(
          entityIds.slice(index, index + 3).map(async (entityId) => {
            const defaults = await this._frigateDefaults(api, entityId);
            this.frigateImportProgress = { completed: ++completed, total };
            this._host.requestUpdate();
            return { ...createDefaultCameraConfig(entityId), ...defaults };
          }),
        );
        cameras.push(...batch);
      }
      return this._catalog === catalog && this._api()?.identity === api.identity
        ? cameras
        : [];
    } finally {
      this.frigateImportProgress = undefined;
      this._host.requestUpdate();
    }
  }

  private async _frigateDefaults(
    api: HomeAssistantApi,
    entityId: string,
  ): Promise<FrigateDefaults> {
    const connection = "frigate_go2rtc";
    const [talk, ptz] = await Promise.all([
      this._talkResolver.supports(api, connection, entityId).catch(() => false),
      this._ptzResolver
        .capability(api, connection, entityId)
        .catch(() => undefined),
    ]);
    return {
      connection,
      ptz_enabled: ptz?.supported === true,
      two_way_talk_enabled: talk,
    };
  }

  public check(entityId: string, connection: LiveConnectionType): void {
    this.checkConnection(entityId);
    this.checkTalk(entityId, connection);
    this.checkPtz(entityId, connection);
  }

  public renderStreamSelector(
    hass: unknown,
    value: string | undefined,
    labels: readonly [field: string, main: string, help: string],
    onChange: unknown,
  ) {
    const options = [
      { label: labels[1], value: "" },
      ...this.frigateStreams.map(({ key, label }) => ({ label, value: key })),
    ];
    return html`<ha-selector
        label=${labels[0]}
        .hass=${hass}
        .selector=${{ select: { mode: "dropdown", options } }}
        .value=${value ?? ""}
        .disabled=${this.frigatePending}
        @value-changed=${onChange}
      ></ha-selector>
      <small class="capability-status">${labels[2]}</small>`;
  }

  public checkTalk(entityId: string, connection: LiveConnectionType): void {
    const generation = ++this._talkGeneration;
    this.talk = undefined;
    const api = this._validApi(entityId);
    if (!api) {
      this.talkPending = false;
      this._host.requestUpdate();
      return;
    }
    this.talkPending = true;
    this._host.requestUpdate();
    void this._talkResolver
      .supports(api, connection, entityId)
      .catch(() => false)
      .then((supported) => {
        if (generation !== this._talkGeneration) return;
        this.talk = supported;
        this.talkPending = false;
        this._host.requestUpdate();
      });
  }

  public checkPtz(entityId: string, connection: LiveConnectionType): void {
    const generation = ++this._ptzGeneration;
    this.ptz = undefined;
    const api = this._validApi(entityId);
    if (!api) {
      this.ptzPending = false;
      this._host.requestUpdate();
      return;
    }
    this.ptzPending = true;
    this._host.requestUpdate();
    void this._ptzResolver
      .capability(api, connection, entityId)
      .catch(() => undefined)
      .then((capability) => {
        if (generation !== this._ptzGeneration) return;
        this.ptz = capability;
        this.ptzPending = false;
        this._host.requestUpdate();
      });
  }

  public checkConnection(entityId: string): void {
    const generation = ++this._frigateGeneration;
    this.frigateAvailable = false;
    this.frigateStreams = [];
    const api = this._validApi(entityId);
    if (!api) {
      this.frigatePending = false;
      this._host.requestUpdate();
      return;
    }
    this.frigatePending = true;
    this._host.requestUpdate();
    void resolveLiveSource(api, "frigate_go2rtc", entityId)
      .then(() =>
        listLiveSources(api, "frigate_go2rtc", entityId).catch(() => []),
      )
      .then((streams) => ({ available: true, streams }))
      .catch(() => ({ available: false, streams: [] }))
      .then(({ available, streams }) => {
        if (generation !== this._frigateGeneration) return;
        this.frigateAvailable = available;
        this.frigateStreams = Array.isArray(streams) ? streams : [];
        this.frigatePending = false;
        this._host.requestUpdate();
      });
  }

  public reset(): void {
    this._defaults.clear();
    this._talkGeneration += 1;
    this._ptzGeneration += 1;
    this._frigateGeneration += 1;
    this.talk = undefined;
    this.talkPending = false;
    this.ptz = undefined;
    this.ptzPending = false;
    this.frigateAvailable = false;
    this.frigatePending = false;
    this.frigateStreams = [];
  }

  private _validApi(entityId: string): HomeAssistantApi | undefined {
    return entityId.startsWith("camera.") ? this._api() : undefined;
  }
}
