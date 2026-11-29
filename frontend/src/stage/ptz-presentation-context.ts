export interface PtzPresentationState {
  readonly available: boolean;
  readonly open: boolean;
}

type Listener = (state: PtzPresentationState) => void;
type OpenListener = (open: boolean) => void;

interface Channel {
  available: boolean;
  readonly listeners: Set<Listener>;
  open: boolean;
  owner?: object;
  ownerListener?: Listener;
}

const CLOSED: PtzPresentationState = { available: false, open: false };

/** Owns visibility for a PTZ presentation without coupling its toggle to its host. */
export class PtzPresentationContext {
  private readonly _channels = new Map<string, Channel>();
  private readonly _openListeners = new Set<OpenListener>();
  private _open = false;

  public publish(
    id: string,
    owner: object,
    available: boolean,
    ownerListener?: Listener,
  ): void {
    const channel = this._channel(id);
    channel.owner = owner;
    channel.ownerListener = ownerListener;
    channel.available = available;
    if (!available) channel.open = false;
    this._notify(channel);
    this._notifyOpen();
  }

  public clear(id: string, owner: object): void {
    const channel = this._channels.get(id);
    if (!channel || channel.owner !== owner) return;
    channel.owner = undefined;
    channel.ownerListener = undefined;
    channel.available = false;
    channel.open = false;
    this._notify(channel);
    this._notifyOpen();
    if (channel.listeners.size === 0) this._channels.delete(id);
  }

  public toggle(id: string): void {
    const channel = this._channels.get(id);
    if (!channel?.available) return;
    channel.open = !channel.open;
    this._notify(channel);
    this._notifyOpen();
  }

  public closeAll(): void {
    for (const channel of this._channels.values()) {
      if (!channel.open) continue;
      channel.open = false;
      this._notify(channel);
    }
    this._notifyOpen();
  }

  public subscribeAnyOpen(listener: OpenListener): () => void {
    this._openListeners.add(listener);
    listener(this._open);
    return () => this._openListeners.delete(listener);
  }

  public subscribe(id: string, listener: Listener): () => void {
    const channel = this._channel(id);
    channel.listeners.add(listener);
    listener(this._state(channel));
    return () => {
      channel.listeners.delete(listener);
      if (!channel.owner && channel.listeners.size === 0) {
        this._channels.delete(id);
      }
    };
  }

  private _channel(id: string): Channel {
    const existing = this._channels.get(id);
    if (existing) return existing;
    const channel: Channel = {
      available: false,
      listeners: new Set(),
      open: false,
    };
    this._channels.set(id, channel);
    return channel;
  }

  private _notify(channel: Channel): void {
    const state = this._state(channel);
    channel.ownerListener?.(state);
    for (const listener of channel.listeners) listener(state);
  }

  private _notifyOpen(): void {
    const open = [...this._channels.values()].some(
      (channel) => channel.available && channel.open,
    );
    if (open === this._open) return;
    this._open = open;
    for (const listener of this._openListeners) listener(open);
  }

  private _state(channel: Channel): PtzPresentationState {
    return channel.available ? { available: true, open: channel.open } : CLOSED;
  }
}
