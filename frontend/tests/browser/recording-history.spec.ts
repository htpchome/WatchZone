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
      document.body.style.margin = "0";
      const header = document.createElement("button");
      header.textContent = "HA header";
      header.style.cssText =
        "position:fixed;top:0;left:0;width:100%;height:56px;z-index:1";
      document.body.prepend(header);
      const sheet = document.createElement(
        "wzc-recording-history",
      ) as HTMLElement & { api: unknown; request: unknown };
      const start = Date.parse("2026-11-09T22:00:00Z") / 1000;
      let date = "2026-11-09";
      const listeners = new Set<() => void>();
      const liveListeners = new Set<() => void>();
      let liveReady = !delayedLive;
      let loading = false;
      const state = {
        attached: 0,
        released: 0,
        timelineRequests: 0,
        timestamp: 0,
        start,
        subscriptions: 0,
        headerClicks: 0,
        slideOffsets: [] as number[],
        mediaLefts: [] as number[],
        mediaSamples: [] as unknown[],
        setLoading: (value: boolean) => {
          loading = value;
          for (const listener of listeners) listener();
        },
        setLiveReady: () => {
          liveReady = true;
          for (const listener of liveListeners) listener();
        },
      };
      header.addEventListener("click", () => state.headerClicks++);
      (window as unknown as { historyFixture: typeof state }).historyFixture =
        state;
      card.setAttribute(
        "style",
        `display:block;position:absolute;left:24px;top:80px;width:calc(100vw - 48px);height:calc(100dvh - 104px);--wzc-task-dialog-background:${dark ? "rgba(25, 28, 31, 0.35)" : "rgba(245, 246, 247, 0.35)"};--wzc-color-text-1:${dark ? "#eee" : "#222"};--wzc-color-primary:#008fb7;--wzc-color-on-primary:#fff;color-scheme:${dark ? "dark" : "light"}`,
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
        anchor: card,
        initialView: "timeline",
        initialTimestamp: live ? undefined : start + 1,
        binding: {
          snapshot: () => ({
            entityId: "camera.front",
            cameraLabel: "Front porch",
            selectedDate: date,
            availableDates: ["2026-11-08", "2026-11-09"],
            loading,
            hours:
              !loading && date === "2026-11-09"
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
              ready: Promise.resolve(true),
              transition: async () => true,
              get active() {
                return player.parentNode === host;
              },
              release: async () => {
                state.released++;
                player.remove();
                return true;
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
      const sampleEntrance = () => {
        const surface = sheet.shadowRoot?.querySelector(".history-panel");
        const dialog = sheet.shadowRoot?.querySelector("dialog");
        const media = sheet.shadowRoot
          ?.querySelector(".media")
          ?.getBoundingClientRect();
        if (
          surface &&
          media &&
          media.width > 0 &&
          (dialog?.open || dialog?.matches(":popover-open"))
        ) {
          state.slideOffsets.push(
            new DOMMatrixReadOnly(getComputedStyle(surface).transform).m41,
          );
          state.mediaLefts.push(media.left);
          state.mediaSamples.push({
            card: card.getBoundingClientRect().toJSON(),
            dialog: dialog!.getBoundingClientRect().toJSON(),
            media: media.toJSON(),
            sheetTransform: getComputedStyle(
              sheet.shadowRoot!.querySelector(".sheet")!,
            ).transform,
            mediaTransform: getComputedStyle(
              sheet.shadowRoot!.querySelector(".media")!,
            ).transform,
            shown: dialog!.open || dialog!.matches(":popover-open"),
            dialogScroll: dialog!.scrollLeft,
            sheetScroll: sheet.shadowRoot!.querySelector(".sheet")!.scrollLeft,
            focused: sheet.shadowRoot!.activeElement?.outerHTML.slice(0, 120),
          });
        }
        if (sheet.isConnected && state.slideOffsets.length < 30)
          requestAnimationFrame(sampleEntrance);
      };
      requestAnimationFrame(sampleEntrance);
    },
    { dark, live, delayedLive },
  );
  await expect(page.locator("wzc-recording-history dialog")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("wzc-recording-history .history-panel")
        .evaluate(
          (element) =>
            new DOMMatrixReadOnly(getComputedStyle(element).transform).m41,
        ),
    )
    .toBe(0);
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
          context.fillStyle = getComputedStyle(
            dialog.querySelector(".sheet")!,
          ).backgroundColor;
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
        const card = (await page.locator("camera-optics-card").boundingBox())!;
        expect(dimensions.width).toBeCloseTo(card.width, 0);
        expect(dimensions.left).toBeCloseTo(card.x, 0);
        await page
          .getByRole("button", { name: "HA header", exact: true })
          .click();
        expect(
          await page.evaluate(
            () =>
              (
                window as unknown as {
                  historyFixture: { headerClicks: number };
                }
              ).historyFixture.headerClicks,
          ),
        ).toBe(1);
        await expect(sheet.locator("dialog")).toBeVisible();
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

test("card-local history moves chrome independently of stable media and keeps the timeline below it", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 1000 });
  const sheet = await installHistory(page, false);
  const dialog = sheet.locator("dialog");
  const mediaSamples = await page.evaluate(
    () =>
      (window as unknown as { historyFixture: { mediaSamples: unknown[] } })
        .historyFixture.mediaSamples,
  );
  expect(
    await page.evaluate(() =>
      (
        window as unknown as { historyFixture: { slideOffsets: number[] } }
      ).historyFixture.slideOffsets.some((offset) => offset > 10),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() => {
      const positions = (
        window as unknown as { historyFixture: { mediaLefts: number[] } }
      ).historyFixture.mediaLefts;
      return Math.max(...positions) - Math.min(...positions);
    }),
    JSON.stringify(mediaSamples),
  ).toBeLessThan(1);
  expect(
    await sheet.evaluate((element) => {
      const root = element.shadowRoot!;
      return (
        root.querySelector(".media")!.parentElement ===
          root.querySelector(".sheet") &&
        !root
          .querySelector(".history-panel")!
          .contains(root.querySelector(".media"))
      );
    }),
  ).toBe(true);
  await expect(sheet.locator("header .icon-button svg path")).toHaveAttribute(
    "d",
    /M18\.3 5\.71/,
  );

  const assertVerticalGeometry = async () => {
    await expect
      .poll(() =>
        sheet.evaluate((element) => {
          const root = element.shadowRoot!;
          const media = root.querySelector(".media")!.getBoundingClientRect();
          const navigation = root
            .querySelector("wzc-recording-navigation")!
            .getBoundingClientRect();
          const body = root.querySelector(".body")!.getBoundingClientRect();
          const rail = root
            .querySelector("wzc-timeline")
            ?.getBoundingClientRect();
          return {
            mediaClipped:
              getComputedStyle(root.querySelector(".media")!).overflow ===
              "hidden",
            ordered:
              media.bottom <= navigation.top + 1 &&
              navigation.bottom <= body.top + 1,
            railBelow:
              !rail ||
              (rail.top >= body.top - 1 && rail.bottom <= body.bottom + 1),
          };
        }),
      )
      .toEqual({ mediaClipped: true, ordered: true, railBelow: true });
    const card = (await page.locator("camera-optics-card").boundingBox())!;
    const overlay = (await dialog.boundingBox())!;
    for (const key of ["x", "y", "width", "height"] as const)
      expect(overlay[key]).toBeCloseTo(card[key], 0);
  };

  await assertVerticalGeometry();
  const handle = sheet.getByRole("slider", {
    name: "Camera stage height",
    exact: true,
  });
  const media = sheet.locator(".media");
  const originalHeight = (await media.boundingBox())!.height;
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    grip.x + grip.width / 2,
    grip.y + grip.height / 2 + 90,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await media.boundingBox())!.height)
    .toBeGreaterThan(originalHeight + 50);
  await assertVerticalGeometry();
  const resizedHeight = (await media.boundingBox())!.height;
  await page.evaluate(() =>
    (
      window as unknown as {
        historyFixture: { setLoading(value: boolean): void };
      }
    ).historyFixture.setLoading(true),
  );
  await sheet.locator("wzc-recording-navigation .day").first().click();
  await expect
    .poll(async () => (await media.boundingBox())!.height)
    .toBeCloseTo(resizedHeight, 0);
  await assertVerticalGeometry();
  await page.evaluate(() =>
    (
      window as unknown as {
        historyFixture: { setLoading(value: boolean): void };
      }
    ).historyFixture.setLoading(false),
  );
  await assertVerticalGeometry();
  await expect
    .poll(async () => (await media.boundingBox())!.height)
    .toBeCloseTo(resizedHeight, 0);
  await dialog.screenshot({
    path: testInfo.outputPath("history-card-desktop.png"),
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 568, height: 320 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport);
    await assertVerticalGeometry();
    await handle.focus();
    await page.keyboard.press("End");
    await assertVerticalGeometry();
    await page.keyboard.press("Home");
    await assertVerticalGeometry();
  }
  await dialog.screenshot({
    path: testInfo.outputPath("history-card-phone.png"),
  });
  await page.getByRole("button", { name: "HA header", exact: true }).click();
  await expect(dialog).toBeVisible();
  await sheet.evaluate((element) => {
    const offsets: number[] = [];
    (window as unknown as { exitOffsets: number[] }).exitOffsets = offsets;
    const sample = () => {
      const surface = element.shadowRoot?.querySelector(".history-panel");
      if (surface)
        offsets.push(
          new DOMMatrixReadOnly(getComputedStyle(surface).transform).m41,
        );
      if (element.isConnected) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (window as unknown as { exitOffsets: number[] }).exitOffsets.some(
        (offset) => offset > 10,
      ),
    ),
  ).toBe(true);
});
