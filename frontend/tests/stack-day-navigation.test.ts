import { describe, expect, it, vi } from "vitest";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import { MediaDateContext } from "../src/stage/media-date-context";
import { DayNavigationController } from "../src/stage/components/activity-stack-navigation/day-navigation.controller";

function setup() {
  const cameraSelection = new CameraSelectionContext();
  const mediaDate = new MediaDateContext();
  mediaDate.select("2026-12-05");
  const owner = {};
  const requestUpdate = vi.fn();
  const config = {
    cameraSelection,
    mediaDate,
    owner,
    targetModuleId: "camera-main",
  };
  const controller = new DayNavigationController(
    {
      addController: vi.fn(),
      removeController: vi.fn(),
      requestUpdate,
      updateComplete: Promise.resolve(true),
    },
    () => config,
  );
  const publish = (activeEntityId: string, activeSelectionId?: string) =>
    cameraSelection.publish(
      "camera-main",
      owner,
      {
        activeEntityId,
        activeSelectionId,
        items: [
          { entityId: "camera.front", label: "Front" },
          { entityId: "camera.back", label: "Back" },
        ],
      },
      vi.fn(),
    );
  publish("camera.front");
  controller.hostConnected();
  return { controller, config, mediaDate, owner, publish, requestUpdate };
}

describe("composed day navigation", () => {
  it("browses nearest retained days without changing the explicit calendar baseline", () => {
    const { controller, mediaDate, owner } = setup();
    mediaDate.publishAvailableDates("camera.front", {}, [
      "2026-12-01",
      "2026-12-05",
      "2026-12-03",
    ]);
    expect(controller.adjacent(-1)).toBe("2026-12-03");
    expect(controller.adjacent(1)).toBeUndefined();
    controller.select(-1);
    expect(controller.date()).toBe("2026-12-03");
    expect(controller.adjacent(-1)).toBe("2026-12-01");
    expect(controller.adjacent(1)).toBe("2026-12-05");
    mediaDate.releaseTemporary(owner);
    expect(controller.date()).toBe("2026-12-05");
    controller.hostDisconnected();
  });

  it("follows group-scoped availability while keeping physical camera dates independent", () => {
    const { controller, mediaDate, owner, publish } = setup();
    publish("camera.front", "group:porch");
    mediaDate.publishAvailableDates("group:porch", {}, [
      "2026-12-02",
      "2026-12-05",
    ]);
    controller.select(-1);
    expect(mediaDate.selectedDate("group:porch")).toBe("2026-12-02");
    expect(mediaDate.selectedDate("camera.front")).toBe("2026-12-05");
    publish("camera.back");
    expect(controller.date()).toBe("2026-12-05");
    expect(controller.availableDates).toEqual([]);
    mediaDate.releaseTemporary(owner);
    controller.hostDisconnected();
  });

  it("keeps the displayed camera's dates until a swipe selection settles", () => {
    const { controller, config, mediaDate, owner, publish } = setup();
    mediaDate.publishAvailableDates("camera.front", {}, [
      "2026-12-03",
      "2026-12-05",
    ]);
    config.cameraSelection.publish(
      "camera-main",
      owner,
      {
        activeEntityId: "camera.back",
        settled: false,
        items: [{ entityId: "camera.back", label: "Back" }],
      },
      vi.fn(),
    );
    expect(controller.adjacent(-1)).toBe("2026-12-03");
    publish("camera.back");
    expect(controller.adjacent(-1)).toBeUndefined();
    controller.hostDisconnected();
  });

  it("does not resubscribe on disconnected updates and reads current state on reconnect", () => {
    const { controller, mediaDate, requestUpdate } = setup();
    controller.hostDisconnected();
    requestUpdate.mockClear();
    controller.hostUpdate();
    mediaDate.select("2026-12-03");
    mediaDate.publishAvailableDates("camera.front", {}, [
      "2026-12-01",
      "2026-12-03",
    ]);
    expect(requestUpdate).not.toHaveBeenCalled();
    controller.hostConnected();
    expect(controller.date()).toBe("2026-12-03");
    expect(controller.adjacent(-1)).toBe("2026-12-01");
    controller.hostDisconnected();
  });
});
