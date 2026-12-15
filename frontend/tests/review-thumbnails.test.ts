import { afterEach, describe, expect, it, vi } from "vitest";
import { moduleDefinition } from "../src/stage/modules/review-thumbnails";
import { moduleLoader } from "../src/stage/placeable-loader";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import { ACTIVITY_LIST_INTENT_EVENT } from "../src/core/constants";
import type { ReviewItem } from "../src/api/reviews";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { ReviewCollection } from "../src/stage/activity/review-collection";
import type { ActivityListItem } from "../src/ui/activity-list";

const targetModuleId = "camera-on-any-page";

function review(index: number): ReviewItem {
  const start = Date.now() / 1000 - index * 10 - 10;
  return {
    id: `review-${index}`,
    camera: "front",
    classification: "alert",
    start_time: start,
    end_time: start + 3,
    revision: `revision-${index}`,
    thumbnail_url: `/thumbnail-${index}.webp`,
    snapshot_url: null,
    preview_url: null,
    labels: ["person"],
    sub_labels: [],
    zones: [],
    related_event_ids: [],
    reviewed: false,
    score: null,
    analysis_title: null,
    analysis_description: null,
    analysis_score: null,
    analysis_concerns: [],
    playback_sources: [],
    preferred_transport: "hls",
    clip_url: null,
    media_start_time: start,
    media_end_time: start + 3,
  };
}

function list(element: HTMLElement) {
  return element.shadowRoot!.querySelector(
    "wzc-activity-list",
  ) as HTMLElement & {
    items: readonly ActivityListItem[];
    hasMore: boolean;
  };
}

describe("independently placeable review thumbnails", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("has its own lazy registration and rejects invalid module settings", async () => {
    expect((await moduleLoader.load("review-thumbnails")).type).toBe(
      "review-thumbnails",
    );
    expect(moduleDefinition.contextKeys).toEqual(["cameraSelection"]);
    expect(moduleDefinition.validateConfig({ targetModuleId })).toMatchObject({
      scope: "active",
      classification: "both",
      highlight: "both",
      roundedCorners: true,
    });
    for (const config of [
      {},
      { targetModuleId, scope: "none" },
      { targetModuleId, historyDays: 0 },
      { targetModuleId, classification: "off" },
      { targetModuleId, highlight: "off" },
    ])
      expect(() => moduleDefinition.validateConfig(config)).toThrow();
  });

  it("pages past 24 reviews and retains incoming and finalized reviews without refreshing the page", async () => {
    await moduleDefinition.define();
    const data = Array.from({ length: 67 }, (_, index) => review(index));
    let notification: ((message: unknown) => void) | undefined;
    const unsubscribe = vi.fn();
    const callWS = vi.fn(async (message: Record<string, unknown>) => ({
      items: data
        .filter((item) => item.start_time < Number(message.before))
        .slice(0, Number(message.limit)),
    }));
    const api = {
      identity: {},
      callWS,
      resolveUrl: (path: string) => path,
      subscribeMessage: vi.fn(async (callback: (value: unknown) => void) => {
        notification = callback;
        return unsubscribe;
      }),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const element = moduleDefinition.createElement() as ReviewCollection;
    moduleDefinition.updateElement(
      element,
      moduleDefinition.validateConfig({ targetModuleId }),
      {
        placeableId: "independent-thumbnails",
        api,
        cameraSelection: selection,
      },
    );
    document.body.append(element);
    selection.publish(
      targetModuleId,
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() => expect(list(element).items).toHaveLength(10));
    for (const count of [60, 67]) {
      list(element).dispatchEvent(
        new CustomEvent(ACTIVITY_LIST_INTENT_EVENT, {
          bubbles: true,
          composed: true,
          detail: { kind: "load_more" },
        }),
      );
      await vi.waitFor(() => expect(list(element).items).toHaveLength(count));
    }
    expect(list(element).hasMore).toBe(false);
    const incoming = { ...review(-1), end_time: null, thumbnail_url: null };
    notification!({
      topic: "reviews",
      cameraName: "front",
      phase: "new",
      review: incoming,
    });
    await vi.waitFor(() =>
      expect(list(element).items[0]?.id).toBe(incoming.id),
    );
    const finalized = {
      ...incoming,
      end_time: incoming.start_time + 2,
      thumbnail_url: "/ready.webp",
      revision: "finalized",
    };
    data.unshift(finalized);
    notification!({
      topic: "reviews",
      cameraName: "front",
      phase: "end",
      review: finalized,
    });
    await vi.waitFor(() =>
      expect(list(element).items[0]).toMatchObject({
        thumbnailUrl: "/ready.webp",
        revision: "finalized",
      }),
    );
    element.remove();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});

it("shares identical review windows and one update subscription between Reviews and thumbnails", async () => {
  const [
    { moduleDefinition: reviewsDefinition },
    { ActivityFilterContext },
    { MediaDateContext },
  ] = await Promise.all([
    import("../src/stage/modules/reviews"),
    import("../src/stage/activity/activity-filter-context"),
    import("../src/stage/media-date-context"),
  ]);
  await moduleDefinition.define();
  const items = [review(0), review(1), review(2)];
  let resolve!: (response: { items: ReviewItem[] }) => void;
  const callWS = vi.fn((message: Record<string, unknown>) => {
    if (message.type === "camera_optics/reviews/dates")
      return Promise.resolve({ dates: [] });
    if (message.summary_only) return Promise.resolve({ items: [] });
    return new Promise<{ items: ReviewItem[] }>((done) => {
      resolve = done;
    });
  });
  const subscribeMessage = vi.fn().mockResolvedValue(vi.fn());
  const api = {
    identity: {},
    callWS,
    subscribeMessage,
    resolveUrl: (path: string) => path,
  } as unknown as HomeAssistantApi;
  const selection = new CameraSelectionContext();
  const thumbnails = moduleDefinition.createElement();
  const reviews = reviewsDefinition.createElement();
  moduleDefinition.updateElement(
    thumbnails,
    moduleDefinition.validateConfig({ targetModuleId }),
    {
      placeableId: "thumbnails",
      api,
      cameraSelection: selection,
    },
  );
  reviewsDefinition.updateElement(
    reviews,
    reviewsDefinition.validateConfig({
      targetModuleId,
      historyDays: 5,
      roundedCorners: true,
      shadows: false,
      displayObjectBadges: true,
      displayEventTypeBadges: true,
      displayZone: true,
      hoverPreviewEnabled: true,
    }),
    {
      placeableId: "reviews",
      api,
      cameraSelection: selection,
      activityFilter: new ActivityFilterContext(),
      mediaDate: new MediaDateContext(),
    },
  );
  document.body.append(reviews, thumbnails);
  selection.publish(
    targetModuleId,
    {},
    {
      activeEntityId: "camera.front",
      items: [{ entityId: "camera.front", label: "Front" }],
    },
    vi.fn(),
  );
  const fullQueries = () =>
    callWS.mock.calls.filter(
      ([message]) =>
        message.type === "camera_optics/reviews/list" && !message.summary_only,
    );
  await vi.waitFor(() => expect(fullQueries()).toHaveLength(1));
  resolve({ items });
  await vi.waitFor(() => {
    expect(list(thumbnails).items).toHaveLength(3);
    expect(list(reviews).items).toHaveLength(3);
  });
  expect(subscribeMessage).toHaveBeenCalledOnce();
  const notification = subscribeMessage.mock.calls[0]![0] as (
    value: unknown,
  ) => void;
  const incoming = review(-1);
  notification({
    topic: "reviews",
    cameraName: "front",
    phase: "new",
    review: incoming,
  });
  await vi.waitFor(() => expect(fullQueries()).toHaveLength(2));
  resolve({ items: [incoming, ...items] });
  await vi.waitFor(() => {
    expect(list(thumbnails).items[0]?.id).toBe(incoming.id);
    expect(list(reviews).items[0]?.id).toBe(incoming.id);
  });
  reviews.remove();
  thumbnails.remove();
});
