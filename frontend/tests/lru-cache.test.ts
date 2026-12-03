import { describe, expect, it } from "vitest";

import { LruCache } from "../src/core/lru-cache";

describe("LRU cache", () => {
  it("evicts the least recently used entry at its fixed capacity", () => {
    const cache = new LruCache<string, number>(2);
    cache.set("first", 1);
    cache.set("second", 2);

    expect(cache.get("first")).toBe(1);
    cache.set("third", 3);

    expect(cache.peek("first")).toBe(1);
    expect(cache.peek("second")).toBeUndefined();
    expect(cache.peek("third")).toBe(3);
    expect(cache.size).toBe(2);
  });

  it("rejects invalid capacities", () => {
    expect(() => new LruCache(0)).toThrow(RangeError);
    expect(() => new LruCache(1.5)).toThrow(RangeError);
  });
});
