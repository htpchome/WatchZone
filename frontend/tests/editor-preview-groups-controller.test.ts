import { describe, expect, it, vi } from "vitest";
import { PreviewGroupsEditorController } from "../src/editor/preview-groups.controller";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { CameraGroupListResult } from "../src/api/camera-groups";

const listing: CameraGroupListResult = {
  revision: 1,
  can_manage: true,
  scopes: [],
  groups: [
    {
      id: "custom:one",
      name: "First",
      source: "custom",
      entity_ids: ["camera.one"],
      unmapped_count: 0,
      can_edit: true,
    },
  ],
};
function setup() {
  const host = {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  };
  const api: HomeAssistantApi = {
    identity: { subscribeMessage: vi.fn() },
    callWS: vi.fn().mockResolvedValue(listing),
    subscribeMessage: vi.fn(),
    resolveUrl: (path) => path,
  };
  const error = vi.fn();
  const controller = new PreviewGroupsEditorController(host, error);
  controller.hostConnected();
  return { host, api, error, controller };
}
describe("Preview editor group catalog", () => {
  it("loads only on disclosure, skips typing updates and refreshes on deliberate reentry", async () => {
    const { api, controller } = setup();
    controller.configure(api, ["camera.one"], false);
    expect(api.callWS).not.toHaveBeenCalled();
    controller.configure(api, ["camera.one"], true);
    await vi.waitFor(() => expect(controller.loading).toBe(false));
    expect(api.callWS).toHaveBeenCalledTimes(1);
    for (let index = 0; index < 20; index++)
      controller.configure({ ...api }, ["camera.one"], true);
    expect(api.callWS).toHaveBeenCalledTimes(1);
    controller.configure(api, ["camera.one"], false);
    controller.configure(api, ["camera.one"], true);
    await vi.waitFor(() => expect(controller.loading).toBe(false));
    expect(api.callWS).toHaveBeenCalledTimes(2);
  });
  it("preserves the last usable catalog during refresh and permits an explicit retry without loops", async () => {
    const { api, controller, error } = setup();
    controller.configure(api, ["camera.one"], true);
    await vi.waitFor(() => expect(controller.groups).toHaveLength(1));
    vi.mocked(api.callWS).mockRejectedValueOnce(
      new Error("private upstream URL"),
    );
    controller.configure(api, ["camera.one"], false);
    controller.configure(api, ["camera.one"], true);
    await vi.waitFor(() => expect(controller.failed).toBe(true));
    expect(controller.groups).toEqual(listing.groups);
    expect(error).toHaveBeenCalledTimes(1);
    for (let index = 0; index < 20; index++)
      controller.configure(api, ["camera.one"], true);
    expect(api.callWS).toHaveBeenCalledTimes(2);
    controller.retry();
    await vi.waitFor(() => expect(controller.failed).toBe(false));
    expect(api.callWS).toHaveBeenCalledTimes(3);
  });
  it("ignores old connection and old camera-scope replies", async () => {
    const { api, controller, error } = setup();
    let finish!: (value: unknown) => void;
    vi.mocked(api.callWS).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    controller.configure(api, ["camera.old"], true);
    const next = {
      ...api,
      identity: { subscribeMessage: vi.fn() },
      callWS: vi.fn().mockResolvedValue({ ...listing, groups: [] }),
    };
    controller.configure(next, ["camera.new"], true);
    await vi.waitFor(() => expect(controller.loading).toBe(false));
    finish(listing);
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.groups).toEqual([]);
    expect(error).not.toHaveBeenCalled();
  });
  it("rejects detached completions and restarts a canceled query on reentry", async () => {
    const { api, controller, error } = setup();
    let finish!: (value: unknown) => void;
    vi.mocked(api.callWS).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    controller.configure(api, ["camera.one"], true);
    controller.hostDisconnected();
    finish(listing);
    await Promise.resolve();
    await Promise.resolve();
    expect(controller.groups).toEqual([]);
    expect(error).not.toHaveBeenCalled();
    controller.hostConnected();
    controller.configure(api, ["camera.one"], true);
    await vi.waitFor(() => expect(controller.groups).toHaveLength(1));
    expect(api.callWS).toHaveBeenCalledTimes(2);
  });
});
