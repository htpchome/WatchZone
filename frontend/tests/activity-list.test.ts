import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ACTIVITY_LIST_INTENT_EVENT,
  ACTIVITY_LIST_TAG,
} from "../src/core/constants";
import type {
  ActivityList,
  ActivityListIntent,
  ActivityListItem,
} from "../src/ui/activity-list";
import "../src/ui/activity-list";
import { iconPath } from "../src/ui/icons";

function item(revision: string): ActivityListItem {
  return {
    cameraLabel: "Front",
    classification: "alert",
    clipUrl: "/review.mp4",
    endTime: null,
    id: "review-1",
    inProgress: true,
    objectLabels: ["person"],
    playbackSources: [],
    playable: true,
    preferredTransport: "file",
    revision,
    snapshotUrl: "/snapshot.jpg?v=active",
    startTime: 100,
    thumbnailUrl: "/thumbnail.webp?v=active",
    zones: [],
  };
}

describe("activity list media failures", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("exposes the selected tile presentation on its viewport", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.presentation = "compact-dense";
    list.items = [item("dense")];
    document.body.append(list);
    await list.updateComplete;

    expect(
      list.shadowRoot?.querySelector(".viewport.compact-dense"),
    ).not.toBeNull();
  });

  it("presents thumbnail reviews with isolated AI and media actions and shared image fallback", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.presentation = "thumbnail";
    list.reviewTiles = true;
    list.items = [
      {
        ...item("rail"),
        analysisTitle: "Person at door",
        analysisDescription: "A person arrived.",
      },
    ];
    const intents: ActivityListIntent[] = [];
    list.addEventListener(ACTIVITY_LIST_INTENT_EVENT, (event) =>
      intents.push((event as CustomEvent<ActivityListIntent>).detail),
    );
    document.body.append(list);
    await list.updateComplete;
    const root = list.shadowRoot!;
    expect(
      root.querySelector(".viewport.thumbnail-presentation"),
    ).not.toBeNull();
    expect(root.querySelector(".viewport.thumbnail")).toBeNull();
    expect(root.querySelector("wzc-media-day-header")).toBeNull();
    expect(root.querySelector(".details")).toBeNull();
    expect(root.querySelector(".thumbnail-footer")?.textContent).toContain(
      "Person",
    );
    expect(root.querySelector(".thumbnail-footer time")).not.toBeNull();
    root.querySelector<HTMLButtonElement>(".analysis-title")!.click();
    expect(intents.map(({ kind }) => kind)).toEqual(["open_analysis"]);
    root.querySelector<HTMLButtonElement>(".tile-player")!.click();
    expect(intents.map(({ kind }) => kind)).toEqual([
      "open_analysis",
      "open_media",
    ]);
    root.querySelector("img.thumbnail")!.dispatchEvent(new Event("error"));
    await list.updateComplete;
    expect(root.querySelector("img.thumbnail")?.getAttribute("src")).toBe(
      "/snapshot.jpg?v=active",
    );
    root.querySelector("img.thumbnail")!.dispatchEvent(new Event("error"));
    await list.updateComplete;
    expect(root.querySelector("img.thumbnail")).toBeNull();
    expect(root.querySelector(".placeholder svg")).not.toBeNull();
  });

  it("keeps thumbnail review dates out of the row geometry", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.presentation = "thumbnail";
    list.estimatedDayCount = 4;
    list.estimatedItemCount = 2;
    list.items = [
      item("first"),
      { ...item("second"), id: "older", startTime: 100 - 86_400 },
    ];
    document.body.append(list);
    await list.updateComplete;
    expect(list.shadowRoot?.querySelectorAll(".day-group")).toHaveLength(1);
    expect(list.shadowRoot?.querySelectorAll(".tile")).toHaveLength(2);
    expect(list.shadowRoot?.querySelector(".unloaded-space")).toBeNull();
  });

  it("combines Review time and date without changing Event metadata", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.listKey = "reviews.list";
    list.items = [
      { ...item("timestamp"), zones: ["Front porch"], reviewed: false },
    ];
    document.body.append(list);
    await list.updateComplete;

    expect(list.shadowRoot?.querySelector(".metadata.timestamp")).toBeNull();
    list.reviewTiles = true;
    await list.updateComplete;

    const timestamp = list.shadowRoot?.querySelector(".metadata.timestamp");
    expect(list.shadowRoot?.querySelector(".viewport.reviews")).not.toBeNull();
    expect(timestamp?.querySelector(".timestamp-time")).not.toBeNull();
    expect(timestamp?.querySelector(".timestamp-date")).not.toBeNull();
    expect(
      list.shadowRoot?.querySelector(".metadata.zone")?.textContent,
    ).toContain("Front porch");
    expect(list.shadowRoot?.querySelector(".review-state")).not.toBeNull();

    list.presentation = "compact-dense";
    await list.updateComplete;
    expect(list.shadowRoot?.querySelector(".metadata.timestamp")).toBeNull();
    expect(
      list.shadowRoot?.querySelectorAll(".details > .metadata:not(.zone)")
        .length,
    ).toBe(2);

    list.listKey = "events.list";
    list.reviewTiles = false;
    await list.updateComplete;

    expect(list.shadowRoot?.querySelector(".viewport.reviews")).toBeNull();
    expect(list.shadowRoot?.querySelector(".metadata.timestamp")).toBeNull();
    expect(
      list.shadowRoot?.querySelectorAll(".details > .metadata:not(.zone)")
        .length,
    ).toBe(2);
  });

  it("sizes its natural viewport between three and five loaded rows", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.presentation = "compact";
    list.items = [item("short-list")];
    document.body.append(list);
    await list.updateComplete;

    const viewport = list.shadowRoot?.querySelector<HTMLElement>(".viewport");
    expect(
      viewport?.style.getPropertyValue("--wzc-activity-list-natural-rows"),
    ).toBe("3");

    list.items = Array.from({ length: 8 }, (_, index) => ({
      ...item(`long-list-${index}`),
      id: `review-${index}`,
    }));
    await list.updateComplete;
    expect(
      viewport?.style.getPropertyValue("--wzc-activity-list-natural-rows"),
    ).toBe("5");
  });

  it("uses the canonical reviewed and unreviewed state icons", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.items = [{ ...item("reviewed-icon"), reviewed: true }];
    document.body.append(list);
    await list.updateComplete;

    expect(
      list.shadowRoot
        ?.querySelector(".review-state-indicator path")
        ?.getAttribute("d"),
    ).toBe(iconPath("checkCircleOutline"));

    list.items = [{ ...item("unreviewed-icon"), reviewed: false }];
    await list.updateComplete;
    expect(
      list.shadowRoot
        ?.querySelector(".review-state-indicator path")
        ?.getAttribute("d"),
    ).toBe(iconPath("checkboxMarkedCirclePlusOutline"));
    expect(list.shadowRoot?.querySelector(".review-state-plus")).toBeNull();
  });

  it("clears stale Top visibility when a retained list reconnects at the beginning", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.items = Array.from({ length: 4 }, (_, index) => ({
      ...item(`scroll-${index}`),
      id: `review-${index}`,
      startTime: 100 - index,
    }));
    document.body.append(list);
    await list.updateComplete;
    const scroller = list.shadowRoot?.querySelector<HTMLElement>(".scroller");
    if (!scroller) throw new Error("Expected activity scroller.");
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 800 },
      scrollTop: { configurable: true, value: 200, writable: true },
    });
    const tile = scroller.querySelector<HTMLElement>(".tile");
    if (!tile) throw new Error("Expected activity tile.");
    tile.getBoundingClientRect = () => ({ height: 80 }) as DOMRect;
    scroller.dispatchEvent(new Event("scroll"));
    await list.updateComplete;
    expect(
      list.shadowRoot?.querySelector("wzc-scroll-top")?.hasAttribute("hidden"),
    ).toBe(false);

    list.remove();
    scroller.scrollTop = 0;
    document.body.append(list);
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    await list.updateComplete;

    expect(
      list.shadowRoot?.querySelector("wzc-scroll-top")?.hasAttribute("hidden"),
    ).toBe(true);
  });

  it("does not retry or flash the same failed media across metadata revisions", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    const retries: ActivityListIntent[] = [];
    list.addEventListener(ACTIVITY_LIST_INTENT_EVENT, (event) => {
      const detail = (event as CustomEvent<ActivityListIntent>).detail;
      if (detail.kind === "retry_media") retries.push(detail);
    });
    list.items = [item("revision-1")];
    document.body.append(list);
    await list.updateComplete;

    const thumbnail = list.shadowRoot?.querySelector<HTMLImageElement>(
      'img[src="/thumbnail.webp?v=active"]',
    );
    expect(thumbnail).not.toBeNull();
    expect(thumbnail?.classList.contains("loaded")).toBe(false);
    expect(list.shadowRoot?.querySelector(".placeholder svg")).not.toBeNull();
    thumbnail?.dispatchEvent(new Event("error"));
    expect(thumbnail?.classList.contains("loaded")).toBe(false);
    await list.updateComplete;

    expect(
      list.shadowRoot?.querySelector<HTMLImageElement>(
        'img[src="/snapshot.jpg?v=active"]',
      ),
    ).not.toBeNull();

    list.items = [item("revision-2")];
    await list.updateComplete;
    expect(
      list.shadowRoot?.querySelector<HTMLImageElement>(
        'img[src="/thumbnail.webp?v=active"]',
      ),
    ).toBeNull();

    const snapshot = list.shadowRoot?.querySelector<HTMLImageElement>(
      'img[src="/snapshot.jpg?v=active"]',
    );
    expect(snapshot?.classList.contains("loaded")).toBe(false);
    snapshot?.dispatchEvent(new Event("load"));
    await list.updateComplete;
    expect(snapshot?.classList.contains("loaded")).toBe(true);
    snapshot?.dispatchEvent(new Event("error"));
    expect(snapshot?.classList.contains("loaded")).toBe(false);
    await list.updateComplete;
    expect(list.shadowRoot?.querySelector(".placeholder")).not.toBeNull();

    list.items = [item("revision-3")];
    await list.updateComplete;
    expect(list.shadowRoot?.querySelector(".thumbnail")).toBeNull();
    expect(retries).toHaveLength(2);
  });

  it("renders one badge lane with a terminal overflow summary", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.items = [
      {
        ...item("badge-layout"),
        cameraBadgeLabel: "Front",
        objectLabels: ["one", "two", "three", "four", "five", "six"],
        typeBadge: { label: "alert", variant: "danger" },
      },
    ];
    document.body.append(list);
    await list.updateComplete;

    expect(
      list.shadowRoot?.querySelectorAll(".badges wzc-badge[data-badge-index]"),
    ).toHaveLength(8);
    expect(
      list.shadowRoot?.querySelector(".badges .badge-summary[hidden]"),
    ).not.toBeNull();
  });

  it("requests one older page when scrolling near the loaded boundary", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    const intents: ActivityListIntent[] = [];
    list.addEventListener(ACTIVITY_LIST_INTENT_EVENT, (event) => {
      intents.push((event as CustomEvent<ActivityListIntent>).detail);
    });
    list.hasMore = true;
    list.items = [item("progressive")];
    document.body.append(list);
    await list.updateComplete;

    const scroller = list.shadowRoot?.querySelector<HTMLElement>(".scroller");
    expect(scroller).not.toBeNull();
    Object.defineProperties(scroller, {
      clientHeight: { configurable: true, value: 200 },
      scrollHeight: { configurable: true, value: 1_000 },
      scrollTop: { configurable: true, value: 750, writable: true },
    });
    scroller?.dispatchEvent(new Event("scroll"));

    expect(intents).toContainEqual({ kind: "load_more" });
    scroller?.dispatchEvent(new Event("scroll"));
    expect(intents.filter(({ kind }) => kind === "load_more")).toHaveLength(1);
  });

  it("returns reviews and events to the top of their shared list", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.items = [item("top-control")];
    document.body.append(list);
    await list.updateComplete;
    const scroller = list.shadowRoot?.querySelector<HTMLElement>(".scroller");
    if (!scroller) throw new Error("Expected activity scroller.");
    scroller.scrollTop = 750;
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );

    list.shadowRoot
      ?.querySelector("wzc-scroll-top")
      ?.shadowRoot?.querySelector<HTMLButtonElement>('button[aria-label="Top"]')
      ?.click();

    expect(scroller.scrollTop).toBe(0);
  });

  it.each([
    { position: "at the top", initialScroll: 0, expectedScroll: 0 },
    {
      position: "scrolled into history",
      initialScroll: 100,
      expectedScroll: 150,
    },
  ])(
    "handles prepended activity while $position",
    async ({ initialScroll, expectedScroll }) => {
      const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
      const existing = { ...item("existing"), id: "existing" };
      list.items = [existing];
      document.body.append(list);
      await list.updateComplete;

      const scroller = list.shadowRoot?.querySelector<HTMLElement>(".scroller");
      const existingTile = list.shadowRoot?.querySelector<HTMLElement>(
        '[data-activity-id="existing"]',
      );
      expect(scroller).not.toBeNull();
      expect(existingTile).not.toBeNull();
      Object.defineProperty(scroller, "scrollTop", {
        configurable: true,
        value: initialScroll,
        writable: true,
      });
      vi.spyOn(scroller!, "getBoundingClientRect").mockReturnValue(
        rect(0, 200),
      );
      vi.spyOn(existingTile!, "getBoundingClientRect").mockImplementation(() =>
        list.shadowRoot?.querySelectorAll(".tile").length === 1
          ? rect(10, 60)
          : rect(60, 110),
      );

      list.items = [
        { ...item("inserted"), id: "inserted", startTime: 101 },
        existing,
      ];
      await list.updateComplete;

      expect(scroller?.scrollTop).toBe(expectedScroll);
    },
  );

  it("reserves scroll space for indexed rows that are not loaded yet", async () => {
    const list = document.createElement(ACTIVITY_LIST_TAG) as ActivityList;
    list.estimatedDayCount = 3;
    list.estimatedItemCount = 100;
    list.items = [{ ...item("first"), id: "first" }];
    document.body.append(list);
    await list.updateComplete;

    expect(
      list.shadowRoot?.querySelector<HTMLElement>(".unloaded-space")?.style
        .blockSize,
    ).toContain("99 *");

    list.items = [
      { ...item("first"), id: "first" },
      { ...item("second"), id: "second" },
    ];
    await list.updateComplete;
    expect(
      list.shadowRoot?.querySelector<HTMLElement>(".unloaded-space")?.style
        .blockSize,
    ).toContain("98 *");
  });
});

function rect(top: number, bottom: number): DOMRect {
  return {
    bottom,
    height: bottom - top,
    left: 0,
    right: 100,
    top,
    width: 100,
    x: 0,
    y: top,
    toJSON: () => ({}),
  };
}
