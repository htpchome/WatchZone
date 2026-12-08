import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  componentDefinition,
  type LightControlComponentConfig,
} from "../src/stage/components/light-control";
import type { LightControlComponent } from "../src/stage/components/light-control/light-control";
import { CameraSessionContext } from "../src/stage/camera-session-context";
import { LIGHT_LONG_PRESS_MS, LIGHT_TAG } from "../src/core/constants";
import type { HomeAssistant } from "../src/core/home-assistant";
import "../src/stage/components/light-control/light-control";

describe("linked-light component", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  for (const presentation of ["standard", "overlay", "metadata"] as const) {
    it(`keeps the ${presentation} dimmer synchronized with state and cancelled drags`, async () => {
      const callService = vi.fn(async () => undefined);
      const element = await openLight(presentation, callService, "on", 51);
      const slider = element.shadowRoot!.querySelector(
        "ha-control-slider",
      ) as HTMLElement & { value: number };
      const power =
        element.shadowRoot!.querySelector<HTMLButtonElement>(".power-button")!;
      expect(slider.value).toBe(20);
      expect(slider.getAttribute("min")).toBe("0");
      expect(power.getAttribute("aria-pressed")).toBe("true");
      expect(callService).not.toHaveBeenCalled();

      const change = async (type: string, value?: number) => {
        slider.dispatchEvent(new CustomEvent(type, { detail: { value } }));
        await element.updateComplete;
      };
      await change("slider-moved", 70);
      expect(slider.value).toBe(70);
      await change("slider-moved");
      expect(slider.value).toBe(20);
      expect(callService).not.toHaveBeenCalled();
      await change("value-changed", 70);
      expect(callService).toHaveBeenLastCalledWith(
        "light",
        "turn_on",
        { brightness_pct: 70 },
        { entity_id: "light.porch" },
      );
      element.hass = {
        ...element.hass!,
        states: {
          ...element.hass!.states,
          "light.yard": {
            entity_id: "light.yard",
            state: "on",
            attributes: {},
          },
        },
      };
      await element.updateComplete;
      expect(slider.value).toBe(70);
      await change("slider-moved", 85);
      await change("slider-moved");
      expect(slider.value).toBe(70);

      await publishLight(element, "on", 51);
      expect(slider.value).toBe(20);
      await change("value-changed", 0);
      expect(slider.value).toBe(0);
      expect(power.getAttribute("aria-pressed")).toBe("false");
      expect(callService).toHaveBeenLastCalledWith(
        "light",
        "turn_off",
        undefined,
        { entity_id: "light.porch" },
      );
      await publishLight(element, "off", 51);
      expect(slider.value).toBe(0);
      power.click();
      await element.updateComplete;
      expect(slider.value).toBe(20);
      expect(power.getAttribute("aria-pressed")).toBe("true");
      expect(callService).toHaveBeenLastCalledWith(
        "light",
        "turn_on",
        undefined,
        { entity_id: "light.porch" },
      );
      await publishLight(element, "on", 26);
      expect(slider.value).toBe(10);
      await publishLight(element, "off", 26);
      expect(slider.value).toBe(0);
    });
  }

  for (const brightness of [undefined, 0, 255]) {
    it(`opens an off light at zero with retained brightness ${brightness}`, async () => {
      const element = await openLight("standard", vi.fn(), "off", brightness);
      expect(
        (
          element.shadowRoot!.querySelector(
            "ha-control-slider",
          ) as HTMLElement & { value: number }
        ).value,
      ).toBe(0);
      expect(
        element
          .shadowRoot!.querySelector(".power-button")!
          .getAttribute("aria-pressed"),
      ).toBe("false");
    });
  }

  it("reverts the open slider and power state after a failed command", async () => {
    const element = await openLight(
      "standard",
      vi.fn(async () => {
        throw new Error("Offline");
      }),
      "on",
      51,
    );
    const slider = element.shadowRoot!.querySelector(
      "ha-control-slider",
    ) as HTMLElement & { value: number };
    slider.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: 0 } }),
    );
    await element.updateComplete;
    await Promise.resolve();
    await element.updateComplete;
    expect(slider.value).toBe(20);
    expect(
      element
        .shadowRoot!.querySelector(".power-button")!
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("does not hold the camera overlay just because the dimmer is open", async () => {
    const hold = vi.fn(() => vi.fn());
    const context = new CameraSessionContext();
    const element = document.createElement(LIGHT_TAG) as LightControlComponent;
    element.cameraSession = context;
    element.cameras = cameraLights({ "camera.front": ["light.porch"] });
    element.presentation = "overlay";
    element.hass = createHass(vi.fn());
    document.body.append(element);
    context.publish({}, { ...activeCamera("camera.front"), holdOverlay: hold });
    await element.updateComplete;
    pressKey(
      element.shadowRoot!.querySelector(".light-button")!,
      "ArrowUp",
      "keydown",
    );
    await element.updateComplete;
    expect(hold).not.toHaveBeenCalled();
    expect(element.shadowRoot!.querySelector(".dimmer-panel")).not.toBeNull();
  });

  it("hides only overlay light controls during finite playback and cancels an open dimmer", async () => {
    const context = new CameraSessionContext(),
      owner = {};
    const element = document.createElement(LIGHT_TAG) as LightControlComponent;
    element.cameraSession = context;
    element.presentation = "overlay";
    element.cameras = cameraLights({ "camera.front": ["light.porch"] });
    element.hass = createHass(vi.fn());
    document.body.append(element);
    context.publish(owner, activeCamera("camera.front"));
    await element.updateComplete;
    const button =
      element.shadowRoot!.querySelector<HTMLButtonElement>(".light-button")!;
    pressKey(button, "ArrowUp", "keydown");
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(".dimmer-panel")).not.toBeNull();
    context.publish(owner, {
      ...activeCamera("camera.front"),
      recordedPlayback: true,
    });
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(".light-button")).toBeNull();
    expect(element.shadowRoot!.querySelector(".dimmer-panel")).toBeNull();
    element.presentation = "standard";
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(".light-button")).not.toBeNull();
  });

  it("validates one or two unique light entities per camera", () => {
    expect(
      componentDefinition.validateConfig({
        cameras: [
          {
            cameraEntityId: "camera.front",
            lights: [
              { entityId: "light.porch", icon: "mdi:coach-lamp" },
              { entityId: "light.driveway" },
            ],
          },
        ],
      }),
    ).toEqual({
      cameras: [
        {
          cameraEntityId: "camera.front",
          lights: [
            { entityId: "light.porch", icon: "mdi:coach-lamp" },
            { entityId: "light.driveway" },
          ],
        },
      ],
      presentation: "standard",
    });
    expect(() =>
      componentDefinition.validateConfig({
        cameras: [
          {
            cameraEntityId: "camera.front",
            lights: [
              { entityId: "light.one" },
              { entityId: "light.two" },
              { entityId: "light.three" },
            ],
          },
        ],
      }),
    ).toThrow("one or two unique light entities");
  });

  it("toggles on short press and opens brightness controls on long press", async () => {
    const callService = vi.fn(async () => undefined);
    const context = new CameraSessionContext();
    const element = document.createElement(LIGHT_TAG) as LightControlComponent;
    element.cameraSession = context;
    element.cameras = cameraLights({
      "camera.front": ["light.porch"],
    });
    element.hass = createHass(callService);
    document.body.append(element);
    await element.updateComplete;
    context.publish({}, activeCamera("camera.front"));
    await element.updateComplete;

    const button = element.shadowRoot?.querySelector(
      ".light-button",
    ) as HTMLButtonElement;
    expect(button.title).toBe("Turn off Porch");
    expect(button.ariaLabel).toBe("Turn off Porch");
    expect(button.style.getPropertyValue("--wzc-light-level")).toBe("50%");
    expect(
      (button.querySelector("ha-icon") as HTMLElement & { icon?: string }).icon,
    ).toBe("mdi:lightbulb");
    expect(button.querySelector(":scope > svg")).toBeNull();

    pressKey(button, " ", "keydown");
    pressKey(button, " ", "keyup");
    expect(callService).toHaveBeenCalledWith("light", "turn_off", undefined, {
      entity_id: "light.porch",
    });
    callService.mockClear();

    pressKey(button, " ", "keydown");
    await vi.advanceTimersByTimeAsync(LIGHT_LONG_PRESS_MS);
    await element.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    const panel = element.shadowRoot?.querySelector(".dimmer-panel");
    expect(panel?.getAttribute("role")).toBe("dialog");
    const slider = panel?.querySelector("ha-control-slider") as HTMLElement;
    expect(slider.hasAttribute("vertical")).toBe(true);
    expect(slider.hasAttribute("show-handle")).toBe(true);
    expect(slider.getAttribute("tooltip-mode")).toBe("interaction");
    expect(slider.getAttribute("tooltip-position")).toBe("top");
    slider.dispatchEvent(
      new CustomEvent("value-changed", {
        bubbles: true,
        detail: { value: 72 },
      }),
    );
    expect(callService).toHaveBeenCalledWith(
      "light",
      "turn_on",
      { brightness_pct: 72 },
      { entity_id: "light.porch" },
    );
    document.body.dispatchEvent(
      new Event("pointerdown", { bubbles: true, composed: true }),
    );
    await element.updateComplete;
    expect(element.shadowRoot?.querySelector(".dimmer-panel")).toBeNull();
    pressKey(button, " ", "keyup");
  });

  it("keeps toolbar controls visible independently of the video overlay", async () => {
    const context = new CameraSessionContext();
    const element = document.createElement(LIGHT_TAG) as LightControlComponent;
    element.cameraSession = context;
    element.cameras = cameraLights({ "camera.front": ["light.porch"] });
    element.hass = createHass(vi.fn(async () => undefined));
    element.presentation = "standard";
    document.body.append(element);
    context.publish(
      {},
      {
        ...activeCamera("camera.front"),
        overlayVisible: false,
      },
    );
    await element.updateComplete;

    expect(
      element.shadowRoot?.querySelector(".light-stack.visible"),
    ).not.toBeNull();
  });

  it("holds the shared overlay while its controls are hovered", async () => {
    const release = vi.fn();
    const holdOverlay = vi.fn(() => release);
    const revealOverlay = vi.fn();
    const context = new CameraSessionContext();
    const element = document.createElement(LIGHT_TAG) as LightControlComponent;
    element.cameraSession = context;
    element.cameras = [
      {
        cameraEntityId: "camera.front",
        lights: [{ entityId: "light.porch", icon: "mdi:coach-lamp" }],
      },
    ];
    element.presentation = "overlay";
    element.hass = createHass(vi.fn(async () => undefined));
    document.body.append(element);
    context.publish(
      {},
      Object.assign(activeCamera("camera.front"), {
        holdOverlay,
        revealOverlay,
      }),
    );
    await element.updateComplete;

    const controls = element.shadowRoot?.querySelector(
      ".light-buttons",
    ) as HTMLElement;
    controls.dispatchEvent(new Event("pointerenter"));
    expect(holdOverlay).toHaveBeenCalledOnce();
    expect(revealOverlay).toHaveBeenCalledOnce();
    controls.dispatchEvent(new Event("pointerleave"));
    expect(release).toHaveBeenCalledOnce();
    expect(
      (
        element.shadowRoot?.querySelector("ha-icon") as
          (HTMLElement & { icon?: string }) | null
      )?.icon,
    ).toBe("mdi:coach-lamp");
  });

  it("uses the restored Home Assistant light state after a restart", async () => {
    const context = new CameraSessionContext();
    const element = document.createElement(LIGHT_TAG) as LightControlComponent;
    element.cameraSession = context;
    element.cameras = cameraLights({
      "camera.front": ["light.porch"],
    });
    element.hass = createHass(vi.fn(async () => undefined));
    document.body.append(element);
    context.publish({}, activeCamera("camera.front"));
    await element.updateComplete;

    expect(
      element.shadowRoot
        ?.querySelector(".light-button")
        ?.getAttribute("aria-pressed"),
    ).toBe("true");

    const restored = createHass(vi.fn(async () => undefined));
    element.hass = {
      ...restored,
      states: {
        ...restored.states,
        "light.porch": {
          entity_id: "light.porch",
          state: "off",
          attributes: { brightness: 128, friendly_name: "Porch" },
        },
      },
    };
    await element.updateComplete;

    const button = element.shadowRoot?.querySelector(
      ".light-button",
    ) as HTMLElement;
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.getAttribute("style")).toContain("--wzc-light-level:0%");
    expect(
      (button.querySelector("ha-icon") as HTMLElement & { icon?: string }).icon,
    ).toBe("mdi:lightbulb");
    expect(button.querySelector(":scope > svg")).toBeNull();
  });

  it("switches linked controls with the active camera and cleans up presses", async () => {
    const callService = vi.fn(async () => undefined);
    const context = new CameraSessionContext();
    const element = document.createElement(LIGHT_TAG) as LightControlComponent;
    element.cameraSession = context;
    element.cameras = cameraLights({
      "camera.front": ["light.porch"],
      "camera.back": ["light.yard"],
    });
    element.hass = createHass(callService);
    document.body.append(element);
    await element.updateComplete;

    context.publish({}, activeCamera("camera.front"));
    await element.updateComplete;
    expect(
      element.shadowRoot
        ?.querySelector(".light-button")
        ?.getAttribute("data-light-id"),
    ).toBe("light.porch");

    context.publish({}, activeCamera("camera.back"));
    await element.updateComplete;
    const button = element.shadowRoot?.querySelector(
      ".light-button",
    ) as HTMLButtonElement;
    expect(button.dataset.lightId).toBe("light.yard");
    pressKey(button, "Enter", "keydown");
    element.remove();
    await vi.advanceTimersByTimeAsync(LIGHT_LONG_PRESS_MS);
    expect(callService).not.toHaveBeenCalled();
  });
});

function cameraLights(
  cameras: Readonly<Record<string, readonly string[]>>,
): LightControlComponentConfig["cameras"] {
  return Object.entries(cameras).map(([cameraEntityId, lightEntityIds]) => ({
    cameraEntityId,
    lights: lightEntityIds.map((entityId) => ({ entityId })),
  }));
}

async function publishLight(
  element: LightControlComponent,
  state: string,
  brightness?: number,
) {
  const hass = element.hass!;
  element.hass = {
    ...hass,
    states: {
      ...hass.states,
      "light.porch": {
        entity_id: "light.porch",
        state,
        attributes: {
          friendly_name: "Porch",
          ...(brightness === undefined ? {} : { brightness }),
        },
      },
    },
  };
  await element.updateComplete;
}

async function openLight(
  presentation: "standard" | "overlay" | "metadata",
  callService: Parameters<typeof createHass>[0],
  state: string,
  brightness?: number,
) {
  const context = new CameraSessionContext();
  const element = document.createElement(LIGHT_TAG) as LightControlComponent;
  element.cameraSession = context;
  element.cameras = cameraLights({ "camera.front": ["light.porch"] });
  element.presentation = presentation;
  element.hass = createHass(callService);
  document.body.append(element);
  context.publish({}, activeCamera("camera.front"));
  await publishLight(element, state, brightness);
  pressKey(
    element.shadowRoot!.querySelector(".light-button")!,
    "ArrowUp",
    "keydown",
  );
  await element.updateComplete;
  return element;
}

function createHass(
  callService: (
    domain: string,
    service: string,
    data?: Readonly<Record<string, unknown>>,
    target?: Readonly<Record<string, unknown>>,
  ) => Promise<unknown>,
): HomeAssistant {
  const states = {
    "light.porch": {
      entity_id: "light.porch",
      state: "on",
      attributes: { brightness: 128, friendly_name: "Porch" },
    },
    "light.yard": {
      entity_id: "light.yard",
      state: "off",
      attributes: { friendly_name: "Yard" },
    },
  };
  return {
    states,
    connection: { subscribeMessage: async () => () => undefined },
    callService: async <T>(
      domain: string,
      service: string,
      data?: Readonly<Record<string, unknown>>,
      target?: Readonly<Record<string, unknown>>,
    ) => {
      await callService(domain, service, data, target);
      return undefined as T;
    },
    callWS: async () => undefined as never,
    hassUrl: (path) => path,
  };
}

function activeCamera(entityId: string) {
  return {
    available: true,
    connection: "home_assistant" as const,
    entityId,
    muted: true,
    overlayVisible: true,
    holdOverlay: () => () => undefined,
    revealOverlay: vi.fn(),
    setMuted: vi.fn(),
    setTalkAudioActive: vi.fn(),
  };
}

function pressKey(
  element: HTMLElement,
  key: string,
  type: "keydown" | "keyup",
): void {
  element.dispatchEvent(
    new KeyboardEvent(type, { bubbles: true, cancelable: true, key }),
  );
}
