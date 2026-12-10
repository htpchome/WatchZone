import { afterEach, describe, expect, it, vi } from "vitest";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import { ActivityFilterContext } from "../src/stage/activity";
import { MediaDateContext } from "../src/stage/media-date-context";
import { RECORDING_EVENTS_TAG } from "../src/core/constants";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { EventItem } from "../src/api/events";
import { listEvents } from "../src/api/events";
import type { RecordingEventsModule } from "../src/stage/modules/recording-events/recording-events";
import "../src/stage/modules/recording-events/recording-events";
import "../src/features/media-viewer/recording-history/day-list";

vi.mock("../src/api/activity-updates", () => ({
  subscribeActivityUpdates: vi.fn(
    async (
      api: HomeAssistantApi,
      entityId: string,
      kind: string,
      callback: (payload: unknown) => void,
    ) =>
      api.subscribeMessage(
        callback,
        { type: "camera_optics/activity/subscribe", entity_id: entityId, kind },
        { resubscribe: true },
      ),
  ),
}));
const event: EventItem = {
  camera: "front",
  clip_url: "/clip.mp4",
  end_time: 124,
  has_clip: true,
  has_snapshot: true,
  id: "event-1",
  label: "person",
  playback_sources: [
    { content_type: "video/mp4", transport: "file", url: "/clip.mp4" },
  ],
  preferred_transport: "file",
  revision: "one",
  score: 0.88,
  snapshot_url: "/snapshot.jpg",
  start_time: 100,
  sub_label: "Resident",
  thumbnail_url: "/thumbnail.jpg",
  zones: ["driveway"],
};
function fixture(
  callWS = vi.fn().mockResolvedValue({ items: [event] }),
  recordingCalls = vi.fn().mockResolvedValue({
    days: ["1969-12-29", "1970-01-01", "1970-01-04"],
    hours: [],
  }),
) {
  const updates: ((payload: unknown) => void)[] = [];
  const unsubscribe = vi.fn();
  const api = {
    callWS: (request: { type: string }) =>
      request.type === "camera_optics/recordings/list"
        ? recordingCalls(request)
        : callWS(request),
    identity: {},
    locale: { language: "en", time_zone: "UTC" },
    resolveUrl: (path: string) => `https://ha.local${path}`,
    subscribeMessage: vi.fn(async (callback) => {
      updates.push(callback);
      return unsubscribe;
    }),
  } as unknown as HomeAssistantApi;
  const selection = new CameraSelectionContext(),
    filter = new ActivityFilterContext(),
    dates = new MediaDateContext();
  dates.select("1970-01-01");
  const module = document.createElement(
    RECORDING_EVENTS_TAG,
  ) as RecordingEventsModule;
  Object.assign(module, {
    api,
    cameraSelection: selection,
    activityFilter: filter,
    mediaDate: dates,
    targetModuleId: "camera-module",
  });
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
  return {
    module,
    api,
    callWS,
    recordingCalls,
    updates,
    unsubscribe,
    selection,
    filter,
    dates,
  };
}
function root(module: RecordingEventsModule) {
  return module.shadowRoot?.querySelector("wzc-recording-history-list")
    ?.shadowRoot;
}
async function rows(module: RecordingEventsModule, count: number) {
  await vi.waitFor(() =>
    expect(root(module)?.querySelectorAll(".event-tile")).toHaveLength(count),
  );
}

describe("standalone recording Events", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });
  it("renders distinct actual events simply and opens the selected event media", async () => {
    const second = {
      ...event,
      id: "event-2",
      start_time: 110,
      playback_sources: [
        {
          content_type: "video/mp4",
          transport: "file" as const,
          url: "/second.mp4",
        },
      ],
    };
    const f = fixture(vi.fn().mockResolvedValue({ items: [event, second] }));
    await rows(f.module, 2);
    expect(f.callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "camera_optics/events/list",
        selected_date: "1970-01-01",
        timezone: "UTC",
      }),
    );
    expect(
      f.callWS.mock.calls.every(
        ([request]) => request.type !== "camera_optics/reviews/list",
      ),
    ).toBe(true);
    expect(
      root(f.module)?.querySelectorAll("wzc-badge, .badges, .tile-actions"),
    ).toHaveLength(0);
    expect(root(f.module)?.textContent).toContain("driveway");
    const open = vi.fn();
    f.module.addEventListener("wzc-recorded-media-open", open);
    root(f.module)
      ?.querySelector<HTMLButtonElement>('[data-event-id="event-2"]')
      ?.click();
    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0]?.[0].detail).toEqual(
      expect.objectContaining({
        id: second.id,
        sources: second.playback_sources,
        presentation: "recording",
        kind: "video",
        history: expect.objectContaining({
          view: "events",
          entityId: "camera.front",
          selectedItemId: second.id,
        }),
        metadata: expect.objectContaining({
          score: 0.88,
          objects: ["person", "Resident"],
        }),
      }),
    );
  });
  it("navigates sparse retained recording days while keeping actual event queries", async () => {
    const callWS = vi.fn(async (request: { selected_date: string }) => ({
      items: [
        {
          ...event,
          id: request.selected_date,
          start_time:
            Date.parse(`${request.selected_date}T00:00:00Z`) / 1000 + 100,
        },
      ],
    }));
    const f = fixture(callWS);
    await rows(f.module, 1);
    const available = vi.fn();
    const unsubscribe = f.dates.subscribeAvailableDates(
      "camera.front",
      available,
    );
    await vi.waitFor(() =>
      expect(available).toHaveBeenLastCalledWith([
        "1969-12-29",
        "1970-01-01",
        "1970-01-04",
      ]),
    );
    const buttons = () =>
      f.module
        .shadowRoot!.querySelector("wzc-recording-navigation")!
        .shadowRoot!.querySelectorAll<HTMLButtonElement>(".day");
    buttons()[0]!.click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "camera_optics/events/list",
          selected_date: "1969-12-29",
        }),
      ),
    );
    await rows(f.module, 1);
    expect(f.dates.selectedDate("camera.front")).toBe("1969-12-29");
    expect(buttons()[0]!.disabled).toBe(true);
    buttons()[1]!.click();
    await vi.waitFor(() =>
      expect(f.dates.selectedDate("camera.front")).toBe("1970-01-01"),
    );
    await f.module.updateComplete;
    buttons()[1]!.click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "camera_optics/events/list",
          selected_date: "1970-01-04",
        }),
      ),
    );
    expect(available).toHaveBeenLastCalledWith([
      "1969-12-29",
      "1970-01-01",
      "1970-01-04",
    ]);
    expect(f.recordingCalls).toHaveBeenCalledWith(
      expect.objectContaining({ selected_date: "1970-01-04" }),
    );
    unsubscribe();
  });

  it("keeps actual Events usable when recording-day availability fails", async () => {
    const recordingCalls = vi
      .fn()
      .mockRejectedValue(new Error("Recording availability unavailable"));
    const f = fixture(
      vi.fn().mockResolvedValue({ items: [event] }),
      recordingCalls,
    );
    await rows(f.module, 1);
    expect(
      root(f.module)?.querySelector('[data-event-id="event-1"]'),
    ).not.toBeNull();
    const nav = f.module.shadowRoot!.querySelector("wzc-recording-navigation")!;
    await vi.waitFor(() =>
      expect(
        [...nav.shadowRoot!.querySelectorAll<HTMLButtonElement>(".day")].every(
          (button) => button.disabled,
        ),
      ).toBe(true),
    );
    expect(recordingCalls).toHaveBeenCalledOnce();
  });

  it("browses the selected group day without replacing the calendar baseline", async () => {
    const callWS = vi.fn(
      async (request: { entity_id: string; selected_date: string }) => ({
        items: [
          {
            ...event,
            id: `${request.entity_id}:${request.selected_date}`,
            start_time:
              Date.parse(`${request.selected_date}T00:00:00Z`) / 1000 + 100,
          },
        ],
      }),
    );
    const f = fixture(callWS);
    await rows(f.module, 1);
    f.selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        activeEntityIds: ["camera.front", "camera.back"],
        activeSelectionId: "group:front-back",
        items: [
          {
            entityId: "group:front-back",
            entityIds: ["camera.front", "camera.back"],
            label: "Group",
          },
        ],
      },
      vi.fn(),
    );
    await rows(f.module, 2);
    const nav = f.module.shadowRoot!.querySelector("wzc-recording-navigation")!;
    nav.shadowRoot!.querySelectorAll<HTMLButtonElement>(".day")[1]!.click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_id: "camera.back",
          selected_date: "1970-01-04",
        }),
      ),
    );
    await rows(f.module, 2);
    expect(f.dates.selectedDate("group:front-back")).toBe("1970-01-04");
    expect(f.dates.selectedDate("camera.front")).toBe("1970-01-01");
    expect(f.recordingCalls).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_id: "camera.front",
        selected_date: "1970-01-04",
      }),
    );
    f.module.remove();
    await Promise.resolve();
    expect(f.dates.selectedDate("group:front-back")).toBe("1970-01-01");
  });

  it("omits its private header when the stack presents navigation", async () => {
    const f = fixture();
    await rows(f.module, 1);
    expect(
      f.module.shadowRoot!.querySelector("wzc-recording-navigation"),
    ).not.toBeNull();
    f.module.stackedNavigation = true;
    await f.module.updateComplete;
    expect(
      f.module.shadowRoot!.querySelector("wzc-recording-navigation"),
    ).toBeNull();
    expect(root(f.module)?.querySelectorAll(".event-tile")).toHaveLength(1);
    f.module.stackedNavigation = false;
    await f.module.updateComplete;
    expect(
      f.module.shadowRoot!.querySelector("wzc-recording-navigation"),
    ).not.toBeNull();
  });

  it("stops retained-day refresh when disconnected", async () => {
    vi.useFakeTimers();
    try {
      const f = fixture();
      const today = new Date().toISOString().slice(0, 10);
      f.dates.select(today);
      await vi.advanceTimersByTimeAsync(0);
      await f.module.updateComplete;
      expect(f.recordingCalls).toHaveBeenCalled();
      const before = f.recordingCalls.mock.calls.length;
      await vi.advanceTimersByTimeAsync(60000);
      expect(f.recordingCalls).toHaveBeenCalledTimes(before + 1);
      f.module.remove();
      await Promise.resolve();
      const after = f.recordingCalls.mock.calls.length;
      await vi.advanceTimersByTimeAsync(120000);
      expect(f.recordingCalls).toHaveBeenCalledTimes(after);
    } finally {
      vi.useRealTimers();
    }
  });

  it("falls back from thumbnail to snapshot and then the camera placeholder", async () => {
    const f = fixture();
    await rows(f.module, 1);
    const image = () =>
      root(f.module)?.querySelector<HTMLImageElement>(".thumbnail img");
    expect(image()?.src).toBe("https://ha.local/thumbnail.jpg");
    image()?.dispatchEvent(new Event("error"));
    await vi.waitFor(() =>
      expect(image()?.src).toBe("https://ha.local/snapshot.jpg"),
    );
    image()?.dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(image()).toBeNull());
    expect(root(f.module)?.querySelector(".placeholder svg")).not.toBeNull();
    expect(
      f.callWS.mock.calls.filter(
        ([request]) => request.type === "camera_optics/events/list",
      ).length,
    ).toBeLessThanOrEqual(3);
  });
  it("reconciles event updates and unsubscribes on removal", async () => {
    const second = { ...event, id: "event-2", start_time: 110 };
    const f = fixture(
      vi
        .fn()
        .mockResolvedValueOnce({ items: [event] })
        .mockResolvedValue({ items: [second, event] }),
    );
    await rows(f.module, 1);
    await vi.waitFor(() => expect(f.updates).toHaveLength(1));
    f.updates[0]?.({ cameraName: "front", topic: "events" });
    await rows(f.module, 2);
    f.module.remove();
    expect(f.unsubscribe).toHaveBeenCalledOnce();
  });
  it("queries the chosen day rather than filtering a recent page", async () => {
    const historical = { ...event, id: "older", start_time: 86410 };
    const callWS = vi.fn(async (request: { selected_date: string }) => ({
      items: request.selected_date === "1970-01-02" ? [historical] : [event],
    }));
    const f = fixture(callWS);
    await rows(f.module, 1);
    f.dates.select("1970-01-02");
    await vi.waitFor(() =>
      expect(
        root(f.module)?.querySelector('[data-event-id="older"]'),
      ).not.toBeNull(),
    );
    expect(
      root(f.module)?.querySelector('[data-event-id="event-1"]'),
    ).toBeNull();
    expect(callWS).toHaveBeenLastCalledWith(
      expect.objectContaining({ selected_date: "1970-01-02", timezone: "UTC" }),
    );
  });
  it("uses review membership for filtering without collapsing event rows", async () => {
    const second = { ...event, id: "event-2", start_time: 110 };
    const review = {
      id: "one-review",
      revision: "one",
      start_time: 100,
      classification: "alert",
      labels: ["person"],
      sub_labels: [],
      related_event_ids: [event.id, second.id],
      reviewed: true,
      zones: ["driveway"],
    };
    const f = fixture(
      vi.fn(async (request: { type: string }) => ({
        items:
          request.type === "camera_optics/reviews/list"
            ? [review]
            : [event, second],
      })),
    );
    await rows(f.module, 2);
    f.filter.publishReviews("camera.front", [
      {
        classification: "alert",
        id: "one-review",
        labels: ["person"],
        relatedEventIds: [event.id, second.id],
        reviewed: true,
        zones: ["driveway"],
      },
    ]);
    f.filter.setClassification("camera.front", "alert");
    f.filter.setReviewStatus("camera.front", "reviewed");
    await vi.waitFor(() =>
      expect(f.callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "camera_optics/reviews/list",
          selected_date: "1970-01-01",
        }),
      ),
    );
    await rows(f.module, 2);
    f.filter.setClassification("camera.front", "detection");
    await rows(f.module, 0);
    f.filter.resetFilters("camera.front");
    await rows(f.module, 2);
  });
  it("replaces inherited review facets with membership for each selected day", async () => {
    const older = { ...event, id: "older-event", start_time: 86410 };
    const review = (date: string) => ({
      id: `review-${date}`,
      revision: date,
      start_time: date === "1970-01-01" ? 90 : 86400,
      classification: "alert",
      labels: ["person"],
      sub_labels: [],
      related_event_ids: [date === "1970-01-01" ? event.id : older.id],
      reviewed: true,
      zones: ["driveway"],
    });
    const callWS = vi.fn(
      async (request: { type: string; selected_date: string }) => ({
        items:
          request.type === "camera_optics/reviews/list"
            ? [review(request.selected_date)]
            : [request.selected_date === "1970-01-01" ? event : older],
      }),
    );
    const f = fixture(callWS);
    await rows(f.module, 1);
    f.filter.publishReviews("camera.front", [
      {
        id: "stale-details-review",
        classification: "detection",
        labels: ["person"],
        relatedEventIds: [event.id],
        reviewed: false,
        zones: [],
      },
    ]);
    f.filter.setClassification("camera.front", "alert");
    await vi.waitFor(() =>
      expect(
        f.filter.stateFor("camera.front").reviews.map(({ id }) => id),
      ).toEqual(["review-1970-01-01"]),
    );
    await rows(f.module, 1);
    f.dates.select("1970-01-02");
    await vi.waitFor(() =>
      expect(
        f.filter.stateFor("camera.front").reviews.map(({ id }) => id),
      ).toEqual(["review-1970-01-02"]),
    );
    await vi.waitFor(() =>
      expect(
        root(f.module)?.querySelector('[data-event-id="older-event"]'),
      ).not.toBeNull(),
    );
    expect(
      root(f.module)?.querySelector('[data-event-id="event-1"]'),
    ).toBeNull();
  });

  it("loads review membership beyond the first page without grouping actual events", async () => {
    const firstPage = Array.from({ length: 10 }, (_, index) => ({
      id: `unrelated-${index}`,
      revision: "one",
      start_time: 90 - index,
      classification: "alert",
      labels: ["car"],
      sub_labels: [],
      related_event_ids: [`other-event-${index}`],
      reviewed: true,
      zones: [],
    }));
    const matching = {
      ...firstPage[0]!,
      id: "matching-review",
      start_time: 10,
      related_event_ids: [event.id],
    };
    const callWS = vi.fn(
      async (request: { type: string; before?: number }) => ({
        items:
          request.type === "camera_optics/reviews/list"
            ? request.before === undefined
              ? firstPage
              : [matching]
            : [event],
      }),
    );
    const f = fixture(callWS);
    await rows(f.module, 1);
    f.filter.setClassification("camera.front", "alert");
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "camera_optics/reviews/list",
          selected_date: "1970-01-01",
          before: 81,
          limit: 50,
        }),
      ),
    );
    await rows(f.module, 1);
    expect(
      f.filter
        .stateFor("camera.front")
        .reviews.some(({ id }) => id === "matching-review"),
    ).toBe(true);
  });

  it("does not publish facets or restart list queries while retained off DOM", async () => {
    const f = fixture();
    await rows(f.module, 1);
    f.module.remove();
    await Promise.resolve();
    const before = f.callWS.mock.calls.length;
    const publishEvents = vi.spyOn(f.filter, "publishEvents");
    const publishReviews = vi.spyOn(f.filter, "publishReviews");
    const subscribe = vi.spyOn(f.dates, "subscribe");
    f.module.mediaDateOwner = {};
    f.module.requestUpdate();
    await f.module.updateComplete;
    await Promise.resolve();
    expect(publishEvents).not.toHaveBeenCalled();
    expect(publishReviews).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
    expect(f.callWS).toHaveBeenCalledTimes(before);
  });

  it("keeps pagination usable when filters hide the current page", async () => {
    const initial = Array.from({ length: 10 }, (_, i) => ({
      ...event,
      id: `event-${i}`,
      start_time: 200 - i,
    }));
    const f = fixture(
      vi
        .fn()
        .mockResolvedValueOnce({ items: initial })
        .mockResolvedValue({
          items: [{ ...event, id: "older-car", label: "car", start_time: 180 }],
        }),
    );
    await rows(f.module, 10);
    f.filter.toggleLabel("camera.front", "car");
    await rows(f.module, 0);
    root(f.module)?.querySelector<HTMLButtonElement>(".load-more")?.click();
    await rows(f.module, 1);
    expect(f.callWS).toHaveBeenLastCalledWith(
      expect.objectContaining({
        before: 191,
        limit: 50,
        selected_date: "1970-01-01",
      }),
    );
  });
  it("opens the available event snapshot when it has no clip", async () => {
    const f = fixture(
      vi.fn().mockResolvedValue({
        items: [{ ...event, playback_sources: [], clip_url: null }],
      }),
    );
    await rows(f.module, 1);
    const open = vi.fn();
    f.module.addEventListener("wzc-recorded-media-open", open);
    root(f.module)?.querySelector<HTMLButtonElement>(".event-tile")?.click();
    expect(open.mock.calls[0]?.[0].detail).toEqual(
      expect.objectContaining({
        kind: "snapshot",
        sources: [
          {
            content_type: "image/jpeg",
            transport: "file",
            url: event.snapshot_url,
          },
        ],
      }),
    );
  });
});
it("paginates day-scoped event queries beyond the recent-history cutoff", async () => {
  const callWS = vi.fn().mockResolvedValue({
    items: [event, { ...event, id: "second", start_time: 90 }],
  });
  const page = await listEvents(
    { callWS } as unknown as HomeAssistantApi,
    "camera.front",
    {
      historyDays: 1,
      selectedDate: "1970-01-01",
      timezone: "America/Chicago",
      limit: 2,
    },
  );
  expect(page.items.map(({ id }) => id)).toEqual([event.id, "second"]);
  expect(page).toMatchObject({ hasMore: true, nextBefore: 90 });
  expect(callWS).toHaveBeenCalledWith({
    type: "camera_optics/events/list",
    entity_id: "camera.front",
    selected_date: "1970-01-01",
    timezone: "America/Chicago",
    limit: 2,
    bypass_cache: false,
  });
});

it("the shared viewer day list queries and navigates actual events", async () => {
  const second = {
    ...event,
    id: "event-2",
    start_time: 110,
    playback_sources: [
      {
        content_type: "video/mp4",
        transport: "file" as const,
        url: "/second.mp4",
      },
    ],
  };
  const callWS = vi.fn().mockResolvedValue({ items: [event, second] });
  const list = document.createElement(
    "wzc-recording-history-list",
  ) as import("../src/features/media-viewer/recording-history/day-list").RecordingDayList;
  list.api = {
    callWS,
    resolveUrl: (url: string) => url,
    locale: { language: "en", time_zone: "UTC" },
  } as unknown as HomeAssistantApi;
  list.descriptor = {
    entityId: "camera.front",
    cameraLabel: "Front",
    selectedDate: "1970-01-01",
    selectedItemId: event.id,
    view: "events",
  };
  list.viewer = true;
  list.visibleRows = 3;
  document.body.append(list);
  await vi.waitFor(() =>
    expect(list.shadowRoot?.querySelectorAll(".event-tile")).toHaveLength(2),
  );
  expect(callWS).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      type: "camera_optics/events/list",
      limit: 50,
      selected_date: "1970-01-01",
    }),
  );
  expect(
    list.shadowRoot
      ?.querySelector(".event-tile.selected")
      ?.getAttribute("data-event-id"),
  ).toBe(event.id);
  const open = vi.fn();
  list.addEventListener("wzc-recorded-media-open", open);
  list.shadowRoot
    ?.querySelector<HTMLButtonElement>('[data-event-id="event-2"]')
    ?.click();
  expect(open.mock.calls[0]?.[0].detail).toEqual(
    expect.objectContaining({
      id: second.id,
      sources: second.playback_sources,
      history: expect.objectContaining({
        selectedItemId: second.id,
        view: "events",
      }),
    }),
  );
  list.remove();
});

it("the shared day list waits for reconnect before querying a changed descriptor", async () => {
  const callWS = vi.fn().mockResolvedValue({ items: [event] });
  const list = document.createElement(
    "wzc-recording-history-list",
  ) as import("../src/features/media-viewer/recording-history/day-list").RecordingDayList;
  list.api = {
    callWS,
    resolveUrl: (url: string) => url,
    locale: { language: "en", time_zone: "UTC" },
  } as unknown as HomeAssistantApi;
  list.descriptor = {
    entityId: "camera.front",
    cameraLabel: "Front",
    selectedDate: "1970-01-01",
    view: "events",
  };
  document.body.append(list);
  await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(1));
  list.remove();
  await Promise.resolve();
  list.descriptor = { ...list.descriptor, selectedDate: "1970-01-02" };
  await list.updateComplete;
  await Promise.resolve();
  expect(callWS).toHaveBeenCalledTimes(1);
  document.body.append(list);
  await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));
  expect(callWS).toHaveBeenLastCalledWith(
    expect.objectContaining({ selected_date: "1970-01-02" }),
  );
  list.remove();
});
