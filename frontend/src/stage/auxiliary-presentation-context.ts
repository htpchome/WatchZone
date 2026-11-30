export interface AuxiliaryPresentationState {
  readonly available: boolean;
  readonly open: boolean;
}

type Listener = (state: AuxiliaryPresentationState) => void;

interface Channel {
  available: boolean;
  readonly listeners: Set<Listener>;
  open: boolean;
  owner?: object;
  ownerListener?: Listener;
}

const CLOSED: AuxiliaryPresentationState = { available: false, open: false };

/** Stage-owned visibility for auxiliary presentation surfaces. */
export class AuxiliaryPresentationContext {
  private readonly _channels = new Map<string, Channel>();
  private _open = false;

  public constructor(private readonly _openChanged?: (open: boolean) => void) {}

  public get anyOpen(): boolean {
    return this._open;
  }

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
    this._openChanged?.(open);
  }

  private _state(channel: Channel): AuxiliaryPresentationState {
    return channel.available ? { available: true, open: channel.open } : CLOSED;
  }
}
