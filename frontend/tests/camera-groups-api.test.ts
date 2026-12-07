import { describe, expect, it, vi } from "vitest";
import { deleteCameraGroup, saveCameraGroup } from "../src/api/camera-groups";
import type { HomeAssistantApi } from "../src/core/home-assistant";

function api(): HomeAssistantApi {
  return {
    identity: { subscribeMessage: vi.fn() },
    callWS: vi.fn().mockResolvedValue({ revision: 2, id: "custom:one" }),
    resolveUrl: (path) => path,
    subscribeMessage: vi.fn(),
  };
}

describe("shared camera-group mutations", () => {
  it("uses group_id on the wire and preserves ordered membership", async () => {
    const client = api();
    await saveCameraGroup(client, {
      revision: 1,
      id: "custom:one",
      name: "Front",
      entity_ids: ["camera.back", "camera.front"],
    });
    expect(client.callWS).toHaveBeenCalledWith({
      type: "camera_optics/camera_groups/save",
      revision: 1,
      group_id: "custom:one",
      name: "Front",
      entity_ids: ["camera.back", "camera.front"],
    });
    await deleteCameraGroup(client, 2, "custom:one");
    expect(client.callWS).toHaveBeenLastCalledWith({
      type: "camera_optics/camera_groups/delete",
      revision: 2,
      group_id: "custom:one",
    });
  });

  it("propagates rejected writes without acknowledging a save", async () => {
    const client = api();
    vi.mocked(client.callWS).mockRejectedValueOnce(
      new Error("revision conflict"),
    );
    await expect(deleteCameraGroup(client, 1, "custom:one")).rejects.toThrow(
      "revision conflict",
    );
    expect(client.callWS).toHaveBeenCalledOnce();
  });
});
