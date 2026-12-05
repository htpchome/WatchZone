import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { ReviewItem } from "../src/api/reviews";
import { RECORDED_MEDIA_OPEN_EVENT } from "../src/core/constants";
import type { RecordedMediaRequest } from "../src/core/recorded-media";
import { RecordingHistoryController } from "../src/features/media-viewer/recording-history/controller";
import { RecordingDayList } from "../src/features/media-viewer/recording-history/day-list";

const start = Date.parse("2026-12-04T12:00:00Z") / 1000;
const review = {
  id: "review-1",
  start_time: start + 10,
  end_time: start + 30,
  media_start_time: start,
  media_end_time: start + 60,
  camera: "front",
  classification: "alert",
  labels: ["person"],
  zones: ["Porch"],
  related_event_ids: ["object-1"],
  playback_sources: [],
  thumbnail_url: null,
} as unknown as ReviewItem;
const hour = {
  id: "hour",
  camera: "front",
  start_time: start,
  end_time: start + 3600,
  timeline_start_time: start,
  timeline_end_time: start + 3600,
  selection_start_time: start,
  selection_end_time: start + 3600,
  selection_spans: [{ start_time: start, end_time: start + 3600 }],
  spans: [{ start_time: start, end_time: start + 3600, media_offset: 0 }],
  markers: [],
  playback_sources: [
    {
      url: "/recording.m3u8",
      content_type: "application/vnd.apple.mpegurl",
      transport: "hls",
    },
  ],
  preferred_transport: "hls",
};
afterEach(() => document.body.replaceChildren());
async function setup(viewer = false) {
  const callWS = vi.fn((message: { type: string }) => {
    if (message.type === "camera_optics/recordings/list")
      return Promise.resolve({ days: ["2026-12-04"], hours: [hour] });
    if (message.type === "camera_optics/reviews/tracking_details")
      return Promise.resolve({
        review_id: review.id,
        objects: [
          {
            id: "object-1",
            label: "person",
            sub_label: null,
            events: [
              {
                kind: "detected",
                timestamp: start + 15,
                zones: [],
                score: 0.9,
              },
            ],
          },
        ],
      });
    return Promise.resolve({ items: [review] });
  });
  const api = {
    locale: { language: "en", time_zone: "UTC" },
    callWS,
    resolveUrl: (path: string) => path,
  } as unknown as HomeAssistantApi;
  const list = new RecordingDayList();
  list.api = api;
  list.viewer = viewer;
  list.descriptor = {
    entityId: "camera.front",
    cameraLabel: "Front",
    selectedDate: "2026-12-04",
    view: "details",
    roundedCorners: false,
    shadows: false,
  };
  const controller = new RecordingHistoryController(
    () => api,
    () => list.requestUpdate(),
  );
  controller.configure({
    ...list.descriptor,
    availableDates: [],
    hours: [],
    loading: false,
  });
  list.controller = controller;
  const requests: RecordedMediaRequest[] = [];
  list.addEventListener(RECORDED_MEDIA_OPEN_EVENT, (event) =>
    requests.push((event as CustomEvent<RecordedMediaRequest>).detail),
  );
  document.body.append(list);
  await vi.waitFor(() =>
    expect(list.shadowRoot?.querySelector(".detail-heading")).not.toBeNull(),
  );
  return { list, requests, callWS, controller };
}
describe("shared recording day list", () => {
  it("opens an ordinary recording modal from inline Details using hourly sources even without review sources", async () => {
    const { list, requests, controller } = await setup();
    list
      .shadowRoot!.querySelector<HTMLButtonElement>(".detail-heading")!
      .click();
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(list.shadowRoot!.querySelector(".tracking")).toBeNull();
    expect(requests[0]).toMatchObject({
      presentation: "recording",
      initialTimestamp: start + 10,
      history: {
        selectedDate: "2026-12-04",
        selectedReviewId: review.id,
        view: "details",
        roundedCorners: false,
        shadows: false,
      },
      sources: hour.playback_sources,
    });
    controller.disconnect();
  });
  it("expands tracking only inside the viewer and seeks its recording on a lifecycle event", async () => {
    const { list, requests, callWS, controller } = await setup(true);
    list
      .shadowRoot!.querySelector<HTMLButtonElement>(".detail-heading")!
      .click();
    await vi.waitFor(() =>
      expect(callWS.mock.calls.some(([m]) => m.type.includes("tracking"))).toBe(
        true,
      ),
    );
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.initialTimestamp).toBe(review.start_time);
    // The public API owns the tracking response shape and event timestamp.
    await vi.waitFor(() =>
      expect(list.shadowRoot!.querySelector(".tracking-event")).not.toBeNull(),
    );
    list
      .shadowRoot!.querySelector<HTMLButtonElement>(".tracking-event")!
      .click();
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]?.initialTimestamp).toBe(start + 15);
    controller.disconnect();
  });
});
