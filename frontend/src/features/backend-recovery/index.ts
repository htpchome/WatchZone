import { APP_NAME, INTEGRATION_ID } from "../../core/constants";
import type {
  HomeAssistantApi,
  HomeAssistantConnection,
  HomeAssistantMessage,
  HomeAssistantSubscriptionOptions,
  HomeAssistantUnsubscribe,
} from "../../core/home-assistant";

export type BackendRecoveryKind =
  "starting" | "incompatible_settings" | "load_failed";

export interface BackendAvailabilityIncident {
  readonly backendVersion?: string;
  readonly checking: boolean;
  readonly kind: BackendRecoveryKind;
  readonly savedSettingsVersion?: number;
  readonly supportedSettingsVersion?: number;
}

type AvailabilityListener = (
  incident: BackendAvailabilityIncident | undefined,
) => void;

interface ConnectionAvailability {
  incident?: BackendAvailabilityIncident;
  readonly listeners: Set<AvailabilityListener>;
  recovery?: Promise<import("./diagnosis").BackendRecovery>;
}

/** One circuit per Home Assistant connection, shared by every card instance. */
export class BackendAvailabilityManager {
  private readonly _connections = new WeakMap<
    HomeAssistantConnection,
    ConnectionAvailability
  >();

  public guard(api: HomeAssistantApi): HomeAssistantApi {
    return {
      ...api,
      callWS: <T>(message: HomeAssistantMessage): Promise<T> =>
        this._isBackendCommand(message)
          ? this._call(api, () => api.callWS<T>(message))
          : api.callWS<T>(message),
      subscribeMessage: <T>(
        callback: (message: T) => void,
        message: HomeAssistantMessage,
        options?: HomeAssistantSubscriptionOptions,
      ): Promise<HomeAssistantUnsubscribe> =>
        this._isBackendCommand(message)
          ? this._call(api, () =>
              api.subscribeMessage(callback, message, options),
            )
          : api.subscribeMessage(callback, message, options),
    };
  }

  public snapshot(
    api: HomeAssistantApi,
  ): BackendAvailabilityIncident | undefined {
    return this._availability(api.identity).incident;
  }

  public subscribe(
    api: HomeAssistantApi,
    listener: AvailabilityListener,
  ): () => void {
    const availability = this._availability(api.identity);
    availability.listeners.add(listener);
    listener(availability.incident);
    if (availability.incident) void this.retry(api);
    return () => {
      availability.listeners.delete(listener);
      if (!availability.listeners.size) this._stopRecovery(availability);
    };
  }

  public async retry(
    api: HomeAssistantApi,
    immediate = true,
  ): Promise<boolean> {
    const availability = this._availability(api.identity);
    if (!availability.incident)
      this._setIncident(api.identity, { checking: true, kind: "starting" });
    availability.recovery ??= import("./diagnosis").then(
      ({ BackendRecovery }) =>
        new BackendRecovery(
          api,
          (incident) => this._setIncident(api.identity, incident),
          () => availability.listeners.size > 0,
        ),
    );
    const recovery = availability.recovery;
    try {
      const session = await recovery;
      if (availability.recovery !== recovery) {
        session.dispose();
        return false;
      }
      return await session.check(immediate);
    } catch {
      if (availability.recovery === recovery)
        this._setIncident(api.identity, {
          checking: false,
          kind: "load_failed",
        });
      return false;
    }
  }

  private _stopRecovery(availability: ConnectionAvailability): void {
    void availability.recovery?.then(
      (session) => session.dispose(),
      () => undefined,
    );
    availability.recovery = undefined;
  }

  private _availability(
    identity: HomeAssistantConnection,
  ): ConnectionAvailability {
    let availability = this._connections.get(identity);
    if (!availability) {
      availability = { listeners: new Set() };
      this._connections.set(identity, availability);
    }
    return availability;
  }

  private async _call<T>(
    api: HomeAssistantApi,
    request: () => Promise<T>,
  ): Promise<T> {
    const availability = this._availability(api.identity);
    if (
      availability.incident &&
      !(await (availability.recovery?.then((session) => session.pending) ??
        false))
    )
      throw new Error(`${APP_NAME} is unavailable.`);
    try {
      return await request();
    } catch (error) {
      const { isBackendUnavailableError } = await import("./diagnosis");
      if (!isBackendUnavailableError(error) || !(await this.retry(api, false)))
        throw error;
      // An unavailable command never entered its handler. Resume it once after
      // confirmed readiness; never replay ordinary errors or successful writes.
      return request();
    }
  }

  private _setIncident(
    identity: HomeAssistantConnection,
    incident: BackendAvailabilityIncident | undefined,
  ): void {
    const availability = this._availability(identity);
    availability.incident = incident;
    if (!incident) this._stopRecovery(availability);
    for (const listener of availability.listeners) listener(incident);
  }

  private _isBackendCommand(message: HomeAssistantMessage): boolean {
    return message.type.startsWith(`${INTEGRATION_ID}/`);
  }
}

export const backendAvailability = new BackendAvailabilityManager();

export type BackendRecoveryRenderer =
  typeof import("./recovery").renderBackendRecovery;

export async function loadBackendRecovery(): Promise<BackendRecoveryRenderer> {
  const { renderBackendRecovery } = await import("./recovery");
  return renderBackendRecovery;
}
