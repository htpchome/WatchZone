import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { componentDefinition } from "../src/stage/components/light-control";
import type { LightControlComponent } from "../src/stage/components/light-control/light-control";
import { CameraSessionContext } from "../src/stage/camera-session-context";
import { LIGHT_TAG } from "../src/core/constants";
import type { HomeAssistant } from "../src/core/home-assistant";
import "../src/stage/components/light-control/light-control";

describe("linked-light panel", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  for (const presentation of ["standard", "overlay", "metadata"] as const) {
    it(`opens both lights from one ${presentation} launcher without toggling them`, async () => {
      const { element, callService } = await fixture(presentation);
      expect(
        element.shadowRoot!.querySelectorAll(".light-trigger"),
      ).toHaveLength(1);
      const trigger =
        element.shadowRoot!.querySelector<HTMLButtonElement>(".light-trigger")!;
      expect(trigger.classList.contains("active")).toBe(true);
      trigger.click();
      await element.updateComplete;
      expect(
        element.shadowRoot!.querySelectorAll(".light-control"),
      ).toHaveLength(2);
      expect(
        element.shadowRoot!.querySelectorAll(".power-button"),
      ).toHaveLength(2);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
      expect(callService).not.toHaveBeenCalled();
      trigger.click();
      await element.updateComplete;
      expect(element.shadowRoot!.querySelector(".light-panel")).toBeNull();
      expect(callService).not.toHaveBeenCalled();
    });
  }

  it("dims each light independently, cancels preview, and reconciles authoritative updates", async () => {
    const { element, callService } = await fixture();
    await open(element);
    const [porch, yard] = sliders(element);
    expect(porch.value).toBe(20);
    expect(yard.value).toBe(0);
    await change(element, porch, "slider-moved", 85);
    expect(porch.value).toBe(85);
    expect(yard.value).toBe(0);
    await change(element, porch, "slider-moved");
    expect(porch.value).toBe(20);
    expect(callService).not.toHaveBeenCalled();
    await change(element, porch, "value-changed", 70);
    expect(callService).toHaveBeenLastCalledWith(
      "light",
      "turn_on",
      { brightness_pct: 70 },
      { entity_id: "light.porch" },
    );
    await publish(element, "light.yard", "off", 255);
    expect(porch.value).toBe(70);
    expect(yard.value).toBe(0);
    await change(element, yard, "value-changed", 30);
    expect(callService).toHaveBeenLastCalledWith(
      "light",
      "turn_on",
      { brightness_pct: 30 },
      { entity_id: "light.yard" },
    );
    expect(porch.value).toBe(70);
    await publish(element, "light.porch", "on", 26);
    expect(porch.value).toBe(10);
    await change(element, porch, "value-changed", 0);
    expect(callService).toHaveBeenLastCalledWith(
      "light",
      "turn_off",
      undefined,
      { entity_id: "light.porch" },
    );
    expect(
      element
        .shadowRoot!.querySelector(".light-trigger")!
        .classList.contains("active"),
    ).toBe(true);
    await change(element, yard, "value-changed", 0);
    expect(
      element
        .shadowRoot!.querySelector(".light-trigger")!
        .classList.contains("active"),
    ).toBe(false);
  });

  for (const brightness of [undefined, 0, 255]) {
    it(`opens an off light at zero and uses normal turn-on with retained brightness ${brightness}`, async () => {
      const { element, callService } = await fixture();
      await publish(element, "light.porch", "off", brightness);
      await open(element);
      const slider = sliders(element)[0];
      expect(slider.value).toBe(0);
      element
        .shadowRoot!.querySelector<HTMLButtonElement>(".power-button")!
        .click();
      await settle(element);
      expect(callService).toHaveBeenLastCalledWith(
        "light",
        "turn_on",
        undefined,
        { entity_id: "light.porch" },
      );
      expect(slider.value).toBe(100);
    });
  }

  it("reverts only the failed light and presents a bounded local error", async () => {
    const { element } = await fixture(
      "standard",
      vi.fn(async () => {
        throw new Error("Offline");
      }),
    );
    await open(element);
    const [porch, yard] = sliders(element);
    await change(element, porch, "value-changed", 0);
    await settle(element);
    expect(porch.value).toBe(20);
    expect(yard.value).toBe(0);
    expect(
      (
        element.shadowRoot!.querySelector("wzc-toast-region") as HTMLElement & {
          notices: readonly { message: string }[];
        }
      ).notices[0].message,
    ).toBe("Unable to control the light.");
  });

  it("blocks duplicate pending commands for one light without blocking the other", async () => {
    let resolve!: () => void;
    const deferred = new Promise<void>((done) => {
      resolve = done;
    });
    const callService = vi.fn(
      async (
        _domain: string,
        _service: string,
        _data?: Readonly<Record<string, unknown>>,
        target?: Readonly<Record<string, unknown>>,
      ) => {
        if (target?.entity_id === "light.porch") await deferred;
      },
    );
    const { element } = await fixture("standard", callService);
    await open(element);
    const [porch, yard] = sliders(element);
    await change(element, porch, "value-changed", 60);
    expect(porch.disabled).toBe(true);
    expect(yard.disabled).toBe(false);
    await change(element, porch, "value-changed", 80);
    await change(element, yard, "value-changed", 25);
    expect(callService).toHaveBeenCalledTimes(2);
    expect(porch.value).toBe(60);
    resolve();
    await settle(element);
    expect(porch.disabled).toBe(false);
  });

  it("updates aggregate state after a Home Assistant restart and retains configured icons", async () => {
    const { element } = await fixture();
    await publish(element, "light.porch", "off", 128);
    const trigger = element.shadowRoot!.querySelector(".light-trigger")!;
    expect(trigger.classList.contains("active")).toBe(false);
    await publish(element, "light.yard", "on", 128);
    expect(trigger.classList.contains("active")).toBe(true);
    await open(element);
    expect(
      element.shadowRoot!.querySelector(".light-name")!.textContent,
    ).toContain("Porch");
    const icon = element.shadowRoot!.querySelector(
      ".light-name ha-icon",
    ) as HTMLElement & { icon: string };
    expect(icon.icon).toBe("mdi:coach-lamp");
  });

  it("changes slider orientation without changing lights or committing a preview", async () => {
    const { element, callService } = await fixture();
    await open(element);
    const porch = sliders(element)[0];
    await change(element, porch, "slider-moved", 90);
    element.horizontal = true;
    await element.updateComplete;
    expect(sliders(element)[0]).toBe(porch);
    expect(porch.hasAttribute("vertical")).toBe(false);
    expect(porch.value).toBe(20);
    expect(callService).not.toHaveBeenCalled();
  });

  it("rebinds the current camera after reconnecting without changed input properties", async () => {
    const { element, context } = await fixture();
    context.publish({}, activeCamera("camera.back"));
    await element.updateComplete;
    element.remove();
    context.publish({}, activeCamera("camera.front"));
    document.body.append(element);
    await element.updateComplete;
    await open(element);
    expect(element.shadowRoot!.querySelectorAll(".light-control")).toHaveLength(
      2,
    );
  });

  it("closes when the active camera changes and renders its new controls on next open", async () => {
    const { element, context, callService } = await fixture();
    await open(element);
    context.publish({}, activeCamera("camera.back"));
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(".light-panel")).toBeNull();
    await open(element);
    expect(element.shadowRoot!.querySelectorAll(".light-control")).toHaveLength(
      1,
    );
    expect(
      element
        .shadowRoot!.querySelector(".light-control")!
        .getAttribute("data-light-id"),
    ).toBe("light.yard");
    expect(callService).not.toHaveBeenCalled();
  });

  it("hides the overlay launcher on its shared timer without pinning the open panel", async () => {
    const { element, context } = await fixture("overlay");
    const holdOverlay = vi.fn(() => vi.fn());
    context.publish({}, { ...activeCamera("camera.front"), holdOverlay });
    await element.updateComplete;
    await open(element);
    context.publish(
      {},
      { ...activeCamera("camera.front"), holdOverlay, overlayVisible: false },
    );
    await element.updateComplete;
    expect(
      element
        .shadowRoot!.querySelector(".light-launcher")!
        .hasAttribute("inert"),
    ).toBe(true);
    expect(element.shadowRoot!.querySelector(".light-panel")).not.toBeNull();
    expect(holdOverlay).not.toHaveBeenCalled();
  });

  it("reveals and refocuses a hidden overlay launcher when Escape closes its panel", async () => {
    const { element, context } = await fixture("overlay");
    const owner = {};
    const camera = {
      ...activeCamera("camera.front"),
      revealOverlay: () =>
        context.publish(owner, { ...camera, overlayVisible: true }),
    };
    context.publish(owner, camera);
    await element.updateComplete;
    await open(element);
    context.publish(owner, { ...camera, overlayVisible: false });
    await element.updateComplete;
    expect(
      element
        .shadowRoot!.querySelector(".light-launcher")!
        .hasAttribute("inert"),
    ).toBe(true);
    element
      .shadowRoot!.querySelector<HTMLButtonElement>(".power-button")!
      .focus();
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    await settle(element);
    expect(element.shadowRoot!.querySelector(".light-panel")).toBeNull();
    expect(
      element
        .shadowRoot!.querySelector(".light-launcher")!
        .hasAttribute("inert"),
    ).toBe(false);
    expect(element.shadowRoot!.activeElement).toBe(
      element.shadowRoot!.querySelector(".light-trigger"),
    );
  });

  it("removes the overlay and closes its panel during finite playback", async () => {
    const { element, context } = await fixture("overlay");
    await open(element);
    context.publish(
      {},
      { ...activeCamera("camera.front"), recordedPlayback: true },
    );
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(".light-trigger")).toBeNull();
    expect(element.shadowRoot!.querySelector(".light-panel")).toBeNull();
    element.presentation = "standard";
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(".light-trigger")).not.toBeNull();
  });

  it("releases the host overlay hold on pointer exit and removal", async () => {
    const { element, context } = await fixture("overlay");
    const release = vi.fn();
    const holdOverlay = vi.fn(() => release);
    context.publish({}, { ...activeCamera("camera.front"), holdOverlay });
    await element.updateComplete;
    const trigger = element.shadowRoot!.querySelector(".light-trigger")!;
    trigger.dispatchEvent(new Event("pointerenter"));
    expect(holdOverlay).toHaveBeenCalledOnce();
    trigger.dispatchEvent(new Event("pointerleave"));
    expect(release).toHaveBeenCalledOnce();
    trigger.dispatchEvent(new Event("pointerenter"));
    await open(element);
    element.remove();
    expect(release).toHaveBeenCalledTimes(2);
  });

  it("validates one or two unique configured light entities", () => {
    const config = {
      cameras: [
        {
          cameraEntityId: "camera.front",
          lights: [{ entityId: "light.one" }, { entityId: "light.two" }],
        },
      ],
    };
    expect(componentDefinition.validateConfig(config)).toMatchObject({
      ...config,
      presentation: "standard",
    });
    for (const lights of [
      [{ entityId: "light.one" }, { entityId: "light.one" }],
      [
        { entityId: "light.one" },
        { entityId: "light.two" },
        { entityId: "light.three" },
      ],
    ])
      expect(() =>
        componentDefinition.validateConfig({
          cameras: [{ cameraEntityId: "camera.front", lights }],
        }),
      ).toThrow("one or two unique light entities");
  });
});

type Service = (
  domain: string,
  service: string,
  data?: Readonly<Record<string, unknown>>,
  target?: Readonly<Record<string, unknown>>,
) => Promise<unknown>;
async function fixture(
  presentation: "standard" | "overlay" | "metadata" = "standard",
  callService: Service = vi.fn(async () => undefined),
) {
  const context = new CameraSessionContext();
  const element = document.createElement(LIGHT_TAG) as LightControlComponent;
  element.cameraSession = context;
  element.presentation = presentation;
  element.cameras = [
    {
      cameraEntityId: "camera.front",
      lights: [
        { entityId: "light.porch", icon: "mdi:coach-lamp" },
        { entityId: "light.yard" },
      ],
    },
    { cameraEntityId: "camera.back", lights: [{ entityId: "light.yard" }] },
  ];
  element.hass = {
    states: {
      "light.porch": {
        entity_id: "light.porch",
        state: "on",
        attributes: { brightness: 51, friendly_name: "Porch" },
      },
      "light.yard": {
        entity_id: "light.yard",
        state: "off",
        attributes: { friendly_name: "Yard" },
      },
    },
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
    hassUrl: (path: string) => path,
  } satisfies HomeAssistant;
  document.body.append(element);
  context.publish({}, activeCamera("camera.front"));
  await element.updateComplete;
  return { element, context, callService };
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
async function open(element: LightControlComponent) {
  element
    .shadowRoot!.querySelector<HTMLButtonElement>(".light-trigger")!
    .click();
  await element.updateComplete;
}
function sliders(element: LightControlComponent) {
  return [
    ...element.shadowRoot!.querySelectorAll("ha-control-slider"),
  ] as (HTMLElement & { value: number; disabled: boolean })[];
}
async function settle(element: LightControlComponent) {
  await element.updateComplete;
  await Promise.resolve();
  await element.updateComplete;
}
async function change(
  element: LightControlComponent,
  slider: HTMLElement,
  type: string,
  value?: number,
) {
  slider.dispatchEvent(new CustomEvent(type, { detail: { value } }));
  await settle(element);
}
async function publish(
  element: LightControlComponent,
  entityId: string,
  state: string,
  brightness?: number,
) {
  element.hass = {
    ...element.hass!,
    states: {
      ...element.hass!.states,
      [entityId]: {
        entity_id: entityId,
        state,
        attributes: {
          friendly_name: entityId === "light.porch" ? "Porch" : "Yard",
          ...(brightness === undefined ? {} : { brightness }),
        },
      },
    },
  };
  await element.updateComplete;
}
