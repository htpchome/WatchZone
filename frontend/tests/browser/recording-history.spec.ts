import { expect, test, type Page } from "@playwright/test";

async function installHistory(
  page: Page,
  dark: boolean,
  live = false,
  delayedLive = false,
) {
  await page.route("**/history-preview.svg*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 120));
    await route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="100"><rect width="180" height="100" fill="#567"/></svg>',
    });
  });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.addScriptTag({
    type: "module",
    url: "/src/features/media-viewer/recording-history/index.ts",
  });
  await page.evaluate(
    ({ dark, live, delayedLive }) => {
      const card = document.querySelector("camera-optics-card")!;
      const root = card.shadowRoot!;
      const sheet = document.createElement(
        "wzc-recording-history",
      ) as HTMLElement & { api: unknown; request: unknown };
      const start = Date.parse("2026-11-09T22:00:00Z") / 1000;
      let date = "2026-11-09";
      const listeners = new Set<() => void>();
      const liveListeners = new Set<() => void>();
      let liveReady = !delayedLive;
      const state = {
        attached: 0,
        released: 0,
        timelineRequests: 0,
        timestamp: 0,
        start,
        subscriptions: 0,
        setLiveReady: () => {
          liveReady = true;
          for (const listener of liveListeners) listener();
        },
      };
      (window as unknown as { historyFixture: typeof state }).historyFixture =
        state;
      card.setAttribute(
        "style",
        `--wzc-task-dialog-background:${dark ? "rgba(25, 28, 31, 0.35)" : "rgba(245, 246, 247, 0.35)"};--wzc-color-text-1:${dark ? "#eee" : "#222"};--wzc-color-primary:#008fb7;--wzc-color-on-primary:#fff;color-scheme:${dark ? "dark" : "light"}`,
      );
      const review = {
        id: "review-1",
        camera: "front",
        classification: "alert",
        start_time: start,
        end_time: start + 3,
        labels: ["person"],
        sub_labels: [],
        zones: ["Porch"],
        related_event_ids: ["person-1"],
        thumbnail_url: "/history-preview.svg",
        reviewed: false,
        revision: "one",
        playback_sources: [],
        preferred_transport: "file",
        media_start_time: start,
        media_end_time: start + 3,
      };
      sheet.api = {
        locale: { language: "en", time_zone: "UTC", time_format: "24" },
        resolveUrl: (path: string) => new URL(path, location.origin).href,
        callWS: async (message: Record<string, unknown>) => {
          if (message.type === "auth/sign_path") return { path: message.path };
          if (message.type === "camera_optics/recordings/timeline") {
            state.timelineRequests++;
            return {
              motion_status: "ready",
              preview_status: "ready",
              motion: [{ start_time: start, end_time: start + 3, level: 80 }],
              previews: [
                {
                  id: "preview",
                  kind: "image",
                  url: "/history-preview.svg",
                  content_type: "image/svg+xml",
                  start_time: start,
                  end_time: start + 3,
                },
              ],
            };
          }
          if (message.type === "camera_optics/reviews/list")
            return { items: [review] };
          if (message.type === "camera_optics/reviews/tracking_details")
            return {
              objects: [
                {
                  id: "person-1",
                  label: "person",
                  sub_label: null,
                  start_time: start,
                  end_time: start + 3,
                  events: [
                    {
                      kind: "entered_zone",
                      timestamp: start + 1,
                      zones: ["Porch"],
                      score: 0.9,
                      area: 1,
                      area_percentage: 1,
                      ratio: 1,
                    },
                  ],
                },
              ],
              review_id: "review-1",
            };
          return undefined;
        },
      };
      sheet.request = {
        initialView: "timeline",
        initialTimestamp: live ? undefined : start + 1,
        binding: {
          snapshot: () => ({
            entityId: "camera.front",
            cameraLabel: "Front porch",
            selectedDate: date,
            availableDates: ["2026-11-08", "2026-11-09"],
            loading: false,
            hours:
              date === "2026-11-09"
                ? [
                    {
                      id: "hour",
                      camera: "front",
                      start_time: start,
                      end_time: start + 3,
                      duration: 3,
                      download_url: "/tests/browser/fixtures/recording.mp4",
                      playback_sources: [
                        {
                          url: "/tests/browser/fixtures/recording.mp4",
                          content_type: "video/mp4",
                          transport: "file",
                        },
                      ],
                      preferred_transport: "file",
                      revision: "one",
                      spans: [
                        {
                          start_time: start,
                          end_time: start + 3,
                          media_offset: 0,
                        },
                      ],
                      selection_spans: [
                        { start_time: start, end_time: start + 3 },
                      ],
                      selection_start_time: start,
                      selection_end_time: start + 3,
                      timeline_start_time: start,
                      timeline_end_time: start + 3600,
                      markers: [
                        {
                          id: "review-1",
                          classification: "alert",
                          start_time: start,
                          end_time: start + 3,
                          thumbnail_url: "/history-preview.svg",
                        },
                      ],
                    },
                  ]
                : [],
          }),
          subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
          selectDate: (value: string) => {
            date = value;
            for (const listener of listeners) listener();
          },
        },
        livePort: {
          subscribe: (listener: () => void) => {
            liveListeners.add(listener);
            state.subscriptions++;
            return () => {
              liveListeners.delete(listener);
              state.subscriptions--;
            };
          },
          attach: (host: HTMLElement) => {
            if (!liveReady) return undefined;
            state.attached++;
            const player = document.createElement("div");
            player.className = "retained-live-test";
            player.textContent = "Live camera";
            host.append(player);
            return {
              get active() {
                return player.parentNode === host;
              },
              release: () => {
                state.released++;
                player.remove();
              },
            };
          },
        },
        onPosition: (_entity: string, timestamp: number) => {
          state.timestamp = timestamp;
        },
      };
      sheet.addEventListener("wzc-recording-history-close", () =>
        sheet.remove(),
      );
      root.append(sheet);
    },
    { dark, live, delayedLive },
  );
  await expect(page.locator("wzc-recording-history dialog")).toBeVisible();
  return page.locator("wzc-recording-history");
}

test("waits for a delayed retained live presentation and releases its subscription", async ({
  page,
}) => {
  const sheet = await installHistory(page, false, true, true);
  await expect(sheet.locator(".media .spinner")).toBeVisible();
  await page.evaluate(() =>
    (
      window as unknown as { historyFixture: { setLiveReady(): void } }
    ).historyFixture.setLiveReady(),
  );
  await expect(sheet.locator(".retained-live-test")).toHaveText("Live camera");
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { historyFixture: { subscriptions: number } })
          .historyFixture.subscriptions,
    ),
  ).toBe(0);
});

for (const phone of [false, true]) {
  test.describe(phone ? "phone history" : "desktop history", () => {
    test.use({
      viewport: { width: phone ? 390 : 1280, height: phone ? 844 : 1000 },
      ...(phone
        ? {
            userAgent:
              "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
          }
        : {}),
    });
    for (const dark of [false, true]) {
      test(`history navigation, previews and themes ${dark ? "dark" : "light"}`, async ({
        page,
      }, testInfo) => {
        const sheet = await installHistory(page, dark);
        const navigation = sheet.locator("wzc-recording-navigation");
        await expect(navigation.getByRole("tab")).toHaveText([
          "Hourly",
          "Timeline",
          "Details",
          "Events",
        ]);
        const dimensions = await sheet.locator("dialog").evaluate((dialog) => {
          const rect = dialog.getBoundingClientRect();
          const canvas = document.createElement("canvas");
          const context = canvas.getContext("2d")!;
          context.fillStyle = getComputedStyle(dialog).backgroundColor;
          context.fillRect(0, 0, 1, 1);
          return {
            width: rect.width,
            left: rect.left,
            overflow: dialog.scrollWidth > dialog.clientWidth + 1,
            color: Array.from(context.getImageData(0, 0, 1, 1).data),
          };
        });
        expect(dimensions.overflow).toBe(false);
        expect(dimensions.color).toEqual(
          dark ? [25, 28, 31, 255] : [245, 246, 247, 255],
        );
        if (phone) expect(dimensions.width).toBe(390);
        else {
          expect(dimensions.width).toBeLessThan(1000);
          expect(dimensions.left).toBeCloseTo((1280 - dimensions.width) / 2, 0);
        }
        for (const arrow of await navigation.locator(".day").all()) {
          const box = await arrow.boundingBox();
          expect(box?.width).toBeGreaterThanOrEqual(44);
          expect(box?.height).toBeGreaterThanOrEqual(44);
        }
        await sheet.getByRole("button", { name: "Zoom out" }).click();
        await expect
          .poll(() =>
            sheet
              .locator("wzc-timeline")
              .evaluate(
                (e) =>
                  (e as HTMLElement & { visibleDuration: number })
                    .visibleDuration,
              ),
          )
          .toBe(7200);
        await navigation
          .getByRole("tab", { name: "Details", exact: true })
          .click();
        await expect(sheet.locator(".timeline-tools")).toHaveCount(0);
        await expect(sheet.locator(".detail-heading")).toContainText(
          "1 object",
        );
        await sheet.locator(".detail-heading").first().click();
        await expect(sheet.locator(".tracking-event")).toContainText("Porch");
        await expect(sheet.locator(".tracking-event")).toContainText("90%");
        await navigation
          .getByRole("tab", { name: "Events", exact: true })
          .click();
        await expect(sheet.locator(".event-tile")).toHaveCount(1);
        await navigation
          .getByRole("tab", { name: "Timeline", exact: true })
          .click();
        await sheet.locator("wzc-timeline").evaluate((rail) => {
          const start = (
            window as unknown as { historyFixture: { start: number } }
          ).historyFixture.start;
          rail.dispatchEvent(
            new CustomEvent("wzc-timeline-change", {
              bubbles: true,
              composed: true,
              detail: { phase: "start", timestamp: start + 1, live: false },
            }),
          );
          for (let i = 0; i < 40; i++)
            rail.dispatchEvent(
              new CustomEvent("wzc-timeline-change", {
                bubbles: true,
                composed: true,
                detail: {
                  phase: "change",
                  timestamp: start + 1 + i / 40,
                  live: false,
                },
              }),
            );
        });
        await expect(sheet.locator(".preview-status .spinner")).toBeVisible();
        await expect
          .poll(() =>
            sheet
              .locator("canvas")
              .evaluate((canvas) => (canvas as HTMLCanvasElement).width),
          )
          .toBe(180);
        expect(
          await page.evaluate(
            () =>
              (
                window as unknown as {
                  historyFixture: { timelineRequests: number };
                }
              ).historyFixture.timelineRequests,
          ),
        ).toBeLessThanOrEqual(4);
        await sheet
          .locator("dialog")
          .screenshot({ path: testInfo.outputPath("history.png") });
        await sheet
          .getByRole("button", { name: "Live camera", exact: true })
          .click();
        await expect(sheet.locator(".retained-live-test")).toHaveText(
          "Live camera",
        );
        if (phone) {
          for (const size of [
            { width: 844, height: 390 },
            { width: 568, height: 320 },
            { width: 320, height: 568 },
          ]) {
            await page.setViewportSize(size);
            await expect
              .poll(() =>
                sheet.evaluate((element) => {
                  const body = element
                    .shadowRoot!.querySelector(".body")!
                    .getBoundingClientRect();
                  const rail = element
                    .shadowRoot!.querySelector("wzc-timeline")!
                    .getBoundingClientRect();
                  return [
                    ...element.shadowRoot!.querySelectorAll(
                      ".timeline-tools button",
                    ),
                  ].every((button) => {
                    const bounds = button.getBoundingClientRect();
                    return (
                      bounds.width >= 44 &&
                      bounds.height >= 44 &&
                      bounds.top >= body.top - 1 &&
                      bounds.bottom <= body.bottom + 1 &&
                      bounds.left >= rail.right - 1 &&
                      bounds.right <= body.right + 1
                    );
                  });
                }),
              )
              .toBe(true);
          }
        }
        await navigation
          .getByRole("tab", { name: "Hourly", exact: true })
          .click();
        await expect(sheet).toHaveCount(0);
        expect(
          await page.evaluate(
            () =>
              (window as unknown as { historyFixture: { released: number } })
                .historyFixture.released,
          ),
        ).toBe(1);
      });
    }
  });
}
