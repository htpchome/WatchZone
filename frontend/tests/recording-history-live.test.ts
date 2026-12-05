import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RECORDING_HISTORY_TAG,
  type RecordingHistoryRequest,
} from "../src/core/recording-history";
import { homeAssistantDateKey } from "../src/core/date-time";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { RecordingHistory } from "../src/features/media-viewer/recording-history";
import "../src/features/media-viewer/recording-history";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
async function open() {
  const onPlayback = vi.fn<RecordingHistoryRequest["onPlayback"]>();
  const unsubscribe = vi.fn();
  const element = document.createElement(
    RECORDING_HISTORY_TAG,
  ) as RecordingHistory;
  element.api = {
    locale: { language: "en", time_zone: "UTC" },
    callWS: vi.fn().mockResolvedValue({ items: [] }),
  } as unknown as HomeAssistantApi;
  const selectDate = vi.fn();
  element.request = {
    initialView: "timeline",
    onPlayback,
    binding: {
      snapshot: () => ({
        entityId: "camera.front",
        cameraLabel: "Front",
        selectedDate: homeAssistantDateKey(
          Date.now() / 1000,
          element.api?.locale,
        ),
        availableDates: [],
        hours: [],
        loading: false,
      }),
      subscribe: () => unsubscribe,
      selectDate,
    },
  };
  document.body.append(element);
  await element.updateComplete;
  return { element, onPlayback, unsubscribe, selectDate };
}
describe("inline history media ownership", () => {
  it("opens today's timeline in the main Live view without creating another player or overlay", async () => {
    const { element, onPlayback, selectDate } = await open();
    expect(onPlayback).toHaveBeenLastCalledWith(undefined);
    expect(
      element.shadowRoot!.querySelector(
        "dialog,canvas,wzc-recorded-video-player,wzc-recording-navigation",
      ),
    ).toBeNull();
    expect(element.shadowRoot!.querySelector("wzc-timeline")).not.toBeNull();
    expect(selectDate).not.toHaveBeenCalled();
  });
  it("changes views in place and releases the main finite presentation on list views and disconnect", async () => {
    const { element, onPlayback, unsubscribe } = await open();
    const request = element.request;
    element.view = "details";
    await element.updateComplete;
    expect(element.request).toBe(request);
    expect(
      element.shadowRoot!.querySelector("wzc-recording-history-list"),
    ).not.toBeNull();
    expect(onPlayback).toHaveBeenLastCalledWith(undefined);
    element.remove();
    await Promise.resolve();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(onPlayback).toHaveBeenLastCalledWith(undefined);
  });
  it("preserves media ownership and day subscriptions through a synchronous Stage move", async () => {
    const { element, onPlayback, unsubscribe } = await open();
    const request = element.request;
    const destination = document.createElement("section");
    document.body.append(destination);
    onPlayback.mockClear();
    destination.append(element);
    await Promise.resolve();
    await element.updateComplete;
    expect(element.request).toBe(request);
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(onPlayback).not.toHaveBeenCalled();
    element.remove();
    await Promise.resolve();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(onPlayback).toHaveBeenCalledWith(undefined);
  });
});
