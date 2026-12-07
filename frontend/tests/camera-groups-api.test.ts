import { describe, expect, it, vi } from "vitest";
import {
  deleteCameraGroup,
  saveCameraGroup,
  subscribeCameraGroupChanges,
} from "../src/api/camera-groups";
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
  it("uses group_id on the wire and invalidates readers only in the same HA connection", async () => {
    const first = api(),
      other = api(),
      sameConnection = { ...first };
    const changed = vi.fn(),
      unrelated = vi.fn();
    const unsubscribe = subscribeCameraGroupChanges(first, changed);
    const stopOther = subscribeCameraGroupChanges(other, unrelated);
    await saveCameraGroup(sameConnection, {
      revision: 1,
      id: "custom:one",
      name: "Front",
      entity_ids: ["camera.front"],
    });
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(first.callWS).toHaveBeenCalledWith({
      type: "camera_optics/camera_groups/save",
      revision: 1,
      group_id: "custom:one",
      name: "Front",
      entity_ids: ["camera.front"],
    });
    expect(unrelated).not.toHaveBeenCalled();
    unsubscribe();
    await deleteCameraGroup(first, 2, "custom:one");
    expect(first.callWS).toHaveBeenLastCalledWith({
      type: "camera_optics/camera_groups/delete",
      revision: 2,
      group_id: "custom:one",
    });
    expect(changed).toHaveBeenCalledOnce();
    stopOther();
  });

  it("does not publish a shared-data change when the server rejects the write", async () => {
    const client = api();
    const changed = vi.fn();
    const unsubscribe = subscribeCameraGroupChanges(client, changed);
    vi.mocked(client.callWS).mockRejectedValueOnce(
      new Error("revision conflict"),
    );
    await expect(deleteCameraGroup(client, 1, "custom:one")).rejects.toThrow(
      "revision conflict",
    );
    expect(changed).not.toHaveBeenCalled();
    unsubscribe();
  });
});
