import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RECORDING_HISTORY_TAG,
  type RecordingHistoryRequest,
} from "../src/core/recording-history";
import { TIMELINE_CHANGE_EVENT } from "../src/core/timeline";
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
  it.each(["details", "events"] as const)(
    "starts Live after changing cameras in %s then entering Timeline",
    async (view) => {
      const { element, onPlayback } = await open();
      let snapshot = element.request!.binding.snapshot();
      const listeners = new Set<() => void>();
      element.request = {
        ...element.request!,
        binding: {
          snapshot: () => snapshot,
          subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
          selectDate: (date) => {
            snapshot = { ...snapshot, selectedDate: date };
            for (const listener of listeners) listener();
          },
        },
      };
      await element.updateComplete;
      element.view = view;
      await element.updateComplete;
      snapshot = {
        ...snapshot,
        entityId: "camera.back",
        selectedDate: "2026-12-04",
        loading: true,
      };
      for (const listener of listeners) listener();
      await element.updateComplete;
      element.view = "timeline";
      await element.updateComplete;
      expect(onPlayback).toHaveBeenLastCalledWith(undefined);
      const rail = element.shadowRoot!.querySelector("wzc-timeline")!;
      expect(rail.shadowRoot!.querySelector(".time")?.textContent).toBe("Live");
      expect(snapshot.selectedDate).toBe(
        homeAssistantDateKey(Date.now() / 1000, element.api?.locale),
      );
    },
  );

  it("returns a newly selected camera directly to Live instead of midnight", async () => {
    const { element, onPlayback } = await open();
    let snapshot = element.request!.binding.snapshot();
    const listeners = new Set<() => void>();
    const selectDate = vi.fn((date: string) => {
      snapshot = { ...snapshot, selectedDate: date };
      for (const listener of listeners) listener();
    });
    element.request = {
      ...element.request!,
      binding: {
        snapshot: () => snapshot,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        selectDate,
      },
    };
    await element.updateComplete;
    element.dispatchEvent(
      new CustomEvent(TIMELINE_CHANGE_EVENT, {
        detail: {
          phase: "commit",
          timestamp: Date.now() / 1000 - 60,
          live: false,
        },
      }),
    );
    expect(onPlayback.mock.lastCall?.[0]).toBeDefined();
    snapshot = {
      ...snapshot,
      entityId: "camera.back",
      selectedDate: "2026-12-04",
    };
    for (const listener of listeners) listener();
    await element.updateComplete;
    expect(onPlayback).toHaveBeenLastCalledWith(undefined);
    const rail = element.shadowRoot!.querySelector("wzc-timeline")!;
    expect(rail.shadowRoot!.querySelector(".time")?.textContent).toBe("Live");
    expect(selectDate).toHaveBeenLastCalledWith(
      homeAssistantDateKey(Date.now() / 1000, element.api?.locale),
    );
  });
});
