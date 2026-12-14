import { describe, expect, it } from "vitest";
import {
  cameraLabel,
  navigationPresentations,
  navigationSelectionItems,
} from "../src/core/camera-navigation";
import type { HomeAssistant } from "../src/core/home-assistant";

describe("shared camera navigation model", () => {
  it("retains known friendly names across views and uses the same fallback after removal", () => {
    const connection = {};
    const hass = {
      connection,
      states: {
        "camera.front_door": {
          attributes: { friendly_name: "Front entrance" },
        },
      },
    } as unknown as HomeAssistant;
    expect(cameraLabel(hass, "camera.front_door")).toBe("Front entrance");
    const removed = { ...hass, states: {} };
    expect(cameraLabel(removed, "camera.front_door")).toBe("Front entrance");
    expect(cameraLabel(removed, "camera.front_door", "Custom title")).toBe(
      "Custom title",
    );
    expect(
      cameraLabel(
        { ...removed, connection: {} } as HomeAssistant,
        "camera.front_door",
      ),
    ).toBe("Front Door");
  });
  it("keeps group identity, physical member names and strongest activity in one selector model", () => {
    const cameras = [
      { entityId: "camera.a", label: "Driveway" },
      { entityId: "camera.b", label: "Porch" },
      { entityId: "camera.c", label: "Hall" },
    ];
    const presentations = navigationPresentations(cameras, [
      {
        id: "camera.a",
        label: "Group A/B",
        mainEntityId: "camera.a",
        secondaryEntityId: "camera.b",
        layout: "side_by_side",
      },
    ]);
    const items = navigationSelectionItems(presentations, (id) =>
      id === "camera.b" ? "alert" : "detection",
    );
    expect(items.map((item) => item.label)).toEqual(["Group A/B", "Hall"]);
    expect(items[0]).toMatchObject({
      entityIds: ["camera.a", "camera.b"],
      entityLabels: cameras.slice(0, 2),
      activity: "alert",
    });
  });
});
