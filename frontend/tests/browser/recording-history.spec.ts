import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const recording = readFileSync(
  new URL("./fixtures/live-presentation.mp4", import.meta.url),
);

async function installRecordings(
  page: Page,
  options: {
    dark: boolean;
    phone?: boolean;
    playerType?: "draggable" | "bottom_drawer";
    reviewCount?: number;
    mixedReviews?: boolean;
  },
) {
  await page.addInitScript(
    ({ phone }) => {
      Date.now = () => Date.UTC(2026, 11, 5, 16);
      if (phone) {
        Object.defineProperty(navigator, "userAgentData", {
          configurable: true,
          value: { mobile: true, platform: "Android" },
        });
        Object.defineProperty(navigator, "maxTouchPoints", {
          configurable: true,
          value: 5,
        });
      }
    },
    { phone: options.phone },
  );
  await page.route("**/history-recording.mp4*", (route) => {
    const headers = route.request().headers();
    const range = headers["range"]?.match(/^bytes=(\d+)-(\d*)$/);
    if (!range)
      return route.fulfill({ body: recording, contentType: "video/mp4" });
    const start = Number(range[1]);
    const end = Math.min(
      recording.length - 1,
      range[2] ? Number(range[2]) : recording.length - 1,
    );
    return route.fulfill({
      status: 206,
      body: recording.subarray(start, end + 1),
      contentType: "video/mp4",
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${recording.length}`,
      },
    });
  });
  await page.route("**/history-thumbnail.svg*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="100"><rect width="180" height="100" fill="#567"/></svg>',
    }),
  );
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element, options) => {
    const card = element as HTMLElement & {
      hass: unknown;
      setConfig(config: unknown): void;
    };
    const start = Date.UTC(2026, 11, 5, 15) / 1000;
    const sources = [
      {
        url: "/history-recording.mp4",
        content_type: "video/mp4",
        transport: "file",
      },
    ];
    const review = (id: string, offset: number) => ({
      id,
      camera: "front",
      classification: "alert",
      start_time: start + offset,
      end_time: start + offset + 3,
      labels: ["person"],
      sub_labels: [],
      zones: ["Porch"],
      related_event_ids: [`person-${id}`],
      thumbnail_url: "/history-thumbnail.svg",
      reviewed: false,
      revision: id,
      playback_sources: sources,
      preferred_transport: "file",
      media_start_time: start + offset,
      media_end_time: start + offset + 3,
      clip_url: null,
      snapshot_url: null,
      preview_url: null,
      analysis_description: null,
      analysis_concerns: [],
      analysis_score: null,
      analysis_title: null,
      score: 0.9,
    });
    card.style.cssText = `display:block;width:100%;--ha-font-family-body:Arial,sans-serif;--ha-card-background:${options.dark ? "rgb(25,28,31)" : "rgb(245,246,247)"};--primary-text-color:${options.dark ? "#eee" : "#222"};--secondary-text-color:${options.dark ? "#aaa" : "#555"};--primary-color:#008fb7;--text-primary-color:#fff;color-scheme:${options.dark ? "dark" : "light"}`;
    document.body.style.margin = "0";
    document.body.style.fontFamily = "Arial, sans-serif";
    card.setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: "auto",
      recorded_media_player_type: options.playerType ?? "draggable",
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
    card.hass = {
      config: { time_zone: "UTC" },
      locale: { language: "en", time_zone: "server", time_format: "24" },
      states: {
        "camera.back": {
          entity_id: "camera.back",
          state: "streaming",
          attributes: { friendly_name: "Back porch" },
        },
        "camera.front": {
          entity_id: "camera.front",
          state: "streaming",
          attributes: { friendly_name: "Front porch" },
        },
      },
      connection: { subscribeMessage: async () => () => undefined },
      hassUrl: (path: string) => path,
      callService: async () => undefined,
      callWS: async (message: Record<string, unknown>) => {
        if (message.type === "auth/sign_path") return { path: message.path };
        if (message.type === "camera_optics/live/camera/ready")
          return { ready: false };
        if (message.type === "camera_optics/reviews/dates")
          return { dates: ["2026-12-04", "2026-12-05"] };
        if (message.type === "camera_optics/reviews/list")
          return {
            items: Array.from(
              { length: options.reviewCount ?? 2 },
              (_, index) => ({
                ...review(`review-${index + 1}`, 1 + index * 4),
                ...(options.mixedReviews && index === 1
                  ? {
                      classification: "detection",
                      labels: ["car"],
                      sub_labels: ["DeliveryDriver"],
                      zones: ["Driveway"],
                      reviewed: true,
                    }
                  : {}),
              }),
            ),
          };
        if (message.type === "camera_optics/reviews/tracking_details")
          return {
            review_id: message.review_id,
            objects: [
              {
                id: "person-1",
                label: "person",
                sub_label: null,
                start_time: start + 1,
                end_time: start + 4,
                events: [
                  {
                    kind: "entered_zone",
                    timestamp: start + 2,
                    zones: ["Porch"],
                    score: 0.9,
                    area: 1,
                    area_percentage: 1,
                    ratio: 1,
                  },
                  {
                    kind: "left",
                    timestamp: start + 4,
                    zones: [],
                    score: null,
                    area: null,
                    area_percentage: null,
                    ratio: null,
                  },
                ],
              },
            ],
          };
        if (message.type === "camera_optics/recordings/list") {
          const date = String(message.selected_date ?? "2026-12-05");
          const hourStart = Date.parse(`${date}T15:00:00Z`) / 1000;
          return {
            days: ["2026-12-04", "2026-12-05"],
            hours: [
              {
                id: `hour:${date}`,
                camera: "front",
                start_time: hourStart,
                end_time: hourStart + 12,
                duration: 12,
                timeline_start_time: hourStart,
                timeline_end_time: hourStart + 3600,
                download_url: "/history-recording.mp4",
                playback_sources: sources,
                preferred_transport: "file",
                revision: date,
                spans: [
                  {
                    start_time: hourStart,
                    end_time: hourStart + 12,
                    media_offset: 0,
                  },
                ],
                selection_spans: [
                  { start_time: hourStart, end_time: hourStart + 12 },
                ],
                selection_start_time: hourStart,
                selection_end_time: hourStart + 12,
                markers: [
                  {
                    id: "review-1",
                    classification: "alert",
                    start_time: hourStart + 1,
                    end_time: hourStart + 4,
                    thumbnail_url: "/history-thumbnail.svg",
                  },
                ],
              },
            ],
          };
        }
        if (message.type === "camera_optics/recordings/timeline")
          return {
            motion_status: "ready",
            preview_status: "ready",
            motion: [{ start_time: start, end_time: start + 12, level: 80 }],
            previews: [
              {
                id: "preview",
                kind: "image",
                url: "/history-thumbnail.svg",
                content_type: "image/webp",
                start_time: start,
                end_time: start + 12,
              },
            ],
          };
        if (
          message.type === "camera_optics/events/list" ||
          message.type === "camera_optics/exports/list"
        )
          return { items: [] };
        return undefined;
      },
    };
  }, options);
  await page
    .getByRole("navigation", { name: "Activity modules", exact: true })
    .getByRole("button", { name: "Recordings", exact: true })
    .click();
  const recordings = page.locator("wzc-recordings");
  await expect(recordings.locator(".tile:not(.skeleton)")).toHaveCount(1);
  return recordings;
}

for (const width of [390, 1100]) {
  for (const dark of [false, true]) {
    test(`recording views stay inline and day browsing stays in one navigation at ${width}px ${dark ? "dark" : "light"}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 1000 });
      const recordings = await installRecordings(page, { dark });
      const nav = recordings.locator("wzc-recording-navigation");
      const original = (await nav.boundingBox())!;
      for (const view of ["Timeline", "Details", "Events", "Hourly"]) {
        await nav.getByRole("tab", { name: view, exact: true }).click();
        await expect(
          nav.getByRole("tab", { name: view, exact: true }),
        ).toHaveAttribute("aria-selected", "true");
        await expect(recordings.locator("dialog")).toHaveCount(0);
        await expect(page.locator("wzc-recorded-video-viewer")).toHaveCount(0);
        const current = (await nav.boundingBox())!;
        expect(Math.abs(current.x - original.x)).toBeLessThan(1);
        expect(Math.abs(current.width - original.width)).toBeLessThan(1);
        if (view === "Timeline") {
          const timeline = recordings.locator("wzc-timeline");
          await expect(timeline).toBeVisible();
          const timelineBox = (await timeline.boundingBox())!;
          expect(timelineBox.y).toBeGreaterThanOrEqual(
            current.y + current.height - 1,
          );
          await expect(timeline.locator(".time")).not.toHaveText("");
          const tools = recordings.locator(".timeline-tools");
          const surface = await page
            .locator("wzc-camera-navigation .bar")
            .evaluate((element) => {
              const style = getComputedStyle(element);
              return {
                background: style.backgroundColor,
                shadow: style.boxShadow,
                radius: style.borderRadius,
              };
            });
          await expect(tools).toHaveCSS("background-color", surface.background);
          await expect(tools).toHaveCSS("box-shadow", surface.shadow);
          await expect(tools).toHaveCSS("border-radius", surface.radius);
          const toolBox = (await tools.boundingBox())!;
          for (const button of await tools.getByRole("button").all()) {
            const box = (await button.boundingBox())!;
            expect(
              Math.abs(box.x + box.width / 2 - toolBox.x - toolBox.width / 2),
            ).toBeLessThan(0.6);
            const glyph = (await button.locator("svg").boundingBox())!;
            expect(
              Math.abs(glyph.x + glyph.width / 2 - box.x - box.width / 2),
            ).toBeLessThan(0.6);
            expect(
              Math.abs(glyph.y + glyph.height / 2 - box.y - box.height / 2),
            ).toBeLessThan(0.6);
          }
          const centerTicks = timeline.locator(".center-tick");
          expect(await centerTicks.count()).toBeGreaterThan(10);
          await expect(centerTicks.first()).toHaveCSS(
            "border-top-width",
            "1px",
          );
          await expect(centerTicks.first()).toHaveCSS("opacity", "0.45");
        }
      }
      await nav.getByRole("button", { name: /previous.*day/i }).click();
      await expect(nav.locator(".date")).toContainText("Fri, Dec 4");
      await nav.getByRole("tab", { name: "Timeline", exact: true }).click();
      await expect(nav.locator(".date")).toContainText("Fri, Dec 4");
      await expect(page.locator("wzc-recording-stage")).toBeVisible();
      await expect(
        page.locator("wzc-recording-stage wzc-recorded-video-transport"),
      ).toHaveCount(0);
      await expect(recordings.locator("wzc-recorded-video-player")).toHaveCount(
        0,
      );
      await nav.getByRole("button", { name: /next.*day/i }).click();
      await expect(nav.locator(".date")).toContainText("Sat, Dec 5");
      await page.screenshot({
        path: testInfo.outputPath("inline-recording-views.png"),
        fullPage: true,
      });
    });
  }
}

test("recording Details and Events share activity filters while Hourly and Timeline stay disabled", async ({
  page,
}) => {
  const recordings = await installRecordings(page, {
    dark: false,
    mixedReviews: true,
  });
  const nav = recordings.locator("wzc-recording-navigation");
  const filter = page.locator("wzc-activity-filter");
  const trigger = filter.getByRole("button", { name: "Open activity filters" });
  await expect(trigger).toBeDisabled();
  await nav.getByRole("tab", { name: "Details", exact: true }).click();
  const list = recordings.locator("wzc-recording-history-list");
  await expect(list.locator(".detail-heading")).toHaveCount(2);
  await expect(trigger).toBeEnabled();
  await trigger.click();
  await filter.getByText("Detections", { exact: true }).click();
  await expect(list.locator(".detail-heading")).toHaveCount(1);
  await filter.getByText("DeliveryDriver", { exact: true }).click();
  await filter.getByText("Driveway", { exact: true }).click();
  await filter.getByText("Reviewed", { exact: true }).click();
  await expect(list.locator(".detail-heading")).toHaveCount(1);
  await trigger.click();
  await nav.getByRole("tab", { name: "Events", exact: true }).click();
  await expect(list.locator(".event-tile")).toHaveCount(1);
  await trigger.click();
  await filter.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(list.locator(".event-tile")).toHaveCount(2);
  await trigger.click();
  await nav.getByRole("tab", { name: "Timeline", exact: true }).click();
  await expect(trigger).toBeDisabled();
  await nav.getByRole("tab", { name: "Details", exact: true }).click();
  await expect(trigger).toBeEnabled();
  await trigger.click();
  await filter.getByText("person", { exact: true }).click();
  await expect(list.locator(".detail-heading")).toHaveCount(1);
  await trigger.click();
  await page
    .locator("wzc-camera-navigation")
    .getByRole("tab", { name: "Back porch", exact: true })
    .click();
  await expect(list.locator(".detail-heading")).toHaveCount(2);
  await trigger.click();
  await expect(filter.locator('input[value="all"]').first()).toBeChecked();
  await trigger.click();
  await nav.getByRole("tab", { name: "Hourly", exact: true }).click();
  await expect(trigger).toBeDisabled();
  const modules = page.getByRole("navigation", {
    name: "Activity modules",
    exact: true,
  });
  await modules.getByRole("button", { name: "Reviews", exact: true }).click();
  await expect(trigger).toBeEnabled();
  await modules
    .getByRole("button", { name: "Recordings", exact: true })
    .click();
  await expect(trigger).toBeDisabled();
});

for (const options of [
  {
    name: "desktop draggable",
    width: 1100,
    phone: false,
    playerType: "draggable" as const,
    modal: "wzc-recording-media-dialog",
  },
  {
    name: "desktop drawer",
    width: 1100,
    phone: false,
    playerType: "bottom_drawer" as const,
    modal: "wzc-recorded-media-bottom-drawer",
  },
  {
    name: "phone override",
    width: 390,
    phone: true,
    playerType: "draggable" as const,
    modal: "wzc-recorded-media-bottom-drawer",
  },
]) {
  test(`event and detail tiles use the configured viewer and retain the day list below video: ${options.name}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: options.width, height: 1000 });
    const recordings = await installRecordings(page, {
      ...options,
      dark: false,
    });
    const nav = recordings.locator("wzc-recording-navigation");
    for (const view of ["Events", "Details"]) {
      await nav.getByRole("tab", { name: view, exact: true }).click();
      const list = recordings.locator("wzc-recording-history-list");
      await expect(list.locator(".event-tile, .detail-heading")).toHaveCount(2);
      await expect(page.locator(options.modal)).toHaveCount(0);
      await list.locator(".event-tile, .detail-heading").first().click();
      const modal = page.locator(options.modal);
      await expect(modal.locator("dialog")).toBeVisible();
      await expect
        .poll(() =>
          modal.locator("dialog").evaluate((element) => {
            const transform = getComputedStyle(element).transform;
            return transform === "none"
              ? 0
              : new DOMMatrixReadOnly(transform).m42;
          }),
        )
        .toBe(0);
      const player = modal.locator("wzc-recorded-video-player");
      await expect(player.locator("video")).toBeVisible();
      await expect
        .poll(() =>
          player
            .locator("video")
            .evaluate((video) => (video as HTMLVideoElement).readyState),
        )
        .toBeGreaterThanOrEqual(2);
      const modalList = modal.locator("wzc-recording-history-list");
      await expect(modalList).toBeVisible();
      await expect(
        modalList.locator(".event-tile, .detail-heading"),
      ).toHaveCount(2);
      // Measure both flow siblings in one frame while the drawer animates.
      const layout = await modal.evaluate((element) => {
        const root = element.shadowRoot!;
        const media = root
          .querySelector("wzc-recorded-video-player")!
          .getBoundingClientRect();
        const list = root
          .querySelector("wzc-recording-history-list")!
          .getBoundingClientRect();
        return { mediaBottom: media.bottom, listTop: list.top };
      });
      expect(layout.listTop).toBeGreaterThanOrEqual(layout.mediaBottom - 1);
      if (view === "Details") {
        await expect(modalList.locator(".tracking")).toBeVisible();
        await expect(player.locator(".loading-presentation")).toHaveCount(0);
        await player.evaluate((element) => {
          const player = element as unknown as {
            pause(): void;
            seekToTimestamp(timestamp: number): void;
          };
          player.pause();
          player.seekToTimestamp(Date.UTC(2026, 11, 5, 15, 0, 2) / 1000 + 0.2);
        });
        await expect(
          modalList.locator('.tracking-event[aria-current="time"]'),
        ).toContainText("entered Porch");
        await player
          .locator("video")
          .evaluate((video: HTMLVideoElement) => video.play());
        await expect(
          modalList.locator('.tracking-event[aria-current="time"]'),
        ).toContainText("person left");
        await player.locator("video").evaluate((video: HTMLVideoElement) => {
          video.pause();
          video.currentTime = 2.2;
        });
        await expect(
          modalList.locator('.tracking-event[aria-current="time"]'),
        ).toContainText("entered Porch");
      }
      const originalDialog = await modal.locator("dialog").elementHandle();
      const originalVideo = await player.locator("video").elementHandle();
      await player.locator("video").evaluate((video) => {
        video.dataset.sourceReloads = "0";
        video.addEventListener("loadstart", () => {
          video.dataset.sourceReloads = String(
            Number(video.dataset.sourceReloads) + 1,
          );
        });
      });
      await modalList.locator(".event-tile, .detail-heading").nth(1).click();
      await expect(
        modalList.locator(".event-tile, .detail-heading").nth(1),
      ).toHaveAttribute("aria-current", "true");
      expect(
        await modal
          .locator("dialog")
          .evaluate(
            (element, original) => element === original,
            originalDialog,
          ),
      ).toBe(true);
      expect(
        await player
          .locator("video")
          .evaluate((element, original) => element === original, originalVideo),
      ).toBe(true);
      await expect
        .poll(() =>
          player.evaluate((element) => {
            const request = (
              element as HTMLElement & {
                request: {
                  initialTimestamp: number;
                  timeline: { spans: { startTime: number }[] };
                };
              }
            ).request;
            const target =
              request.initialTimestamp - request.timeline.spans[0]!.startTime;
            return Math.abs(
              element.shadowRoot!.querySelector("video")!.currentTime - target,
            );
          }),
        )
        .toBeLessThan(0.75);
      await expect(player.locator("video")).toHaveAttribute(
        "data-source-reloads",
        "0",
      );
      if (view === "Details")
        await expect(modalList.locator(".tracking")).toHaveCount(1);
      await page.screenshot({
        path: testInfo.outputPath(
          `${view.toLowerCase()}-${options.name.replaceAll(" ", "-")}.png`,
        ),
        fullPage: true,
      });
      await modal
        .getByRole("button", { name: "Close video player", exact: true })
        .click();
      await expect(modal).toHaveCount(0);
      await expect(
        nav.getByRole("tab", { name: view, exact: true }),
      ).toHaveAttribute("aria-selected", "true");
    }
  });
}

test("Live locks upward scrolling, camera changes return Live, and zoom limits look disabled", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 1000 });
  const recordings = await installRecordings(page, { dark: false });
  const nav = recordings.locator("wzc-recording-navigation");
  await nav.getByRole("tab", { name: "Timeline", exact: true }).click();
  const history = recordings.locator("wzc-recording-history");
  const slider = history.getByRole("slider", { name: "Timeline", exact: true });
  await expect(slider).toHaveAttribute("aria-valuetext", "Live");
  for (let index = 0; index < 3; index++) {
    await history.locator("wzc-timeline").evaluate((element) => {
      (element as HTMLElement & { endTime: number }).endTime += 0.01;
    });
    await slider.hover();
    await page.mouse.wheel(0, -300);
    await expect(slider).toHaveAttribute("aria-valuetext", "Live");
  }
  await expect(page.locator("wzc-recording-stage")).toHaveCount(0);
  const layout = await history.locator(".timeline-layout").boundingBox();
  const container = await history.boundingBox();
  expect(layout!.width).toBeLessThanOrEqual(576);
  expect(
    Math.abs(
      layout!.x + layout!.width / 2 - container!.x - container!.width / 2,
    ),
  ).toBeLessThan(1);
  const band = history.locator(".live-boundary");
  await expect(band).toBeVisible();
  expect((await band.boundingBox())!.height).toBeGreaterThanOrEqual(50);
  await nav.getByRole("button", { name: /previous.*day/i }).click();
  await expect(page.locator("wzc-recording-stage")).toBeVisible();
  await page
    .locator("wzc-camera-navigation")
    .getByRole("tab", { name: "Back porch", exact: true })
    .click();
  await expect(slider).toHaveAttribute("aria-valuetext", "Live");
  await expect(page.locator("wzc-recording-stage")).toHaveCount(0);
  await expect(nav.locator(".date")).toContainText("Sat, Dec 5");
  const zoomIn = history.getByRole("button", { name: "Zoom in", exact: true });
  const zoomOut = history.getByRole("button", {
    name: "Zoom out",
    exact: true,
  });
  await expect(zoomIn).toBeDisabled();
  await expect(zoomIn).toHaveCSS("opacity", "0.55");
  const ticks = await history.locator(".tick").allTextContents();
  expect(ticks.some((text) => text.includes(":55:"))).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("timeline-live-five-minute.png"),
    fullPage: true,
  });
  for (let index = 0; index < 23; index++) await zoomOut.click();
  await expect(zoomOut).toBeDisabled();
  await expect(zoomOut).toHaveCSS("opacity", "0.55");
  await expect(zoomIn).toBeEnabled();
  await expect(zoomIn).toHaveCSS("opacity", "1");
  await page.screenshot({
    path: testInfo.outputPath("compact-navigation-live-state.png"),
    fullPage: true,
  });
});

for (const width of [390, 1100]) {
  test(`compact history rows scroll independently at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const recordings = await installRecordings(page, {
      dark: width === 390,
      reviewCount: 20,
    });
    const nav = recordings.locator("wzc-recording-navigation");
    for (const view of ["Details", "Events"]) {
      await nav.getByRole("tab", { name: view, exact: true }).click();
      const list = recordings.locator("wzc-recording-history-list");
      const row = list
        .locator(view === "Details" ? ".detail-heading" : ".event-tile")
        .first();
      await expect(row).toBeVisible();
      expect((await row.boundingBox())!.height).toBe(
        view === "Details" ? 68 : 88,
      );
      if (view === "Events") {
        const thumb = list.locator(".thumbnail").first();
        expect((await thumb.boundingBox())!.width).toBe(128);
        expect((await thumb.boundingBox())!.height).toBe(72);
      }
      const icon = row.locator(".object-icon");
      expect((await icon.boundingBox())!.width).toBe(20);
      expect((await icon.boundingBox())!.height).toBe(20);
      const content = row.locator(
        view === "Details" ? ":scope > span:nth-child(2)" : ".event-info",
      );
      await expect(content).toHaveCSS(
        "row-gap",
        view === "Details" ? "8px" : "4px",
      );
      const tile = list
        .locator(view === "Details" ? ".detail-tile" : ".event-tile")
        .first();
      await page.mouse.move(0, 0);
      const normalBackground = await tile.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      await tile.hover();
      const hoveredBackground = await tile.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      expect(hoveredBackground).not.toBe(normalBackground);
      const expectedHover = await tile.evaluate((element) => {
        const probe = document.createElement("span");
        probe.style.backgroundColor =
          "var(--wzc-recording-tile-hover-background)";
        element.append(probe);
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
      });
      expect(hoveredBackground).toBe(expectedHover);
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`${view.toLowerCase()}-spacing.png`),
        fullPage: true,
      });
      const scroller = list.locator(".review-list");
      expect(
        await scroller.evaluate(
          (element) => element.scrollHeight > element.clientHeight,
        ),
      ).toBe(true);
      await scroller.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      expect(
        await scroller.evaluate((element) => element.scrollTop),
      ).toBeGreaterThan(0);
      await page.screenshot({
        path: testInfo.outputPath(`${view.toLowerCase()}-compact-scroll.png`),
        fullPage: true,
      });
    }
  });
}

test("first scrub loads its first source and camera changes through Details return Timeline to Live", async ({
  page,
}) => {
  const recordings = await installRecordings(page, { dark: false });
  const nav = recordings.locator("wzc-recording-navigation");
  await nav.getByRole("tab", { name: "Timeline", exact: true }).click();
  const rail = recordings.locator("wzc-timeline");
  await rail.evaluate((element) =>
    element.dispatchEvent(
      new CustomEvent("wzc-timeline-change", {
        bubbles: true,
        composed: true,
        detail: {
          phase: "change",
          timestamp: Date.UTC(2026, 11, 5, 15, 0, 3) / 1000,
          live: false,
        },
      }),
    ),
  );
  await expect(page.locator("wzc-recording-stage")).toBeVisible();
  await expect(page.locator("wzc-recording-stage canvas")).toBeVisible();
  await rail.evaluate((element) =>
    element.dispatchEvent(
      new CustomEvent("wzc-timeline-change", {
        bubbles: true,
        composed: true,
        detail: {
          phase: "commit",
          timestamp: Date.UTC(2026, 11, 5, 15, 0, 3) / 1000,
          live: false,
        },
      }),
    ),
  );
  const video = page.locator("wzc-recording-stage video");
  await expect
    .poll(() =>
      video.evaluate(
        (element: HTMLVideoElement) =>
          element.readyState >= 2 && !element.paused,
      ),
    )
    .toBe(true);
  await expect(
    page.locator("wzc-recording-stage .loading-presentation"),
  ).toHaveCount(0);
  await nav.getByRole("tab", { name: "Details", exact: true }).click();
  await page.getByRole("tab", { name: "Back porch", exact: true }).click();
  await nav.getByRole("tab", { name: "Timeline", exact: true }).click();
  await expect(recordings.locator("wzc-timeline .time")).toHaveText("Live");
  await expect(page.locator("wzc-recording-stage")).toHaveCount(0);
});

test("preview video seeks reuse one completed download without native network ranges", async ({
  page,
}) => {
  const ranges: (string | undefined)[] = [];
  await page.route("**/local-preview.mp4", (route) => {
    ranges.push(route.request().headers()["range"]);
    return route.fulfill({ body: recording, contentType: "video/mp4" });
  });
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const path = "/src/features/media-viewer/recording-stage/preview.ts";
    const { RecordingPreviewDecoder } = await import(path);
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    const frames: number[] = [];
    const decoder = new RecordingPreviewDecoder(
      () => ({
        callWS: async () => ({ path: "/local-preview.mp4" }),
        resolveUrl: (path: string) => path,
      }),
      () => canvas,
      (state: { timestamp?: number }) => {
        if (state.timestamp !== undefined) frames.push(state.timestamp);
      },
    );
    const preview = {
      id: "hour",
      kind: "video",
      url: "/local-preview.mp4",
      content_type: "video/mp4",
      start_time: 100,
      end_time: 3700,
    };
    for (const timestamp of [1000, 1900, 2800, 1000])
      await decoder.show(preview, timestamp);
    decoder.disconnect();
    return { frames, width: canvas.width, height: canvas.height };
  });
  expect(result.frames).toEqual([1000, 1900, 2800, 1000]);
  expect(result.width).toBeGreaterThan(0);
  expect(result.height).toBeGreaterThan(0);
  expect(ranges).toEqual([undefined]);
});

test("draggable history lists show at most three collapsed rows and scroll beneath stable video", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 1100 });
  const recordings = await installRecordings(page, {
    dark: false,
    reviewCount: 12,
    playerType: "draggable",
  });
  const nav = recordings.locator("wzc-recording-navigation");
  for (const view of ["Events", "Details"]) {
    await nav.getByRole("tab", { name: view, exact: true }).click();
    const inline = recordings.locator("wzc-recording-history-list");
    await inline
      .locator(view === "Details" ? ".detail-heading" : ".event-tile")
      .last()
      .click();
    const modal = page.locator("wzc-recording-media-dialog");
    await expect(modal.locator("dialog")).toBeVisible();
    const list = modal.locator("wzc-recording-history-list");
    const scroller = list.locator(".review-list");
    const expectedHeight = 3 * (view === "Events" ? 88 : 68) + 2 * 8 + 12;
    await expect(scroller).toHaveCSS("max-block-size", `${expectedHeight}px`);
    if (view === "Details")
      await list.locator('.detail-heading[aria-expanded="true"]').click();
    await expect
      .poll(async () => (await scroller.boundingBox())!.height)
      .toBeLessThanOrEqual(expectedHeight);
    const bounds = await scroller.boundingBox();
    const rows = await list
      .locator(view === "Details" ? ".detail-heading" : ".event-tile")
      .all();
    let fullyVisible = 0;
    for (const row of rows) {
      const box = (await row.boundingBox())!;
      if (
        box.y >= bounds!.y &&
        box.y + box.height <= bounds!.y + bounds!.height
      )
        fullyVisible++;
    }
    expect(fullyVisible).toBe(3);
    const video = modal.locator("wzc-recorded-video-player");
    const before = (await video.boundingBox())!;
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(
      await scroller.evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);
    const after = (await video.boundingBox())!;
    expect(after.y).toBeCloseTo(before.y, 1);
    expect(after.height).toBeCloseTo(before.height, 1);
    await page.screenshot({
      path: testInfo.outputPath(`${view.toLowerCase()}-three-row-modal.png`),
      fullPage: true,
    });
    await modal
      .getByRole("button", { name: "Close video player", exact: true })
      .click();
    await expect(modal).toHaveCount(0);
  }
});
