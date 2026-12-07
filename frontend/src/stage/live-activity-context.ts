import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { SharedLiveActivitySession } from "./activity/page-live-activity.controller";

export interface LiveActivityPageNavigation {
  openCamera(entityId: string): boolean;
  openPreview(): boolean;
}

/** Narrow scoped handle; implementations remain inside the lazy activity graph. */
export class StageLiveActivityContext {
  private _connected = false;
  private _session?: SharedLiveActivitySession;
  public constructor(
    private readonly _navigation: LiveActivityPageNavigation,
  ) {}
  public session(
    create: (
      navigation: LiveActivityPageNavigation,
    ) => SharedLiveActivitySession,
  ): SharedLiveActivitySession {
    if (!this._session) {
      this._session = create(this._navigation);
      if (this._connected) this._session.connect();
    }
    return this._session;
  }
  public connect(): void {
    this._connected = true;
    this._session?.connect();
  }
  public disconnect(): void {
    this._connected = false;
    this._session?.disconnect();
  }
  public userNavigated(entityId?: string): void {
    this._session?.userNavigated(entityId);
  }
}

/** One lifecycle-owned activity channel per independent Camera module. */
export class StageLiveActivityRegistry implements ReactiveController {
  private _connected = false;
  private readonly _channels = new Map<string, StageLiveActivityContext>();
  public constructor(
    host: ReactiveControllerHost,
    private readonly _navigation: LiveActivityPageNavigation,
  ) {
    host.addController(this);
  }
  public channel(targetId: string): StageLiveActivityContext {
    let channel = this._channels.get(targetId);
    if (!channel) {
      channel = new StageLiveActivityContext(this._navigation);
      this._channels.set(targetId, channel);
      if (this._connected) channel.connect();
    }
    return channel;
  }
  public hostConnected(): void {
    this._connected = true;
    for (const channel of this._channels.values()) channel.connect();
  }
  public hostDisconnected(): void {
    this._connected = false;
    for (const channel of this._channels.values()) channel.disconnect();
  }
  public retain(targetIds: ReadonlySet<string>): void {
    for (const [id, channel] of this._channels) {
      if (targetIds.has(id)) continue;
      channel.disconnect();
      this._channels.delete(id);
    }
  }
}
