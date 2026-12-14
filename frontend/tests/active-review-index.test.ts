import { expect, it, vi } from "vitest";
import { ActiveCameraReviewIndexController } from "../src/stage/activity/active-camera-review-index.controller";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import type { HomeAssistantApi } from "../src/core/home-assistant";

it("discards a late old-camera index failure before reporting any notice", async () => {
  const selection = new CameraSelectionContext();
  let rejectFront!: (error: Error) => void;
  const oldRequest = new Promise((_, reject) => {
    rejectFront = reject;
  });
  const api = {
    identity: {},
    locale: { language: "en" },
    callWS: vi.fn(async (message: Record<string, unknown>) => {
      if (
        message.entity_id === "camera.front" &&
        message.type === "camera_optics/reviews/list"
      )
        return oldRequest;
      return message.type === "camera_optics/reviews/dates"
        ? { dates: [] }
        : { items: [] };
    }),
  } as unknown as HomeAssistantApi;
  const onError = vi.fn();
  const controller = new ActiveCameraReviewIndexController(
    {
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    },
    () => ({
      api,
      cameraSelection: selection,
      targetModuleId: "camera",
      historyDays: 5,
    }),
    onError,
  );
  controller.hostConnected();
  const publish = (entityId: string) =>
    selection.publish(
      "camera",
      {},
      { activeEntityId: entityId, items: [{ entityId, label: entityId }] },
      () => undefined,
    );
  publish("camera.front");
  publish("camera.back");
  await vi.waitFor(() => expect(controller.loading).toBe(false));
  rejectFront(new Error("Old camera failed"));
  await Promise.resolve();
  await Promise.resolve();
  expect(onError).not.toHaveBeenCalled();
  expect(controller.items).toEqual([]);
  controller.hostDisconnected();
});
