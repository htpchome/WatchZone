import type { LivePresentationLease } from "../core/recording-history";

/** Lazily installed, card-scoped presentation handoff; it never owns transport. */
export class LivePresentationContext {
  private readonly _listeners = new Set<() => void>();
  private readonly _presentations = new Map<
    string,
    {
      owner: object;
      attach: (host: HTMLElement) => LivePresentationLease | undefined;
    }
  >();

  public register(
    entityId: string,
    owner: object,
    attach: (host: HTMLElement) => LivePresentationLease | undefined,
  ): void {
    const existing = this._presentations.get(entityId);
    if (existing?.owner === owner && existing.attach === attach) return;
    this._presentations.set(entityId, { owner, attach });
    for (const listener of this._listeners) listener();
  }

  public subscribe(listener: () => void): () => void {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  public clear(entityId: string, owner: object): void {
    if (this._presentations.get(entityId)?.owner === owner) {
      this._presentations.delete(entityId);
      for (const listener of this._listeners) listener();
    }
  }

  public present(
    entityId: string,
    host: HTMLElement,
  ): LivePresentationLease | undefined {
    return this._presentations.get(entityId)?.attach(host);
  }
}
