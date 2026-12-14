import { describe, expect, it, vi } from "vitest";

import { CameraSelectionContext } from "../src/stage/camera-selection-context";

describe("camera selection context", () => {
  it("carries one physical camera selection across an unmounted page", () => {
    const context = new CameraSelectionContext();
    const physical = vi.fn();
    context.requestCamera("camera", {
      entityId: "camera.secondary",
      kind: "physical",
    });
    // Navigation connects before Camera and resubscribes during its first update.
    const transientNavigation = context.subscribe("camera", vi.fn());
    transientNavigation();
    context.publish(
      "camera",
      {},
      { items: [] },
      vi.fn(),
      undefined,
      undefined,
      undefined,
      physical,
    );
    expect(physical).toHaveBeenCalledExactlyOnceWith({
      entityId: "camera.secondary",
      kind: "physical",
    });
    context.publish(
      "camera",
      {},
      { items: [] },
      vi.fn(),
      undefined,
      undefined,
      undefined,
      physical,
    );
    expect(physical).toHaveBeenCalledOnce();
    context.requestCamera("camera", {
      entityId: "camera.front",
      kind: "physical",
    });
    expect(physical).toHaveBeenLastCalledWith({
      entityId: "camera.front",
      kind: "physical",
    });
  });

  it("preserves a grouped navigation intent across a page mount", () => {
    const context = new CameraSelectionContext();
    const physical = vi.fn();
    context.requestCamera("camera", {
      entityId: "camera.main",
      kind: "presentation",
    });
    context.publish(
      "camera",
      {},
      { items: [] },
      vi.fn(),
      undefined,
      undefined,
      undefined,
      physical,
    );
    expect(physical).toHaveBeenCalledExactlyOnceWith({
      entityId: "camera.main",
      kind: "presentation",
    });
  });

  it("coordinates one camera module without leaking into another", () => {
    const context = new CameraSelectionContext();
    const firstListener = vi.fn();
    const secondListener = vi.fn();
    const select = vi.fn();
    context.subscribe("first", firstListener);
    context.subscribe("second", secondListener);

    context.publish(
      "first",
      {},
      {
        activeEntityId: "camera.front",
        items: [
          { entityId: "camera.front", label: "Front" },
          { entityId: "camera.back", label: "Back" },
        ],
      },
      select,
    );

    expect(firstListener).toHaveBeenLastCalledWith({
      activeEntityId: "camera.front",
      items: [
        { entityId: "camera.front", label: "Front" },
        { entityId: "camera.back", label: "Back" },
      ],
    });
    expect(secondListener).toHaveBeenCalledOnce();
    expect(context.select("first", "camera.back")).toBe(true);
    expect(select).toHaveBeenCalledWith("camera.back");
    expect(context.select("second", "camera.back")).toBe(false);
  });

  it("only lets the current publisher clear a selection channel", () => {
    const context = new CameraSelectionContext();
    const owner = {};
    const listener = vi.fn();
    context.subscribe("camera", listener);
    context.publish(
      "camera",
      owner,
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    context.clear("camera", {});
    expect(listener).toHaveBeenCalledTimes(2);
    context.clear("camera", owner);
    expect(listener).toHaveBeenLastCalledWith({ items: [] });
  });

  it("does not let a stale unsubscribe delete a replacement channel", () => {
    const context = new CameraSelectionContext();
    const oldOwner = {};
    const unsubscribe = context.subscribe("camera", vi.fn());
    context.publish(
      "camera",
      oldOwner,
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    unsubscribe();
    context.clear("camera", oldOwner);

    const select = vi.fn();
    context.publish(
      "camera",
      {},
      {
        activeEntityId: "camera.front",
        items: [
          { entityId: "camera.front", label: "Front" },
          { entityId: "camera.back", label: "Back" },
        ],
      },
      select,
    );
    unsubscribe();

    expect(context.select("camera", "camera.back")).toBe(true);
    expect(select).toHaveBeenCalledWith("camera.back");
  });

  it("publishes activity indicators and routes the takeover toggle", () => {
    const context = new CameraSelectionContext();
    const listener = vi.fn();
    const toggle = vi.fn();
    context.subscribe("camera", listener);
    context.publish(
      "camera",
      {},
      {
        activeEntityId: "camera.front",
        items: [
          {
            activity: "alert",
            entityId: "camera.front",
            label: "Front",
          },
        ],
        takeoverAvailable: true,
        takeoverEnabled: false,
      },
      vi.fn(),
      toggle,
    );

    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ activity: "alert" })],
      }),
    );
    expect(context.toggleTakeover("camera")).toBe(true);
    expect(toggle).toHaveBeenCalledOnce();
  });

  it("publishes slideshow timing and routes its shared toggle", () => {
    const context = new CameraSelectionContext();
    const listener = vi.fn();
    const toggleSlideshow = vi.fn();
    context.subscribe("camera", listener);
    context.publish(
      "camera",
      {},
      {
        activeEntityId: "camera.front",
        items: [
          { entityId: "camera.front", label: "Front" },
          { entityId: "camera.back", label: "Back" },
        ],
        slideshowAvailable: true,
        slideshowEnabled: true,
        slideshowHeld: false,
        slideshowRemainingSeconds: 8,
      },
      vi.fn(),
      undefined,
      undefined,
      toggleSlideshow,
    );

    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({
        slideshowEnabled: true,
        slideshowRemainingSeconds: 8,
      }),
    );
    expect(context.toggleSlideshow("camera")).toBe(true);
    expect(toggleSlideshow).toHaveBeenCalledOnce();
  });

  it("routes repeated activation separately from initial group selection", () => {
    const context = new CameraSelectionContext();
    const select = vi.fn();
    const activate = vi.fn();
    context.publish(
      "camera",
      {},
      {
        activeEntityId: "camera.porch",
        activeEntityIds: ["camera.porch", "camera.driveway"],
        activeSelectionId: "camera.porch",
        items: [
          {
            entityId: "camera.porch",
            entityIds: ["camera.porch", "camera.driveway"],
            label: "Group A/B",
          },
        ],
      },
      select,
      undefined,
      activate,
    );

    expect(context.select("camera", "camera.porch")).toBe(true);
    expect(select).toHaveBeenCalledWith("camera.porch");
    expect(context.activate("camera", "camera.porch")).toBe(true);
    expect(activate).toHaveBeenCalledWith("camera.porch");
  });
});
