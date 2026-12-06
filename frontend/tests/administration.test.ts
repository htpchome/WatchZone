import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";
import type { AdministrationSettings } from "../src/api/administration";
import type { HomeAssistant } from "../src/core/home-assistant";
import { AdministrationController } from "../src/features/administration/administration.controller";

function fixture() {
  const controllers: ReactiveController[] = [];
  const host = {
    addController: (controller: ReactiveController) =>
      controllers.push(controller),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  };
  const state: AdministrationSettings = {
    entry_id: "one",
    version: "test",
    camera_limit: 12,
    preloaded_cameras: ["camera.front"],
    diagnostic_logging: false,
    preload_status: [],
  };
  const callWS = vi.fn().mockResolvedValue(state);
  const hass = { connection: {}, callWS } as unknown as HomeAssistant;
  return {
    controller: new AdministrationController(host),
    state,
    hass,
    callWS,
  };
}

describe("administration request lifecycle", () => {
  it("ignores late replies after changing entries or disconnecting", async () => {
    const { controller, state, hass, callWS } = fixture();
    let resolve!: (value: AdministrationSettings) => void;
    callWS.mockImplementationOnce(
      () =>
        new Promise<AdministrationSettings>((done) => {
          resolve = done;
        }),
    );
    controller.setContext(hass, "one");
    controller.setContext(hass, "two");
    await vi.waitFor(() => expect(controller.settings).toBeDefined());
    const current = controller.settings;
    resolve({ ...state, preloaded_cameras: ["camera.stale"] });
    await Promise.resolve();
    expect(controller.settings).toBe(current);
    controller.hostDisconnected();
  });

  it("preserves drafts across HA state updates without repeated requests", async () => {
    const { controller, hass, callWS } = fixture();
    controller.setContext(hass, "one");
    await vi.waitFor(() => expect(controller.settings).toBeDefined());
    controller.toggleCamera("camera.back", true);
    controller.setContext({ ...hass }, "one");
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(controller.camerasChanged).toBe(true);
    expect(controller.cameras).toEqual(["camera.front", "camera.back"]);
  });
});
