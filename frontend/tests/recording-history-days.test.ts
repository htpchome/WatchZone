import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecordingHour, RecordingWindow } from "../src/api/recordings";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { RecordingHistorySnapshot } from "../src/core/recording-history";
import { RECORDING_HISTORY_TAG } from "../src/core/recording-history";
import { TIMELINE_CHANGE_EVENT } from "../src/core/timeline";
import type { RecordingHistory } from "../src/features/media-viewer/recording-history";
import type { TimelineControl } from "../src/ui/timeline";
import type { RecordedVideoPlayer } from "../src/features/media-viewer/recorded-video-player";
import "../src/features/media-viewer/recording-history";
import {
  RecordingAvailabilityWindow,
  recordingDayStart,
} from "../src/features/media-viewer/recording-history/availability";

const locale = { language: "en", time_zone: "America/Chicago" };
const seconds = (value: string) => Date.parse(value) / 1000;

function recordingHour(start: number, end: number, id: string): RecordingHour {
  return {
    id,
    camera: "front",
    start_time: start,
    end_time: end,
    duration: end - start,
    timeline_start_time: start,
    timeline_end_time: end,
    download_url: "/recording.mp4",
    playback_sources: [],
    preferred_transport: "file",
    revision: id,
    markers: [],
    spans: [{ start_time: start, end_time: end, media_offset: 0 }],
    selection_start_time: start,
    selection_end_time: end,
    selection_spans: [{ start_time: start, end_time: end }],
  };
}

function snapshot(
  date: string,
  dates: readonly string[],
  hours: readonly RecordingHour[] = [],
  loading = false,
): RecordingHistorySnapshot {
  return {
    entityId: "camera.front",
    cameraLabel: "Front",
    selectedDate: date,
    availableDates: dates,
    hours,
    loading,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("recording history civil days and bounded adjacent availability", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["2026-03-08", "2026-03-09", "2026-03-08T06:00:00Z", 23],
    ["2026-11-01", "2026-11-02", "2026-11-01T05:00:00Z", 25],
  ] as const)(
    "uses the actual %s midnight and its DST day length",
    (date, next, start, hours) => {
      expect(recordingDayStart(date, locale)).toBe(seconds(start));
      expect(
        recordingDayStart(next, locale) - recordingDayStart(date, locale),
      ).toBe(hours * 3600);
    },
  );

  it("makes yesterday available immediately after midnight and preserves it through the selected-day loading echo", async () => {
    const now = seconds("2026-12-05T06:02:00Z");
    vi.spyOn(Date, "now").mockReturnValue(now * 1000);
    const yesterday = recordingHour(now - 3720, now - 120, "yesterday");
    const today = recordingHour(now - 120, now, "today");
    const callWS = vi.fn().mockResolvedValue({
      days: ["2026-12-04", "2026-12-05"],
      hours: [yesterday],
    });
    const api = { locale, callWS } as unknown as HomeAssistantApi;
    const availability = new RecordingAvailabilityWindow(() => api, vi.fn());
    availability.configure(
      snapshot("2026-12-05", ["2026-12-04", "2026-12-05"], [today]),
    );
    await vi.waitFor(() =>
      expect(availability.hasDay("2026-12-04")).toBe(true),
    );
    expect(availability.bounds()).toEqual({
      start: seconds("2026-12-04T06:00:00Z"),
      end: now,
      liveAvailable: true,
    });
    expect(availability.hours().map((hour) => hour.id)).toEqual([
      "yesterday",
      "today",
    ]);
    availability.configure(
      snapshot("2026-12-04", ["2026-12-04", "2026-12-05"], [], true),
      now - 180,
    );
    expect(availability.hours().map((hour) => hour.id)).toEqual([
      "yesterday",
      "today",
    ]);
    expect(callWS).toHaveBeenCalledOnce();
    availability.disconnect();
  });

  it("opens during a fast day switch without treating pending data as an empty timeline", async () => {
    const result = deferred<RecordingWindow>();
    const api = {
      locale,
      callWS: vi.fn(() => result.promise),
    } as unknown as HomeAssistantApi;
    const availability = new RecordingAvailabilityWindow(() => api, vi.fn());
    const time = seconds("2026-12-05T06:01:00Z");
    availability.configure(
      snapshot("2026-12-05", ["2026-12-04", "2026-12-05"], [], true),
      time,
    );
    expect(availability.hasDay("2026-12-05")).toBe(false);
    expect(availability.bounds().start).toBe(seconds("2026-12-04T06:00:00Z"));
    result.resolve({
      days: ["2026-12-04", "2026-12-05"],
      hours: [recordingHour(time - 3660, time - 60, "previous")],
    });
    await vi.waitFor(() =>
      expect(availability.hasDay("2026-12-04")).toBe(true),
    );
    availability.configure(
      snapshot(
        "2026-12-05",
        ["2026-12-04", "2026-12-05"],
        [recordingHour(time - 60, time + 60, "selected")],
      ),
      time,
    );
    expect(availability.hours().map((hour) => hour.id)).toEqual([
      "previous",
      "selected",
    ]);
    availability.disconnect();
  });

  it("limits rapid multi-day travel to two requests and the latest three-day window", async () => {
    const dates = Array.from(
      { length: 30 },
      (_, index) => `2026-11-${String(index + 1).padStart(2, "0")}`,
    );
    const pending: { date: string; resolve(value: RecordingWindow): void }[] =
      [];
    let active = 0,
      maximum = 0;
    const callWS = vi.fn((message: { selected_date: string }) => {
      active += 1;
      maximum = Math.max(maximum, active);
      const result = deferred<RecordingWindow>();
      pending.push({
        date: message.selected_date,
        resolve: (value) => {
          active -= 1;
          result.resolve(value);
        },
      });
      return result.promise;
    });
    const api = { locale, callWS } as unknown as HomeAssistantApi;
    const availability = new RecordingAvailabilityWindow(() => api, vi.fn());
    availability.configure(snapshot("2026-11-20", dates));
    for (let day = 1; day <= 18; day++)
      availability.ensure(
        seconds(`2026-11-${String(day).padStart(2, "0")}T18:00:00Z`),
      );
    expect(pending).toHaveLength(2);
    for (const request of pending.slice())
      request.resolve({
        days: dates,
        hours: [
          recordingHour(
            seconds(`${request.date}T06:00:00Z`),
            seconds(`${request.date}T07:00:00Z`),
            request.date,
          ),
        ],
      });
    await vi.waitFor(() => expect(pending).toHaveLength(4));
    for (const request of pending.slice(2))
      request.resolve({
        days: dates,
        hours: [
          recordingHour(
            seconds(`${request.date}T06:00:00Z`),
            seconds(`${request.date}T07:00:00Z`),
            request.date,
          ),
        ],
      });
    await vi.waitFor(() =>
      expect(availability.hours().map((hour) => hour.id)).toEqual([
        "2026-11-17",
        "2026-11-18",
        "2026-11-19",
      ]),
    );
    expect(maximum).toBe(2);
    expect(callWS).toHaveBeenCalledTimes(4);
    availability.disconnect();
  });

  it("discards adjacent responses from a replaced camera", async () => {
    const pending: ReturnType<typeof deferred<RecordingWindow>>[] = [];
    const api = {
      locale,
      callWS: vi.fn(() => {
        const result = deferred<RecordingWindow>();
        pending.push(result);
        return result.promise;
      }),
    } as unknown as HomeAssistantApi;
    const availability = new RecordingAvailabilityWindow(() => api, vi.fn());
    const state = snapshot("2026-12-05", ["2026-12-04", "2026-12-05"]);
    availability.configure(state);
    availability.configure({ ...state, entityId: "camera.back" });
    pending[0]!.resolve({
      days: state.availableDates,
      hours: [recordingHour(100, 200, "old-camera")],
    });
    pending[1]!.resolve({
      days: state.availableDates,
      hours: [recordingHour(100, 200, "new-camera")],
    });
    await vi.waitFor(() =>
      expect(availability.hours().map((hour) => hour.id)).toEqual([
        "new-camera",
      ]),
    );
    availability.disconnect();
  });
});

describe("history preserves selection while crossing a civil midnight", () => {
  beforeEach(() => {
    for (const name of ["show", "showModal"] as const)
      Object.defineProperty(HTMLDialogElement.prototype, name, {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.setAttribute("open", "");
        },
      });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(
      () => undefined,
    );
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(
      () => undefined,
    );
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    for (const name of ["show", "showModal", "close"])
      Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  });

  it("opens during the new-day request, scrubs into yesterday and keeps its timestamp through the shared-day echo", async () => {
    const now = seconds("2026-12-05T06:02:00Z");
    vi.spyOn(Date, "now").mockReturnValue(now * 1000);
    const midnight = now - 120;
    const previous = recordingHour(midnight - 3600, midnight, "previous-hour");
    const current = recordingHour(midnight, now, "current-hour");
    let state = snapshot("2026-12-05", ["2026-12-04", "2026-12-05"], [], true);
    const listeners = new Set<() => void>();
    const notify = () => {
      for (const listener of listeners) listener();
    };
    const selectDate = vi.fn((date: string) => {
      state = { ...state, selectedDate: date, loading: true, hours: [] };
      notify();
    });
    const api = {
      locale,
      callWS: vi.fn((message: { type: string; selected_date?: string }) => {
        if (message.type === "camera_optics/recordings/list")
          return Promise.resolve({
            days: state.availableDates,
            hours:
              message.selected_date === "2026-12-04" ? [previous] : [current],
          });
        if (message.type === "camera_optics/recordings/timeline")
          return Promise.resolve({
            motion_status: "ready",
            preview_status: "unavailable",
            motion: [],
            previews: [],
          });
        return Promise.resolve({ items: [] });
      }),
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const sheet = document.createElement(
      RECORDING_HISTORY_TAG,
    ) as RecordingHistory;
    sheet.api = api;
    sheet.request = {
      anchor: document.body,
      initialView: "timeline",
      initialTimestamp: now - 60,
      binding: {
        snapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        selectDate,
      },
      livePort: {
        attach: (host) => {
          const live = document.createElement("div");
          live.textContent = "Live camera";
          host.append(live);
          return {
            active: true,

            ready: Promise.resolve(true),
            transition: async () => true,
            release: async () => {
              live.remove();
              return true;
            },
          };
        },
      },
    };
    document.body.append(sheet);
    await sheet.updateComplete;
    const rail =
      sheet.shadowRoot!.querySelector<TimelineControl>("wzc-timeline")!;
    await vi.waitFor(() =>
      expect(rail.spans).toContainEqual({
        startTime: previous.start_time,
        endTime: previous.end_time,
      }),
    );
    expect(rail.startTime).toBe(seconds("2026-12-04T06:00:00Z"));
    expect(rail.disabled).toBe(false);
    state = { ...state, loading: false, hours: [current] };
    notify();
    await sheet.updateComplete;
    await vi.waitFor(() =>
      expect(
        sheet.shadowRoot!.querySelector<RecordedVideoPlayer>(
          "wzc-recorded-video-player",
        )?.request?.initialTimestamp,
      ).toBe(now - 60),
    );
    const contextKey = rail.contextKey;
    const target = midnight - 60;
    const input = (
      phase: "start" | "change" | "commit",
      timestamp: number,
      live = false,
    ) =>
      rail.dispatchEvent(
        new CustomEvent(TIMELINE_CHANGE_EVENT, {
          bubbles: true,
          composed: true,
          detail: { phase, timestamp, live },
        }),
      );
    input("start", now - 60);
    input("change", target);
    await sheet.updateComplete;
    expect(selectDate).not.toHaveBeenCalled();
    expect(rail.contextKey).toBe(contextKey);
    input("commit", target);
    await sheet.updateComplete;
    expect(selectDate).toHaveBeenCalledExactlyOnceWith("2026-12-04");
    expect(rail.contextKey).toBe(contextKey);
    expect(rail.timestamp).toBe(target);
    expect(rail.disabled).toBe(false);
    expect(
      sheet.shadowRoot!.querySelector<RecordedVideoPlayer>(
        "wzc-recorded-video-player",
      )?.request?.initialTimestamp,
    ).toBe(target);
    state = { ...state, loading: false, hours: [previous] };
    notify();
    await sheet.updateComplete;
    expect(rail.timestamp).toBe(target);
    expect(rail.contextKey).toBe(contextKey);
    input("start", target);
    input("change", now - 60);
    input("commit", now - 60);
    await sheet.updateComplete;
    expect(selectDate).toHaveBeenLastCalledWith("2026-12-05");
    expect(selectDate).toHaveBeenCalledTimes(2);
    input("commit", now, true);
    await sheet.updateComplete;
    expect(
      sheet.shadowRoot!.querySelector(".live-host")?.textContent,
    ).toContain("Live camera");
    expect(rail.contextKey).toBe(contextKey);
    const timelineCalls = vi
      .mocked(api.callWS)
      .mock.calls.map(([message]) => message)
      .filter(
        (message) => message.type === "camera_optics/recordings/timeline",
      );
    expect(
      timelineCalls.every(
        (message) =>
          Number(message.end_time) - Number(message.start_time) <= 26 * 3600,
      ),
    ).toBe(true);
  });
});
