import { describe, expect, it, vi } from "vitest";
import { MediaDateContext } from "../src/stage/media-date-context";

describe("media date selection provenance", () => {
  it("shares an explicit calendar day with existing and newly selected cameras", () => {
    const context = new MediaDateContext();
    const front = vi.fn(),
      back = vi.fn();
    context.subscribe("camera.front", front);
    context.subscribe("camera.back", back);
    context.select("2026-12-01");
    expect(front).toHaveBeenLastCalledWith("2026-12-01");
    expect(back).toHaveBeenLastCalledWith("2026-12-01");
    expect(context.selectedDate("camera.new")).toBe("2026-12-01");
    context.select(undefined);
    expect(front).toHaveBeenLastCalledWith(undefined);
    expect(context.selectedDate("camera.new")).toBeUndefined();
  });

  it("keeps arrow browsing camera-scoped and restores the explicit baseline when its owner leaves", () => {
    const context = new MediaDateContext();
    const owner = {};
    context.select("2026-12-01");
    context.selectTemporary("camera.front", "2026-11-30", owner);
    expect(context.selectedDate("camera.front")).toBe("2026-11-30");
    expect(context.selectedDate("camera.back")).toBe("2026-12-01");
    context.releaseTemporary(owner);
    expect(context.selectedDate("camera.front")).toBe("2026-12-01");
  });

  it("returns to the default when temporary browsing had no calendar baseline", () => {
    const context = new MediaDateContext();
    const owner = {};
    const listener = vi.fn();
    context.subscribe("camera.front", listener);
    context.selectTemporary("camera.front", "2026-11-30", owner);
    context.releaseTemporary(owner);
    expect(listener.mock.calls.map(([date]) => date)).toEqual([
      undefined,
      "2026-11-30",
      undefined,
    ]);
  });

  it("promotes a calendar pick equal to the browsed day without refetching that unchanged day", () => {
    const context = new MediaDateContext();
    const owner = {};
    const listener = vi.fn();
    context.subscribe("camera.front", listener);
    context.selectTemporary("camera.front", "2026-11-30", owner);
    listener.mockClear();
    context.select("2026-11-30");
    context.releaseTemporary(owner);
    expect(listener).not.toHaveBeenCalled();
    expect(context.selectedDate("camera.front")).toBe("2026-11-30");
    expect(context.selectedDate("camera.back")).toBe("2026-11-30");
  });

  it("does not let an obsolete module owner clear another module's newer browsing", () => {
    const context = new MediaDateContext();
    const oldOwner = {},
      currentOwner = {};
    context.selectTemporary("camera.front", "2026-11-29", oldOwner);
    context.selectTemporary("camera.front", "2026-11-30", currentOwner);
    context.releaseTemporary(oldOwner);
    expect(context.selectedDate("camera.front")).toBe("2026-11-30");
    context.releaseTemporary(currentOwner);
    expect(context.selectedDate("camera.front")).toBeUndefined();
  });

  it("replaces all temporary camera overrides when a new explicit calendar day is chosen", () => {
    const context = new MediaDateContext();
    const front = vi.fn(),
      back = vi.fn();
    context.subscribe("camera.front", front);
    context.subscribe("camera.back", back);
    context.selectTemporary("camera.front", "2026-11-29", {});
    context.selectTemporary("camera.back", "2026-11-30", {});
    context.select("2026-12-01");
    expect(front).toHaveBeenLastCalledWith("2026-12-01");
    expect(back).toHaveBeenLastCalledWith("2026-12-01");
    expect(context.selectedDate("camera.back")).toBe("2026-12-01");
  });
});
