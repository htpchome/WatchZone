import { describe, expect, it, vi } from "vitest";

import { dispatchHomeAssistantAction } from "../src/core/home-assistant-actions";

describe("Home Assistant action boundary", () => {
  it("publishes standard actions through Home Assistant's public event", () => {
    const host = document.createElement("div");
    const listener = vi.fn();
    host.addEventListener("hass-action", listener);

    dispatchHomeAssistantAction(
      host,
      { action: "perform-action", perform_action: "light.turn_on" },
      "light.porch",
      "hold",
    );

    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({
      action: "hold",
      config: {
        entity: "light.porch",
        hold_action: {
          action: "perform-action",
          perform_action: "light.turn_on",
        },
      },
    });
  });

  it("crosses shadow boundaries and bubbles to the Lovelace host", () => {
    const owner = document.createElement("div");
    const shadowHost = document.createElement("div");
    const host = document.createElement("span");
    shadowHost.attachShadow({ mode: "open" }).append(host);
    owner.append(shadowHost);
    const listener = vi.fn();
    owner.addEventListener("hass-action", listener);

    dispatchHomeAssistantAction(
      host,
      { action: "more-info" },
      "camera.front",
      "double_tap",
    );

    const event = listener.mock.calls[0]?.[0] as CustomEvent;
    expect(event.bubbles).toBe(true);
    expect(event.composed).toBe(true);
  });
});
