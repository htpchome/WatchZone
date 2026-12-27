import { afterEach, describe, expect, it, vi } from "vitest";

import { CameraSessionContext } from "../src/stage/camera-session-context";
import type { HomeAssistantApi } from "../src/core/home-assistant";

const resolver = vi.hoisted(() => ({
  capability: vi.fn(),
  recallPreset: vi.fn(),
  start: vi.fn(),
}));

vi.mock("../src/providers/ptz-source-resolver", () => ({
  PtzSourceResolver: class {
    public capability = resolver.capability;
    public recallPreset = resolver.recallPreset;
    public start = resolver.start;
  },
}));

import type { PtzComponent } from "../src/stage/components/ptz/ptz";
import { componentDefinition } from "../src/stage/components/ptz";
import "../src/stage/components/ptz/ptz";

describe("PTZ component", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it("stops overlay movement when finite playback begins while retaining standalone panel controls", async () => {
    resolver.capability.mockResolvedValue({
      focus: false,
      pan: true,
      tilt: true,
      zoom: false,
      presets: [],
      supported: true,
    });
    const stop = vi.fn();
    resolver.start.mockResolvedValue(stop);
    const context = new CameraSessionContext(),
      owner = {};
    const element = document.createElement("wzc-ptz") as PtzComponent;
    element.api = api();
    element.cameraSession = context;
    element.cameras = [
      { entityId: "camera.front", provider: "home_assistant" },
    ];
    document.body.append(element);
    context.publish(owner, cameraSession());
    await vi.waitFor(() =>
      expect(element.shadowRoot!.querySelector("button.up")).not.toBeNull(),
    );
    element
      .shadowRoot!.querySelector("button.up")!
      .dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    await vi.waitFor(() => expect(resolver.start).toHaveBeenCalledOnce());
    context.publish(owner, { ...cameraSession(), recordedPlayback: true });
    await element.updateComplete;
    expect(stop).toHaveBeenCalledOnce();
    expect(context.overlayActions("camera.front")).toHaveLength(0);
    expect(element.shadowRoot!.querySelector(".ptz-control")).toBeNull();
    element.presentation = "panel";
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector("button.up")).not.toBeNull();
  });

  it("recalls the sole overlay preset directly without starting movement", async () => {
    const { element } = await presetOverlay(["Front door"]);
    const toggle =
      element.shadowRoot!.querySelector<HTMLButtonElement>(".preset-toggle")!;
    expect(toggle.querySelector("ha-icon")).toHaveProperty("icon", "mdi:home");
    expect(toggle.getAttribute("aria-haspopup")).toBeNull();
    toggle.click();
    await vi.waitFor(() =>
      expect(resolver.recallPreset).toHaveBeenCalledWith(
        element.api,
        "home_assistant",
        "camera.front",
        "Front door",
      ),
    );
    expect(resolver.start).not.toHaveBeenCalled();
    expect(element.shadowRoot!.querySelector(".preset-menu")).toBeNull();
  });

  it("exposes every overlay preset and retires its menu hold on camera replacement", async () => {
    const presets = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];
    const { element, context, owner, session } = await presetOverlay(presets);
    const toggle =
      element.shadowRoot!.querySelector<HTMLButtonElement>(".preset-toggle")!;
    expect(toggle.querySelector("ha-icon")).toHaveProperty(
      "icon",
      "mdi:dots-horizontal",
    );
    toggle.click();
    await element.updateComplete;
    expect(
      element.shadowRoot!.querySelectorAll('[role="menuitem"]'),
    ).toHaveLength(7);
    expect(session.holdOverlay).toHaveBeenCalledOnce();
    context.publish(owner, { ...session, entityId: "camera.back" });
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector(".preset-menu")).toBeNull();
    expect(session.holdOverlay.mock.results[0]!.value).toHaveBeenCalledOnce();
    expect(resolver.recallPreset).not.toHaveBeenCalled();
  });

  it("releases pending recall state across reconnect and ignores its late completion", async () => {
    const { element } = await presetOverlay(["Entrance"]);
    let finishFirst!: () => void, finishSecond!: () => void;
    resolver.recallPreset
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishSecond = resolve;
        }),
      );
    const toggle = () =>
      element.shadowRoot!.querySelector<HTMLButtonElement>(".preset-toggle")!;
    toggle().click();
    await element.updateComplete;
    expect(toggle().disabled).toBe(true);
    element.remove();
    document.body.append(element);
    await vi.waitFor(() => expect(toggle().disabled).toBe(false));
    toggle().click();
    await element.updateComplete;
    finishFirst();
    await element.updateComplete;
    expect(toggle().disabled).toBe(true);
    finishSecond();
    await vi.waitFor(() => expect(toggle().disabled).toBe(false));
  });

  it("renders only supported axes and stops keyboard movement on release", async () => {
    const stopMotion = vi.fn();
    resolver.capability.mockResolvedValue({
      focus: false,
      pan: false,
      presets: [],
      supported: true,
      tilt: true,
      zoom: false,
    });
    resolver.start.mockResolvedValue(stopMotion);
    const context = new CameraSessionContext();
    const element = document.createElement("wzc-ptz") as PtzComponent;
    element.api = api();
    element.cameraSession = context;
    element.cameras = [
      { entityId: "camera.front", provider: "home_assistant" },
    ];
    document.body.append(element);
    context.publish({}, cameraSession());

    await vi.waitFor(() =>
      expect(element.shadowRoot?.querySelectorAll("button.wedge")).toHaveLength(
        2,
      ),
    );
    const up =
      element.shadowRoot?.querySelector<HTMLButtonElement>("button.up");
    expect(up).not.toBeNull();

    up?.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", bubbles: true }),
    );
    await vi.waitFor(() => expect(resolver.start).toHaveBeenCalledOnce());
    up?.dispatchEvent(new KeyboardEvent("keyup", { key: " ", bubbles: true }));

    expect(resolver.start).toHaveBeenCalledWith(
      expect.anything(),
      "home_assistant",
      "camera.front",
      "up",
      expect.any(Function),
    );
    expect(stopMotion).toHaveBeenCalledOnce();
  });

  it("accepts Frigate go2rtc as a runtime PTZ provider", () => {
    expect(
      componentDefinition.validateConfig({
        cameras: [
          {
            entityId: "camera.front",
            provider: "frigate_go2rtc",
          },
        ],
      }),
    ).toEqual({
      cameras: [{ entityId: "camera.front", provider: "frigate_go2rtc" }],
      drawerSide: "right",
      initialState: "open",
      presentation: "overlay",
    });
  });

  it("renders every preset and recalls the last preset in the panel presentation", async () => {
    resolver.capability.mockResolvedValue({
      focus: false,
      pan: true,
      presets: ["One", "Two", "Three", "Four", "Five", "Six", "Seven"],
      supported: true,
      tilt: true,
      zoom: false,
    });
    resolver.recallPreset.mockResolvedValue(undefined);
    const context = new CameraSessionContext();
    const element = document.createElement("wzc-ptz") as PtzComponent;
    const session = cameraSession();
    element.api = api();
    element.cameraSession = context;
    element.cameras = [
      { entityId: "camera.front", provider: "frigate_go2rtc" },
    ];
    element.presentation = "panel";
    document.body.append(element);
    context.publish({}, session);

    await vi.waitFor(() =>
      expect(
        element.shadowRoot?.querySelectorAll("button.ptz-preset"),
      ).toHaveLength(7),
    );
    expect(
      element.shadowRoot?.querySelectorAll("button.center-half"),
    ).toHaveLength(2);
    element.shadowRoot
      ?.querySelector<HTMLButtonElement>("button.ptz-preset:last-child")
      ?.click();

    await vi.waitFor(() =>
      expect(resolver.recallPreset).toHaveBeenCalledWith(
        expect.anything(),
        "frigate_go2rtc",
        "camera.front",
        "Seven",
      ),
    );
    expect(session.holdOverlay).not.toHaveBeenCalled();
  });

  it("resolves active-camera capability through the Frigate provider", async () => {
    resolver.capability.mockResolvedValue({
      focus: false,
      pan: true,
      presets: [],
      supported: true,
      tilt: true,
      zoom: false,
    });
    const context = new CameraSessionContext();
    const element = document.createElement("wzc-ptz") as PtzComponent;
    const homeAssistantApi = api();
    element.api = homeAssistantApi;
    element.cameraSession = context;
    element.cameras = [
      { entityId: "camera.front", provider: "frigate_go2rtc" },
    ];
    document.body.append(element);
    context.publish(
      {},
      {
        ...cameraSession(),
        connection: "frigate_go2rtc",
      },
    );

    await vi.waitFor(() =>
      expect(resolver.capability).toHaveBeenCalledWith(
        homeAssistantApi,
        "frigate_go2rtc",
        "camera.front",
      ),
    );
    expect(element.shadowRoot?.querySelectorAll("button.wedge")).toHaveLength(
      4,
    );
  });

  it("preserves a user expansion after the overlay hides", async () => {
    resolver.capability.mockResolvedValue({
      focus: false,
      pan: true,
      presets: [],
      supported: true,
      tilt: true,
      zoom: false,
    });
    const owner = {};
    const context = new CameraSessionContext();
    const element = document.createElement("wzc-ptz") as PtzComponent;
    element.api = api();
    element.cameraSession = context;
    element.cameras = [
      { entityId: "camera.front", provider: "home_assistant" },
    ];
    element.initialState = "closed";
    document.body.append(element);
    context.publish(owner, cameraSession());

    await vi.waitFor(() =>
      expect(context.overlayActions("camera.front")).toHaveLength(1),
    );
    context.overlayActions("camera.front")[0]!.activate();
    await element.updateComplete;
    expect(
      element.shadowRoot?.querySelector(
        ".pad-center, .center-toggle, .center-hub",
      ),
    ).toBeNull();
    expect(context.overlayActions("camera.front")[0]).toMatchObject({
      active: true,
    });

    context.publish(owner, { ...cameraSession(), overlayVisible: false });
    await element.updateComplete;
    expect(element.expanded).toBe(true);
    expect(
      element.shadowRoot
        ?.querySelector(".ptz-overlay-controls")
        ?.classList.contains("visible"),
    ).toBe(false);
    context.publish(owner, cameraSession());
    await vi.waitFor(() =>
      expect(context.overlayActions("camera.front")[0]?.active).toBe(true),
    );
  });

  it("preserves a user collapse after the overlay hides", async () => {
    resolver.capability.mockResolvedValue({
      focus: false,
      pan: true,
      presets: [],
      supported: true,
      tilt: true,
      zoom: false,
    });
    const owner = {};
    const context = new CameraSessionContext();
    const element = document.createElement("wzc-ptz") as PtzComponent;
    element.api = api();
    element.cameraSession = context;
    element.cameras = [
      { entityId: "camera.front", provider: "home_assistant" },
    ];
    document.body.append(element);
    context.publish(owner, cameraSession());

    await vi.waitFor(() =>
      expect(context.overlayActions("camera.front")[0]?.active).toBe(true),
    );
    context.overlayActions("camera.front")[0]!.activate();
    await element.updateComplete;
    expect(element.expanded).toBe(false);

    context.publish(owner, { ...cameraSession(), overlayVisible: false });
    await element.updateComplete;
    expect(element.expanded).toBe(false);
    expect(
      element.shadowRoot
        ?.querySelector(".ptz-overlay-controls")
        ?.hasAttribute("hidden"),
    ).toBe(true);
    element.remove();
    expect(context.overlayActions("camera.front")).toHaveLength(0);
  });
});

function cameraSession() {
  return {
    available: true,
    connection: "home_assistant" as const,
    entityId: "camera.front",
    holdOverlay: vi.fn(() => vi.fn()),
    muted: true,
    overlayVisible: true,
    revealOverlay: vi.fn(),
    setMuted: vi.fn(),
    setTalkAudioActive: vi.fn(),
    zoomDisplay: vi.fn(),
  };
}

function api(): HomeAssistantApi {
  return {
    identity: { subscribeMessage: vi.fn() },
    callWS: vi.fn(),
    resolveUrl: (path) => path,
    subscribeMessage: vi.fn(),
  };
}

async function presetOverlay(presets: string[]) {
  resolver.capability.mockResolvedValue({
    focus: false,
    pan: true,
    tilt: true,
    zoom: false,
    presets,
    supported: true,
  });
  resolver.recallPreset.mockResolvedValue(undefined);
  const context = new CameraSessionContext(),
    owner = {},
    session = cameraSession();
  const element = document.createElement("wzc-ptz") as PtzComponent;
  element.api = api();
  element.cameraSession = context;
  element.cameras = [{ entityId: "camera.front", provider: "home_assistant" }];
  document.body.append(element);
  context.publish(owner, session);
  await vi.waitFor(() =>
    expect(element.shadowRoot!.querySelector(".preset-toggle")).not.toBeNull(),
  );
  return { element, context, owner, session };
}
