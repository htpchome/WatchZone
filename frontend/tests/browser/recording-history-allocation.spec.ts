import { expect, test, type Page } from "@playwright/test";
import type { ReviewItem } from "../../src/api/reviews";
import type { HomeAssistantApi } from "../../src/core/home-assistant";
import type { RecordingHistory } from "../../src/features/media-viewer/recording-history";
import type { RecordingDayList } from "../../src/features/media-viewer/recording-history/day-list";

async function installHistory(
  page: Page,
  height: number,
  clearance: number,
  view: "timeline" | "events" = "timeline",
): Promise<void> {
  await page.goto("/");
  await page.evaluate(
    async ({ height, clearance, view }) => {
      const historyPath =
        "/src/features/media-viewer/recording-history/index.ts";
      const listPath =
        "/src/features/media-viewer/recording-history/day-list.ts";
      const tokenPath = "/src/styles/theme-tokens.ts";
      const [{ themeTokens }] = await Promise.all([
        import(tokenPath),
        import(historyPath),
        import(listPath),
      ]);
      const now = Date.UTC(2026, 11, 5, 16);
      Date.now = () => now;
      const owner = document.createElement("div");
      owner.style.cssText = `width:390px;height:${height}px;--wzc-media-safe-area-underlap:${clearance}px`;
      const root = owner.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = `${themeTokens.cssText}
      .slot { display:grid;grid-template-rows:minmax(0,1fr);height:100%;overflow:hidden }
      .history-content { height:100%;min-height:0 }
    `;
      const slot = document.createElement("div");
      slot.className = "slot";
      const history = document.createElement(
        "wzc-recording-history",
      ) as RecordingHistory;
      history.className = "history-content";
      const reviews: ReviewItem[] = Array.from({ length: 6 }, (_, index) => ({
        id: String(index),
        camera: "front",
        classification: "alert",
        start_time: now / 1000 - 10 - index * 20,
        end_time: now / 1000 - index * 20,
        labels: ["person"],
        sub_labels: [],
        zones: ["porch"],
        related_event_ids: [],
        thumbnail_url: null,
        reviewed: false,
        revision: "test",
        playback_sources: [],
        preferred_transport: "hls",
        media_start_time: now / 1000 - 10 - index * 20,
        media_end_time: now / 1000 - index * 20,
        clip_url: null,
        snapshot_url: null,
        preview_url: null,
        analysis_description: null,
        analysis_concerns: [],
        analysis_score: null,
        analysis_title: null,
        score: null,
      }));
      history.api = {
        locale: { language: "en", time_zone: "UTC", time_format: "24" },
        callWS: async ({ type }: { type: string }) => ({
          items:
            type === "camera_optics/events/list"
              ? reviews.map((review) => ({
                  id: `event-${review.id}`,
                  camera: review.camera,
                  start_time: review.start_time,
                  end_time: review.end_time,
                  label: "person",
                  sub_label: null,
                  zones: review.zones,
                  thumbnail_url: null,
                  snapshot_url: null,
                  clip_url: null,
                  has_clip: false,
                  has_snapshot: false,
                  score: null,
                  revision: "test",
                  playback_sources: [],
                  preferred_transport: "hls",
                }))
              : reviews,
        }),
        resolveUrl: (path: string) => path,
      } as unknown as HomeAssistantApi;
      history.request = {
        binding: {
          snapshot: () => ({
            entityId: "camera.front",
            cameraLabel: "Front",
            selectedDate: "2026-12-05",
            availableDates: [],
            hours: [],
            loading: false,
          }),
          subscribe: () => () => undefined,
          selectDate: () => undefined,
        },
        onPlayback: () => undefined,
      };
      if (view === "events") {
        const list = document.createElement(
          "wzc-recording-history-list",
        ) as RecordingDayList;
        list.api = history.api;
        list.descriptor = {
          entityId: "camera.front",
          cameraLabel: "Front",
          selectedDate: "2026-12-05",
          view: "events",
        };
        list.style.setProperty(
          "--wzc-history-trailing-clearance",
          "var(--wzc-media-safe-area-underlap)",
        );
        slot.append(list);
      } else slot.append(history);
      root.append(style, slot);
      document.body.style.margin = "0";
      document.body.replaceChildren(owner);
    },
    { height, clearance, view },
  );
}

for (const { height, clearance } of [
  { height: 240, clearance: 34 },
  { height: 180, clearance: 0 },
  { height: 120, clearance: 34 },
]) {
  test(`timeline respects a ${height}px allocation with ${clearance}px edge clearance`, async ({
    page,
  }) => {
    await installHistory(page, height, clearance);
    const history = page.locator("wzc-recording-history");
    const rail = history.locator("wzc-timeline");
    const tools = history.locator(".timeline-tools");
    await expect(rail.getByRole("slider")).toBeVisible();
    const allocation = (await history.boundingBox())!;
    const railBox = (await rail.boundingBox())!;
    const toolBox = (await tools.boundingBox())!;
    expect(Math.abs(railBox.height - (height - clearance))).toBeLessThan(1);
    expect(Math.abs(toolBox.height - railBox.height)).toBeLessThan(1);
    const playhead = (await rail.locator(".playhead").boundingBox())!;
    expect(
      Math.abs(
        playhead.y + playhead.height / 2 - railBox.y - railBox.height / 2,
      ),
    ).toBeLessThan(1);
    for (const label of ["Live camera", "Zoom in", "Zoom out"]) {
      const button = tools.getByRole("button", { name: label, exact: true });
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(toolBox.y - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(
        toolBox.y + toolBox.height + 1,
      );
      expect(box.y + box.height).toBeLessThanOrEqual(
        allocation.y + height - clearance + 1,
      );
      expect(box.height).toBeCloseTo(44, 2);
    }
  });
}

test("inline day list scrolls its final tile above edge clearance", async ({
  page,
}) => {
  await installHistory(page, 220, 34, "events");
  const history = page.locator("wzc-recording-history-list");
  const list = history.locator(".review-list");
  await expect(list.locator(".event-tile")).toHaveCount(6);
  await list.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  const allocation = (await history.boundingBox())!;
  const tile = (await list.locator(".event-tile").last().boundingBox())!;
  expect(tile.y + tile.height).toBeLessThanOrEqual(
    allocation.y + allocation.height - 34 + 1,
  );
});
