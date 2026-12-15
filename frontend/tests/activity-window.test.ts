import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ACTIVITY_INITIAL_PAGE_SIZE,
  ACTIVITY_OLDER_PAGE_SIZE,
  listActivityWindow,
} from "../src/api/activity-window";
import { listReviewDates, listReviews } from "../src/api/reviews";
import type { HomeAssistantApi } from "../src/core/home-assistant";

describe("activity window pagination", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shares an in-flight Review window without caching the next refresh", async () => {
    const callWS = vi.fn().mockResolvedValue({ items: [] });
    const identity = {};
    const api = { identity, callWS } as unknown as HomeAssistantApi;
    const options = { historyDays: 5, bypassCache: true };
    await Promise.all([
      listReviews(api, "camera.front", options),
      listReviews({ ...api, identity: api.identity }, "camera.front", options),
      listReviews(api, "camera.back", options),
    ]);
    expect(callWS).toHaveBeenCalledTimes(2);
    await listReviews(api, "camera.front", options);
    expect(callWS).toHaveBeenCalledTimes(3);
  });

  it("returns one bounded initial page and its continuation cursor", async () => {
    vi.spyOn(Date, "now").mockReturnValue(2_000_000);
    const items = Array.from(
      { length: ACTIVITY_INITIAL_PAGE_SIZE },
      (_, index) => ({ id: `item-${index}`, start_time: 1_000 - index }),
    );
    const callWS = vi.fn().mockResolvedValue({ items });
    const api = { callWS } as unknown as HomeAssistantApi;

    const page = await listActivityWindow(
      api,
      "camera.front",
      "camera_optics/events/list",
      { historyDays: 1 },
    );

    expect(page).toEqual({ hasMore: true, items, nextBefore: 991 });
    expect(callWS).toHaveBeenCalledOnce();
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({ limit: ACTIVITY_INITIAL_PAGE_SIZE }),
    );
  });

  it("requests one older review page from the supplied cursor", async () => {
    vi.spyOn(Date, "now").mockReturnValue(2_000_000);
    const items = Array.from(
      { length: ACTIVITY_OLDER_PAGE_SIZE },
      (_, index) => ({ id: `item-${index}`, start_time: 990 - index }),
    );
    const callWS = vi.fn().mockResolvedValue({ items });
    const api = { callWS } as unknown as HomeAssistantApi;

    const page = await listActivityWindow(
      api,
      "camera.front",
      "camera_optics/reviews/list",
      {
        before: 991,
        historyDays: 1,
        limit: ACTIVITY_OLDER_PAGE_SIZE,
      },
    );

    expect(page.hasMore).toBe(true);
    expect(page.nextBefore).toBe(941);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        before: 991,
        limit: ACTIVITY_OLDER_PAGE_SIZE,
        summary_only: false,
      }),
    );
  });

  it("stops pagination when a provider returns a partial page", async () => {
    const item = { id: "only-item", start_time: Date.now() / 1000 - 1 };
    const api = {
      callWS: vi.fn().mockResolvedValue({ items: [item] }),
    } as unknown as HomeAssistantApi;

    await expect(
      listActivityWindow(api, "camera.front", "camera_optics/events/list", {
        historyDays: 1,
      }),
    ).resolves.toEqual({ hasMore: false, items: [item] });
  });

  it("requests one exact review day independently of history days", async () => {
    const items = Array.from(
      { length: ACTIVITY_INITIAL_PAGE_SIZE },
      (_, index) => ({ id: `review-${index}`, start_time: 100 - index }),
    );
    const callWS = vi.fn().mockResolvedValue({ items });
    const api = { callWS } as unknown as HomeAssistantApi;

    const page = await listReviews(api, "camera.front", {
      historyDays: 5,
      selectedDate: "2026-09-01",
      timezone: "America/Chicago",
    });

    expect(page.hasMore).toBe(true);
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/reviews/list",
      entity_id: "camera.front",
      selected_date: "2026-09-01",
      timezone: "America/Chicago",
      limit: ACTIVITY_INITIAL_PAGE_SIZE,
      bypass_cache: false,
      summary_only: false,
    });
  });

  it("retrieves compact review-date availability separately from review rows", async () => {
    const callWS = vi.fn().mockResolvedValue({
      dates: ["2026-09-01", "2026-11-09"],
    });
    const api = { callWS } as unknown as HomeAssistantApi;

    await expect(
      listReviewDates(api, "camera.front", "America/Chicago"),
    ).resolves.toEqual(["2026-09-01", "2026-11-09"]);
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/reviews/dates",
      entity_id: "camera.front",
      timezone: "America/Chicago",
    });
  });
});
