/** Small insertion-ordered cache with deterministic least-recently-used eviction. */
export class LruCache<K, V> {
  readonly #entries = new Map<K, V>();

  public constructor(private readonly maxEntries: number) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1)
      throw new RangeError("LRU cache size must be a positive integer");
  }

  public get size(): number {
    return this.#entries.size;
  }

  public get(key: K): V | undefined {
    if (!this.#entries.has(key)) return undefined;
    const value = this.#entries.get(key) as V;
    this.#entries.delete(key);
    this.#entries.set(key, value);
    return value;
  }

  public peek(key: K): V | undefined {
    return this.#entries.get(key);
  }

  public set(key: K, value: V): void {
    this.#entries.delete(key);
    this.#entries.set(key, value);
    while (this.#entries.size > this.maxEntries) {
      const oldest = this.#entries.keys().next();
      if (oldest.done) return;
      this.#entries.delete(oldest.value);
    }
  }

  public delete(key: K): boolean {
    return this.#entries.delete(key);
  }
}
