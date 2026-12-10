import { afterEach, describe, expect, it, vi } from "vitest";
import { RECORDING_TIMELINE_TAG } from "../src/core/constants";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import { CameraSessionContext } from "../src/stage/camera-session-context";
import { CameraPlaybackContext } from "../src/stage/camera-playback-context";
import { MediaDateContext } from "../src/stage/media-date-context";
import type { RecordingTimelineModule } from "../src/stage/modules/recording-timeline/recording-timeline";
import "../src/stage/modules/recording-timeline/recording-timeline";

const { loadHistory } = vi.hoisted(() => ({
  loadHistory: vi.fn(async () => undefined),
}));
vi.mock("../src/features/media-viewer", () => ({
  loadRecordingHistoryPresentation: loadHistory,
}));

describe("recording Timeline module lifecycle", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    loadHistory.mockClear();
  });

  it("does not restart lazy loading or subscriptions after a retained off-DOM update", async () => {
    const selection = new CameraSelectionContext();
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    const session = new CameraSessionContext();
    session.recordingPlayback = new CameraPlaybackContext();
    const subscribe = vi.spyOn(session, "subscribe");
    const callWS = vi.fn().mockResolvedValue({ days: [], hours: [] });
    const module = document.createElement(
      RECORDING_TIMELINE_TAG,
    ) as RecordingTimelineModule;
    Object.assign(module, {
      api: {
        callWS,
        locale: { language: "en", time_zone: "UTC" },
      } as unknown as HomeAssistantApi,
      cameraSelection: selection,
      cameraSession: session,
      mediaDate: new MediaDateContext(),
      targetModuleId: "camera-module",
    });
    document.body.append(module);
    await vi.waitFor(() => expect(loadHistory).toHaveBeenCalledOnce());
    await module.updateComplete;
    await Promise.resolve();
    expect(subscribe).toHaveBeenCalledOnce();
    module.remove();
    await Promise.resolve();
    const queryCount = callWS.mock.calls.length;
    module.mediaDateOwner = {};
    module.requestUpdate();
    await module.updateComplete;
    await Promise.resolve();
    await Promise.resolve();
    expect(loadHistory).toHaveBeenCalledOnce();
    expect(subscribe).toHaveBeenCalledOnce();
    expect(callWS).toHaveBeenCalledTimes(queryCount);
  });
});
