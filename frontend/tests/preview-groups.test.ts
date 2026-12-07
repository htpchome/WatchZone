import { describe, expect, it, vi } from "vitest";
import { PreviewGroupsController } from "../src/stage/modules/camera-preview/preview-groups.controller";
import { createDefaultCameraConfig } from "../src/core/config";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { CameraGroupListResult } from "../src/api/camera-groups";

const result: CameraGroupListResult = {
  revision: 1,
  can_manage: true,
  scopes: [],
  groups: [
    {
      id: "custom:front",
      name: "Front",
      source: "custom",
      entity_ids: ["camera.front", "camera.outside_card"],
      unmapped_count: 0,
      can_edit: true,
    },
    {
      id: "custom:other",
      name: "Other",
      source: "custom",
      entity_ids: ["camera.other"],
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
  const failed = vi.fn();
  const client: HomeAssistantApi = {
    identity: { subscribeMessage: vi.fn() },
    callWS: vi.fn().mockResolvedValue(result),
    resolveUrl: (path) => path,
    subscribeMessage: vi.fn(),
  };
  const controller = new PreviewGroupsController(host, failed);
  controller.hostConnected();
  return { controller, client, failed, host };
}

describe("Preview group selection", () => {
  it("omits groups outside the card, retains camera references and returns to All when selected group is removed", async () => {
    const { controller, client } = setup();
    controller.configure(client, ["camera.front", "camera.back"]);
    await vi.waitFor(() => expect(controller.groups).toHaveLength(1));
    const cameras = [
      createDefaultCameraConfig("camera.front"),
      createDefaultCameraConfig("camera.back"),
    ];
    expect(controller.filter(cameras)).toBe(cameras);
    controller.select("custom:front");
    expect(controller.filter(cameras)).toEqual([cameras[0]]);
    expect(controller.filter(cameras)[0]).toBe(cameras[0]);
    vi.mocked(client.callWS).mockResolvedValueOnce({ ...result, groups: [] });
    await controller.refresh();
    expect(controller.selectedId).toBe("");
    expect(controller.filter(cameras)).toBe(cameras);
    controller.hostDisconnected();
  });

  it("uses per-group membership order without replacing camera objects", async () => {
    const { controller, client } = setup();
    vi.mocked(client.callWS).mockResolvedValue({
      ...result,
      groups: [
        {
          ...result.groups[0],
          entity_ids: ["camera.back", "camera.front", "camera.outside_card"],
        },
      ],
    });
    controller.configure(client, ["camera.front", "camera.back"]);
    await vi.waitFor(() => expect(controller.groups).toHaveLength(1));
    const cameras = [
      createDefaultCameraConfig("camera.front"),
      createDefaultCameraConfig("camera.back"),
    ];
    controller.select("custom:front");
    const ordered = controller.filter(cameras);
    expect(ordered).toEqual([cameras[1], cameras[0]]);
    expect(ordered[0]).toBe(cameras[1]);
    controller.configure(undefined, ["camera.front", "camera.back"]);
    expect(controller.groups).toEqual([]);
    expect(controller.filter(cameras)).toBe(cameras);
    const calls = vi.mocked(client.callWS).mock.calls.length;
    await controller.refresh();
    expect(client.callWS).toHaveBeenCalledTimes(calls);
    controller.hostDisconnected();
  });

  it("shows only card-selected backend groups and immediately clears excluded selection", async () => {
    const { controller, client } = setup();
    controller.configure(
      client,
      ["camera.front", "camera.other"],
      ["custom:front"],
    );
    await vi.waitFor(() =>
      expect(controller.groups.map((group) => group.id)).toEqual([
        "custom:front",
      ]),
    );
    controller.select("custom:front");
    controller.configure(
      client,
      ["camera.front", "camera.other"],
      ["custom:other", "custom:missing"],
    );
    expect(controller.selectedId).toBe("");
    expect(controller.groups).toEqual([]);
    await vi.waitFor(() =>
      expect(controller.groups.map((group) => group.id)).toEqual([
        "custom:other",
      ]),
    );
    const calls = vi.mocked(client.callWS).mock.calls.length;
    controller.configure(client, ["camera.front", "camera.other"], []);
    await controller.refresh();
    expect(controller.groups).toEqual([]);
    expect(client.callWS).toHaveBeenCalledTimes(calls);
    controller.hostDisconnected();
  });

  it("ignores stale requests and late disconnect completions", async () => {
    const { controller, client, failed, host } = setup();
    let old: ((value: CameraGroupListResult) => void) | undefined;
    vi.mocked(client.callWS).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          old = resolve as typeof old;
        }),
    );
    controller.configure(client, ["camera.front"]);
    controller.configure(client, ["camera.other"]);
    await vi.waitFor(() =>
      expect(controller.groups[0]?.id).toBe("custom:other"),
    );
    old?.(result);
    await Promise.resolve();
    expect(controller.groups[0]?.id).toBe("custom:other");
    let late: (() => void) | undefined;
    vi.mocked(client.callWS).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = () => resolve(result as never);
        }),
    );
    void controller.refresh();
    controller.hostDisconnected();
    const updates = host.requestUpdate.mock.calls.length;
    late?.();
    await Promise.resolve();
    expect(host.requestUpdate).toHaveBeenCalledTimes(updates);
    expect(failed).not.toHaveBeenCalled();
  });
});
