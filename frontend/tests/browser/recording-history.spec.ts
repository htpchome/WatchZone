import { expect, test } from "@playwright/test";
import { installRecordings, recording } from "./recording-history-fixture";

for (const width of [390, 1100]) {
  for (const dark of [false, true]) {
    test(`recording views stay inline and day browsing stays in one navigation at ${width}px ${dark ? "dark" : "light"}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 1000 });
      const recordings = await installRecordings(page, { dark });
      const nav = recordings;
      const strip = nav.getByRole("tablist", {
        name: "Recordings",
        exact: true,
      });
      const original = (await strip.boundingBox())!;
      for (const view of ["Timeline", "Details", "Events", "Hourly"]) {
        await nav.getByRole("tab", { name: view, exact: true }).click();
        await expect(
          nav.getByRole("tab", { name: view, exact: true }),
        ).toHaveAttribute("aria-selected", "true");
        await expect(recordings.locator("dialog")).toHaveCount(0);
        await expect(page.locator("wzc-recorded-video-viewer")).toHaveCount(0);
        const current = (await strip.boundingBox())!;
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
  const nav = recordings;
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
    const nav = recordings;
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
      if (view === "Details") {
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
                element.shadowRoot!.querySelector("video")!.currentTime -
                  target,
              );
            }),
          )
          .toBeLessThan(0.75);
        await expect(player.locator("video")).toHaveAttribute(
          "data-source-reloads",
          "0",
        );
      } else {
        const eventId = await modalList
          .locator(".event-tile")
          .nth(1)
          .getAttribute("data-event-id");
        await expect
          .poll(() =>
            player.evaluate((element) => {
              const request = (
                element as HTMLElement & {
                  request: { id: string; history: { selectedItemId: string } };
                }
              ).request;
              return {
                id: request.id,
                selected: request.history.selectedItemId,
              };
            }),
          )
          .toEqual({ id: eventId, selected: eventId });
        await expect
          .poll(() =>
            player
              .locator("video")
              .evaluate((video: HTMLVideoElement) => video.readyState),
          )
          .toBeGreaterThanOrEqual(2);
      }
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

test("Timeline restores finite playback until Live is selected", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 1000 });
  const recordings = await installRecordings(page, { dark: false });
  const timelineTab = recordings.getByRole("tab", {
    name: "Timeline",
    exact: true,
  });
  const hourlyTab = recordings.getByRole("tab", {
    name: "Hourly",
    exact: true,
  });
  const history = recordings.locator("wzc-recording-history");
  const slider = history.getByRole("slider", { name: "Timeline", exact: true });
  const player = page.locator("wzc-recording-stage wzc-recorded-video-player");

  await timelineTab.click();
  await expect(slider).toHaveAttribute("aria-valuetext", "Live");
  await slider.press("PageDown");
  await slider.press("PageDown");
  await expect(player.locator("video")).toHaveJSProperty("paused", false);
  await expect(slider).not.toHaveAttribute("aria-valuetext", "Live");
  await hourlyTab.click();
  await expect(history).toHaveCount(0);
  await timelineTab.click();
  await expect(slider).not.toHaveAttribute("aria-valuetext", "Live");
  await expect(player).toBeVisible();

  await history
    .getByRole("button", { name: "Live camera", exact: true })
    .click();
  await expect(slider).toHaveAttribute("aria-valuetext", "Live");
  await hourlyTab.click();
  await expect(history).toHaveCount(0);
  await timelineTab.click();
  await expect(slider).toHaveAttribute("aria-valuetext", "Live");
  await expect(player).toHaveCount(0);
  const activity = page.getByRole("navigation", {
    name: "Activity modules",
    exact: true,
  });
  await activity.getByRole("button", { name: "Reviews", exact: true }).click();
  await expect(history).toHaveCount(0);
  await activity
    .getByRole("button", { name: "Recordings", exact: true })
    .click();
  await expect(slider).toHaveAttribute("aria-valuetext", "Live");
  await expect(player).toHaveCount(0);
});

test("Live locks upward scrolling, camera changes return Live, and zoom limits look disabled", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 1000 });
  const recordings = await installRecordings(page, { dark: false });
  const nav = recordings;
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
    const nav = recordings;
    for (const view of ["Details", "Events"]) {
      await nav.getByRole("tab", { name: view, exact: true }).click();
      const list = recordings.locator("wzc-recording-history-list");
      const row = list
        .locator(view === "Details" ? ".detail-heading" : ".event-tile")
        .first();
      await expect(row).toBeVisible();
      expect((await row.boundingBox())!.height).toBeCloseTo(
        view === "Details" ? 68 : 88,
        3,
      );
      if (view === "Events") {
        const thumb = list.locator(".thumbnail").first();
        expect((await thumb.boundingBox())!.width).toBeCloseTo(128, 3);
        expect((await thumb.boundingBox())!.height).toBeCloseTo(72, 3);
      }
      const icon = row.locator(".object-icon");
      expect((await icon.boundingBox())!.width).toBeCloseTo(20, 3);
      expect((await icon.boundingBox())!.height).toBeCloseTo(20, 3);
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
  const nav = recordings;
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
  await expect(
    page.locator("wzc-recording-stage .media-host > canvas"),
  ).toBeVisible();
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
  const nav = recordings;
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
