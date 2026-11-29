import { describe, expect, it, vi } from "vitest";

import { PtzPresentationContext } from "../src/stage/ptz-presentation-context";

describe("PTZ presentation context", () => {
  it("toggles an available presentation independently from activity state", () => {
    const context = new PtzPresentationContext();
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

  it("closes an open presentation when its owner becomes unavailable", () => {
    const context = new PtzPresentationContext();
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
});
