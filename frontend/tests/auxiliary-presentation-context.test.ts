import { describe, expect, it, vi } from "vitest";

import { AuxiliaryPresentationContext } from "../src/stage/auxiliary-presentation-context";

describe("auxiliary presentation context", () => {
  it("toggles an available presentation independently from activity state", () => {
    const context = new AuxiliaryPresentationContext();
    const owner = {};
    const listener = vi.fn();
    const unsubscribe = context.subscribe("ptz-backsheet", listener);

    expect(listener).toHaveBeenLastCalledWith({
      available: false,
      open: false,
    });
    context.publish("ptz-backsheet", owner, true);
    context.toggle("ptz-backsheet");
    expect(listener).toHaveBeenLastCalledWith({ available: true, open: true });

    context.toggle("ptz-backsheet");
    expect(listener).toHaveBeenLastCalledWith({ available: true, open: false });
    unsubscribe();
  });

  it("updates the published presentation owner directly", () => {
    const context = new AuxiliaryPresentationContext();
    const owner = {};
    const ownerListener = vi.fn();
    context.publish("ptz-backsheet", owner, true, ownerListener);

    context.toggle("ptz-backsheet");
    expect(ownerListener).toHaveBeenLastCalledWith({
      available: true,
      open: true,
    });

    context.closeAll();
    expect(ownerListener).toHaveBeenLastCalledWith({
      available: true,
      open: false,
    });
  });

  it("closes an open presentation when its owner becomes unavailable", () => {
    const context = new AuxiliaryPresentationContext();
    const owner = {};
    const listener = vi.fn();
    context.subscribe("ptz-backsheet", listener);
    context.publish("ptz-backsheet", owner, true);
    context.toggle("ptz-backsheet");

    context.publish("ptz-backsheet", owner, false);
    expect(listener).toHaveBeenLastCalledWith({
      available: false,
      open: false,
    });

    context.toggle("ptz-backsheet");
    expect(listener).toHaveBeenLastCalledWith({
      available: false,
      open: false,
    });
  });

  it("reports aggregate open state to the owning runtime", () => {
    const openChanged = vi.fn();
    const context = new AuxiliaryPresentationContext(openChanged);
    const firstListener = vi.fn();
    const secondListener = vi.fn();
    context.subscribe("first", firstListener);
    context.subscribe("second", secondListener);
    context.publish("first", {}, true);
    context.publish("second", {}, true);
    context.toggle("first");
    context.toggle("second");
    expect(context.anyOpen).toBe(true);
    expect(openChanged).toHaveBeenLastCalledWith(true);

    context.closeAll();

    expect(firstListener).toHaveBeenLastCalledWith({
      available: true,
      open: false,
    });
    expect(secondListener).toHaveBeenLastCalledWith({
      available: true,
      open: false,
    });
    expect(context.anyOpen).toBe(false);
    expect(openChanged).toHaveBeenLastCalledWith(false);
  });
});
