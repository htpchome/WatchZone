import { afterEach, describe, expect, it, vi } from "vitest";
import { RECORDINGS_TAG } from "../src/core/constants";
import { RECORDING_NAVIGATION_EVENT } from "../src/core/recording-history";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import { MediaDateContext } from "../src/stage/media-date-context";
import type { RecordingsModule } from "../src/stage/modules/recordings/recordings";
import "../src/stage/modules/recordings/recordings";

describe("recording day browsing lifecycle", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  async function fixture(explicitDate?: string) {
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 9, 12));
    const selection = new CameraSelectionContext();
    const date = new MediaDateContext();
    if (explicitDate) date.select(explicitDate);
    const callWS = vi.fn().mockResolvedValue({
      days: ["2026-11-07", "2026-11-08", "2026-11-09"],
      hours: [],
    });
    const module = document.createElement(RECORDINGS_TAG) as RecordingsModule;
    module.api = {
      callWS,
      locale: { language: "en", time_zone: "UTC" },
    } as unknown as HomeAssistantApi;
    module.cameraSelection = selection;
    module.mediaDate = date;
    module.targetModuleId = "camera-module";
    const publish = (entityId: string) =>
      selection.publish(
        "camera-module",
        {},
        {
          activeEntityId: entityId,
          items: [
            { entityId: "camera.front", label: "Front" },
            { entityId: "camera.back", label: "Back" },
          ],
        },
        vi.fn(),
      );
    document.body.append(module);
    publish("camera.front");
    await vi.waitFor(() =>
      expect(
        module.shadowRoot?.querySelector("wzc-recording-navigation"),
      ).not.toBeNull(),
    );
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "camera_optics/recordings/list",
          selected_date: explicitDate ?? "2026-11-09",
        }),
      ),
    );
    await module.updateComplete;
    const previous = () =>
      module.dispatchEvent(
        new CustomEvent(RECORDING_NAVIGATION_EVENT, {
          detail: { kind: "day", direction: -1 },
          bubbles: true,
          composed: true,
        }),
      );
    return { module, date, callWS, publish, previous };
  }

  it("shows the arrow-selected date while Recordings remains active and resets after leaving it", async () => {
    const { module, date, previous } = await fixture();
    previous();
    expect(date.selectedDate("camera.front")).toBe("2026-11-08");
    module.remove();
    await Promise.resolve();
    expect(date.selectedDate("camera.front")).toBeUndefined();
  });

  it("resets temporary browsing on a camera switch and does not restore it when returning", async () => {
    const { date, publish, previous } = await fixture();
    previous();
    expect(date.selectedDate("camera.front")).toBe("2026-11-08");
    publish("camera.back");
    expect(date.selectedDate("camera.front")).toBeUndefined();
    expect(date.selectedDate("camera.back")).toBeUndefined();
    publish("camera.front");
    expect(date.selectedDate("camera.front")).toBeUndefined();
  });

  it("restores the explicit calendar date across cameras and module changes after temporary arrow browsing", async () => {
    const { module, date, publish, previous, callWS } =
      await fixture("2026-11-08");
    previous();
    expect(date.selectedDate("camera.front")).toBe("2026-11-07");
    publish("camera.back");
    expect(date.selectedDate("camera.front")).toBe("2026-11-08");
    expect(date.selectedDate("camera.back")).toBe("2026-11-08");
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_id: "camera.back",
          selected_date: "2026-11-08",
        }),
      ),
    );
    module.remove();
    await Promise.resolve();
    expect(date.selectedDate("camera.front")).toBe("2026-11-08");
    expect(date.selectedDate("camera.back")).toBe("2026-11-08");
  });

  it("keeps temporary browsing through a synchronous responsive DOM reparent", async () => {
    const { module, date, previous } = await fixture();
    previous();
    module.remove();
    document.body.append(module);
    await module.updateComplete;
    await Promise.resolve();
    expect(date.selectedDate("camera.front")).toBe("2026-11-08");
  });

  it("retries an interrupted current-day request after leaving and returning instead of retaining its canceled key", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 9, 12));
    let finishOld!: (value: { days: string[]; hours: [] }) => void;
    const oldRequest = new Promise<{ days: string[]; hours: [] }>((resolve) => {
      finishOld = resolve;
    });
    const callWS = vi
      .fn()
      .mockImplementationOnce(() => oldRequest)
      .mockResolvedValue({ days: ["2026-11-08", "2026-11-09"], hours: [] });
    const selection = new CameraSelectionContext();
    const date = new MediaDateContext();
    const module = document.createElement(RECORDINGS_TAG) as RecordingsModule;
    module.api = {
      callWS,
      locale: { language: "en", time_zone: "UTC" },
    } as unknown as HomeAssistantApi;
    module.cameraSelection = selection;
    module.mediaDate = date;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(1));
    module.remove();
    await Promise.resolve();
    document.body.append(module);
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));
    expect(callWS).toHaveBeenLastCalledWith(
      expect.objectContaining({ selected_date: "2026-11-09" }),
    );
    const navigation = () =>
      module.shadowRoot?.querySelector("wzc-recording-navigation") as
        (HTMLElement & { previousDate?: string }) | null;
    await vi.waitFor(() =>
      expect(navigation()?.previousDate).toBe("2026-11-08"),
    );
    finishOld({ days: ["2026-11-01"], hours: [] });
    await oldRequest;
    await Promise.resolve();
    await module.updateComplete;
    expect(navigation()?.previousDate).toBe("2026-11-08");
  });

  it("retains a completed current-day query across reconnect without fetching the same day again", async () => {
    const { module, callWS } = await fixture();
    expect(callWS).toHaveBeenCalledTimes(1);
    module.remove();
    await Promise.resolve();
    document.body.append(module);
    await module.updateComplete;
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(1);
  });
});
