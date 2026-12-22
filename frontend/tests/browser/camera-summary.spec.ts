import { expect, test, type Locator, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { installPreview } from "./preview-fixture";

async function offsetFromPlotCenter(marker: Locator): Promise<number> {
  return marker.evaluate((element) => {
    const plot = element.parentElement!.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    const x =
      bounds.left +
      (element.classList.contains("playhead-label") ? bounds.width / 2 : 0);
    return Math.abs(x - plot.left - plot.width / 2);
  });
}

async function touchDrag(
  page: Page,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let step = 1; step <= 6; step++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          {
            x: Math.round(x + (dx * step) / 6),
            y: Math.round(y + (dy * step) / 6),
          },
        ],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await cdp.detach();
  }
}

for (const width of [390, 1000]) {
  test(`Summary groups one review per bubble and row at ${width}px`, async ({
    page,
    browserName,
  }) => {
    await page.route("**/summary-review.mp4", (route) =>
      route.fulfill({
        path: fileURLToPath(
          new URL("./fixtures/recording.mp4", import.meta.url),
        ),
        contentType: "video/mp4",
      }),
    );
    await page.clock.setFixedTime(new Date("2026-12-20T01:25:00Z"));
    await installPreview(page, width, width === 390, 900, {
      timezone: "America/Chicago",
      groups: [
        {
          id: "custom:outside",
          name: "Outside",
          source: "custom",
          entity_ids: ["camera.preview_1", "camera.preview_3"],
          unmapped_count: 0,
          can_edit: true,
        },
      ],
    });
    const preview = page.locator("wzc-camera-preview");
    await preview
      .getByRole("button", { name: "All cameras", exact: true })
      .click();
    await preview.getByRole("button", { name: "Outside", exact: true }).click();
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(2);
    await expect(page.locator("wzc-camera-navigation")).toHaveCount(0);
    const leading = preview.locator(".toolbar-leading");
    await expect(
      leading.locator('ha-button[size="s"][appearance="accent"]'),
    ).toHaveCount(2);

    await page.evaluate(() => {
      const fixture = (
        window as unknown as {
          previewFixture: {
            hass: {
              locale: { language: string; time_zone?: string };
              callWS(message: Record<string, unknown>): Promise<unknown>;
            };
            summaryCalls: Record<string, unknown>[];
          };
        }
      ).previewFixture;
      const original = fixture.hass.callWS;
      fixture.summaryCalls = [];
      fixture.hass.callWS = async (message) => {
        if (message.type === "camera_optics/reviews/get") {
          const start = Date.parse("2026-12-20T01:20:00Z") / 1000;
          return {
            item: {
              id: message.review_id,
              camera: message.entity_id,
              classification: "alert",
              start_time: start,
              end_time: start + 45,
              media_start_time: start - 5,
              media_end_time: start + 50,
              labels: ["person"],
              sub_labels: [],
              zones: [],
              score: null,
              preferred_transport: "file",
              playback_sources: [
                {
                  url: "/summary-review.mp4",
                  content_type: "video/mp4",
                  transport: "file",
                },
              ],
            },
          };
        }
        if (
          message.type !== "camera_optics/reviews/list" ||
          message.summary_only !== true ||
          !message.selected_date
        )
          return original(message);
        fixture.summaryCalls.push(message);
        if (message.selected_date === "2026-12-17") {
          const start = Date.parse("2026-12-18T01:05:00Z") / 1000;
          return {
            items: Array.from({ length: 61 }, (_, index) => ({
              id: `dense-${index}`,
              start_time: start + index * 6,
              end_time: start + index * 6 + 4,
              classification: index === 60 ? "alert" : "detection",
              labels: index === 58 ? ["person-verified"] : ["car"],
              sub_labels:
                index === 59 ? ["resident"] : index === 4 ? ["delivery"] : [],
              reviewed: false,
              zones: [],
            })),
          };
        }
        if (message.selected_date !== "2026-12-19") return { items: [] };
        const front = message.entity_id === "camera.preview_1";
        const start =
          Date.parse(front ? "2026-12-20T01:20:00Z" : "2026-12-20T01:05:00Z") /
          1000;
        return {
          items: [
            {
              id: front ? "front-review" : "other-review",
              start_time: start,
              end_time: start + (front ? 45 : 127),
              classification: front ? "alert" : "detection",
              labels: front ? ["person", "car"] : ["animal"],
              sub_labels: [],
              related_event_ids: ["event-1", "event-2"],
              reviewed: front,
              zones: front ? ["Porch"] : ["Yard"],
            },
          ],
        };
      };
    });

    await expect(page.locator("wzc-camera-summary")).toHaveCount(0);
    await preview
      .getByRole("button", { name: "Summary Page", exact: true })
      .click();
    const summary = page.getByRole("region", { name: "Summary Page" });
    const timeline = summary.getByRole("region", { name: "Timeline" });
    const rows = summary.getByRole("listitem");
    await expect(
      summary.locator('h2 ha-icon[icon="mdi:timeline-clock-outline"]'),
    ).toHaveCount(1);
    await expect(
      summary.locator(
        'ha-button[slot="header-action"][size="s"][appearance="accent"]',
      ),
    ).toHaveText("Camera Preview");
    const dayBar = summary.getByRole("group", { name: "Activity calendar" });
    const dayControls = summary.locator(".day-controls");
    const title = summary.getByRole("heading", { name: "Summary Page" });
    const back = summary.getByRole("button", { name: "Camera Preview" });
    const titleBox = (await title.boundingBox())!;
    const backBox = (await back.boundingBox())!;
    const filterTrigger = dayBar.getByRole("button", { name: /filter/i });
    const barBox = (await dayBar.boundingBox())!;
    const dayBox = (await dayControls.boundingBox())!;
    if (width === 390) {
      const headerBox = (await dayBar.boundingBox())!;
      expect(titleBox.x + titleBox.width).toBeCloseTo(
        headerBox.x + headerBox.width,
        0,
      );
      expect(titleBox.y + titleBox.height / 2).toBeCloseTo(
        backBox.y + backBox.height / 2,
        0,
      );
      expect(titleBox.y + titleBox.height).toBeLessThan(dayBox.y);
    } else {
      expect(titleBox.y).toBeGreaterThan(backBox.y + backBox.height);
      expect(titleBox.x).toBeCloseTo(backBox.x, 0);
      expect(titleBox.y + titleBox.height / 2).toBeCloseTo(
        dayBox.y + dayBox.height / 2,
        0,
      );
    }
    const filterBox = (await filterTrigger.boundingBox())!;
    const gap = filterBox.x - dayBox.x - dayBox.width;
    const shiftToFit = Math.max(
      0,
      (dayBox.width + 2 * (gap + filterBox.width) - barBox.width) / 2,
    );
    expect(dayBox.x + dayBox.width / 2 + shiftToFit).toBeCloseTo(
      barBox.x + barBox.width / 2,
      0,
    );
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(10);
    await expect(rows).toHaveCount(2);
    await expect(timeline.locator(".bubble")).toHaveCount(2);
    await expect(
      timeline.locator(".plot").getByRole("button", { name: /Camera 1/ }),
    ).toBeInViewport();
    await expect(
      rows.first().locator("wzc-badge", { hasText: "Person" }),
    ).toBeVisible();
    await expect(
      rows.first().locator("wzc-badge", { hasText: "Car" }),
    ).toBeVisible();
    await expect(rows.first().locator('wzc-badge[variant="alert"]')).toHaveText(
      "Alert",
    );
    await expect(timeline.locator(".tick").first()).toBeInViewport();
    const range = timeline.locator(".timeline-header .time");
    const initialRange = await range.textContent();
    const nowLine = timeline.locator(".now-line");
    await expect(nowLine).toHaveText("Now");
    const cursor = timeline.locator(".playhead-label");
    const cursorLine = timeline.locator(".playhead");
    const liveTime = /Today · 7:25:00/;
    await expect(cursor).toHaveText(liveTime);
    expect(await offsetFromPlotCenter(cursor)).toBeLessThan(1);
    expect(await offsetFromPlotCenter(nowLine)).toBeLessThan(1);
    await expect(cursorLine).toHaveCount(0);
    await expect(
      timeline.getByRole("button", { name: "Next", exact: true }),
    ).toBeDisabled();
    await timeline.getByRole("button", { name: "Zoom in" }).click();
    await expect(range).not.toHaveText(initialRange!);
    await expect(
      timeline.locator(".plot").getByRole("button", { name: /Camera 1/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await timeline.getByRole("button", { name: "Zoom out" }).click();
    await expect(rows.first()).toContainText("7:20");
    await expect(summary.locator("img, video")).toHaveCount(0);
    await timeline
      .locator(".plot")
      .getByRole("button", { name: /Camera 1/ })
      .click();
    await expect(rows.first().locator(".event-select")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const rowPlay = rows.getByRole("button", { name: "Play recorded video" });
    const detailPlay = timeline
      .locator(".selected-detail")
      .getByRole("button", { name: "Play recorded video" });
    const firstPlay = (await rowPlay.first().boundingBox())!;
    const secondPlay = (await rowPlay.last().boundingBox())!;
    const selectedPlay = (await detailPlay.boundingBox())!;
    expect(secondPlay.x).toBeCloseTo(firstPlay.x, 0);
    expect(selectedPlay.x).toBeCloseTo(firstPlay.x, 0);
    await rows
      .first()
      .getByRole("button", { name: "Play recorded video" })
      .click();
    const drawer = page.locator("wzc-recorded-media-bottom-drawer dialog");
    await expect(drawer).toBeVisible();
    const viewer = page.locator("wzc-recorded-video-viewer");
    expect(
      await viewer.evaluate(
        (element) =>
          (
            element as HTMLElement & {
              request: {
                metadata: { duration: number };
                sources: { url: string }[];
              };
            }
          ).request,
      ),
    ).toMatchObject({
      metadata: { duration: 55 },
      sources: [{ url: "/summary-review.mp4" }],
    });
    await page.locator("wzc-recorded-media-bottom-drawer .close").click();
    await expect(drawer).toHaveCount(0);
    await timeline
      .locator(".selected-detail")
      .getByRole("button", { name: "Play recorded video" })
      .click();
    await expect(drawer).toBeVisible();
    await page.locator("wzc-recorded-media-bottom-drawer .close").click();
    await expect(drawer).toHaveCount(0);
    await rows.last().locator(".event-select").click();
    await expect(cursor).toHaveText(liveTime);
    expect(await offsetFromPlotCenter(cursor)).toBeLessThan(1);
    await expect(
      timeline.locator(".plot").getByRole("button", { name: /Camera 3/ }),
    ).toHaveAttribute("aria-pressed", "true");
    const cameraButtons = timeline.getByRole("group", { name: "Cameras" });
    const cameraOne = cameraButtons.getByRole("button", {
      name: "Camera 1",
      exact: true,
    });
    await expect(
      timeline.locator('.bubble[data-classification="alert"] .camera-dot'),
    ).toHaveCSS(
      "background-color",
      await cameraOne
        .locator(".camera-dot")
        .evaluate((dot) => getComputedStyle(dot).backgroundColor),
    );

    await cameraOne.click();
    await expect(rows).toHaveCount(1);
    await expect(cameraOne).toHaveAttribute("aria-pressed", "false");
    await summary
      .getByRole("button", { name: "Open activity filters" })
      .click();
    const filter = page.getByRole("dialog", { name: "Activity filters" });
    const cameraOption = filter.getByRole("checkbox", {
      name: "Camera 1",
      exact: true,
    });
    await expect(cameraOption).not.toBeChecked();
    await filter.getByText("Camera 1", { exact: true }).click();
    await expect(cameraOne).toHaveAttribute("aria-pressed", "true");
    await filter.getByText("Alerts", { exact: true }).click();
    await filter.getByText("Porch", { exact: true }).click();
    await filter.getByText("person", { exact: true }).click();
    await filter.getByText("Reviewed", { exact: true }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Camera 1");
    await filter.getByRole("button", { name: "Reset", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(filter).not.toBeVisible();
    await expect(rows).toHaveCount(2);

    const plot = timeline.locator(".plot");
    const plotBox = (await plot.boundingBox())!;
    const beforeDrag = await range.textContent();
    const start = {
      x: Math.round(plotBox.x + plotBox.width * 0.4),
      y: Math.round(plotBox.y + 95),
    };
    const distance = Math.round(plotBox.width * 0.35);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + distance, start.y, { steps: 6 });
    await expect(cursor).not.toHaveText(liveTime);
    expect(await offsetFromPlotCenter(cursor)).toBeLessThan(1);
    expect(await offsetFromPlotCenter(cursorLine)).toBeLessThan(1);
    await expect(rows.last().locator(".event-select")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.mouse.up();
    await expect(range).not.toHaveText(beforeDrag!);
    await expect(
      timeline.getByRole("button", { name: "Next", exact: true }),
    ).toBeEnabled();
    if (browserName === "chromium" && width === 390) {
      const afterMouse = await range.textContent();
      await touchDrag(page, start.x + distance, start.y, -distance - 20, 0);
      await expect(range).not.toHaveText(afterMouse!);
    }

    if (
      !(await timeline
        .getByRole("button", { name: "Next", exact: true })
        .isDisabled())
    )
      await summary.getByRole("button", { name: "Today", exact: true }).click();
    await expect(cursor).toHaveText(liveTime);
    expect(await offsetFromPlotCenter(cursor)).toBeLessThan(1);
    expect(await offsetFromPlotCenter(nowLine)).toBeLessThan(1);
    await expect(cursorLine).toHaveCount(0);
    await expect(
      timeline.getByRole("button", { name: "Next", exact: true }),
    ).toBeDisabled();
    const calendar = summary.getByRole("group", { name: "Activity calendar" });
    await expect(calendar.getByRole("button", { name: "Next" })).toBeDisabled();
    await expect(calendar.locator("option")).toHaveCount(7);
    await calendar.getByRole("button", { name: "Prev", exact: true }).click();
    await expect(summary.getByText("No activity for this day.")).toBeVisible();
    await expect(nowLine).toHaveCount(0);
    await calendar.getByRole("combobox").selectOption("2026-12-17");
    await expect(
      summary.getByRole("heading", { name: "Events (122)" }),
    ).toBeVisible();
    await expect(timeline.locator(".tick").first()).toBeInViewport();
    await expect(
      timeline.locator('.bubble[data-classification="alert"][aria-pressed]'),
    ).toHaveCount(2);
    await expect(
      timeline.locator('.bubble[data-classification="alert"][aria-expanded]'),
    ).toHaveCount(0);
    await expect(
      plot.getByRole("button", { name: /Person-verified/ }),
    ).toHaveCount(2);
    await expect(plot.getByRole("button", { name: /Resident/ })).toHaveCount(2);
    await expect(
      timeline
        .locator('.bubble[aria-expanded][data-classification="detection"]')
        .first(),
    ).toBeVisible();
    await expect(rows).toHaveCount(50);
    await timeline
      .getByRole("button", { name: /Delivery/ })
      .first()
      .click();
    await expect.poll(() => rows.count()).toBeGreaterThan(50);
    await expect(
      rows.locator(".event-select[aria-pressed=true]"),
    ).toBeInViewport();
    await timeline
      .getByRole("button", { name: /events near/ })
      .first()
      .click();
    await timeline.locator(".cluster-events button").first().click();
    await expect(timeline.locator(".selected-detail")).toBeVisible();
    await expect(timeline.locator(".playhead")).toBeVisible();
    const events = summary.getByRole("region", { name: "Events", exact: true });
    const header = summary.getByRole("heading", { name: "Events (122)" });
    const beforeScroll = await header.boundingBox();
    expect(
      await summary.evaluate((view) => view.clientHeight),
    ).toBeLessThanOrEqual(900);
    expect(await events.evaluate((list) => list.scrollHeight)).toBeGreaterThan(
      await events.evaluate((list) => list.clientHeight),
    );
    if (browserName === "chromium" && width === 390) {
      const bounds = (await events.boundingBox())!;
      await touchDrag(
        page,
        Math.round(bounds.x + bounds.width / 2),
        Math.round(bounds.y + bounds.height * 0.75),
        0,
        -Math.min(100, Math.round(bounds.height / 2)),
      );
      await expect
        .poll(() => events.evaluate((list) => list.scrollTop))
        .toBeGreaterThan(0);
    }
    await rows.last().scrollIntoViewIfNeeded();
    await expect(rows.last()).toBeInViewport();
    expect(await events.evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
    await summary.getByRole("button", { name: "Top", exact: true }).click();
    await expect.poll(() => events.evaluate((list) => list.scrollTop)).toBe(0);
    expect((await header.boundingBox())!.y).toBeCloseTo(beforeScroll!.y, 0);
    const sectionOffset = await summary.evaluate(
      (section) => section.scrollTop,
    );
    await events.evaluate((list) => {
      list.scrollTop = list.scrollHeight;
    });
    const bottom = await events.evaluate((list) => list.scrollTop);
    await timeline
      .getByRole("button", { name: /Person-verified/ })
      .last()
      .click();
    await expect(
      rows.locator(".event-select[aria-pressed=true]"),
    ).toBeInViewport();
    await expect
      .poll(() => events.evaluate((list) => list.scrollTop))
      .toBeLessThan(bottom);
    expect(await summary.evaluate((section) => section.scrollTop)).toBe(
      sectionOffset,
    );
    await summary.getByRole("button", { name: "Today", exact: true }).click();
    await expect(rows).toHaveCount(2);
    const requests = await page.evaluate(
      () =>
        (
          window as unknown as {
            previewFixture: { summaryCalls: Record<string, unknown>[] };
          }
        ).previewFixture.summaryCalls,
    );
    expect(new Set(requests.map(({ entity_id }) => entity_id))).toEqual(
      new Set(["camera.preview_1", "camera.preview_3"]),
    );
    expect(
      requests.every(
        ({ summary_only, timezone }) =>
          summary_only && timezone === "America/Chicago",
      ),
    ).toBe(true);
    await summary.getByRole("button", { name: "Camera Preview" }).click();
    await expect(preview).toBeVisible();
    await expect(summary).toHaveCount(0);
  });
}

test("Today stays centered as time advances just after midnight", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-20T06:01:00Z") });
  await installPreview(page, 390, true, 900, { timezone: "America/Chicago" });
  await page
    .locator("wzc-camera-preview")
    .getByRole("button", { name: "Summary Page" })
    .click();
  const timeline = page.getByRole("region", { name: "Timeline" });
  const now = timeline.locator(".now-line");
  const label = timeline.locator(".playhead-label");
  await expect(label).toHaveText(/Today · 12:01:/);
  await page.clock.fastForward(60_000);
  await expect(label).toHaveText(/Today · 12:02:/);
  expect(
    await now.evaluate((line) => {
      const plot = line.parentElement!.getBoundingClientRect();
      return Math.abs(
        line.getBoundingClientRect().left - (plot.left + plot.width / 2),
      );
    }),
  ).toBeLessThan(1);
  await expect(
    timeline.getByRole("button", { name: "Next", exact: true }),
  ).toBeDisabled();
});

test("compact Summary fits the camera filters and reserves a usable Events viewport", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-20T01:25:00Z"));
  await installPreview(page, 390, true, 720, { timezone: "America/Chicago" });
  await page.evaluate(() => {
    const fixture = (
      window as unknown as {
        previewFixture: {
          hass: { callWS(message: Record<string, unknown>): Promise<unknown> };
        };
      }
    ).previewFixture;
    const callWS = fixture.hass.callWS;
    fixture.hass.callWS = async (message) => {
      if (
        message.type !== "camera_optics/reviews/list" ||
        message.summary_only !== true
      )
        return callWS(message);
      const start = Date.parse("2026-12-20T01:20:00Z") / 1000;
      return {
        items: Array.from(
          { length: message.entity_id === "camera.preview_1" ? 12 : 0 },
          (_, index) => ({
            id: `compact-${index}`,
            start_time: start - index * 120,
            end_time: start - index * 120 + 24,
            classification: "detection",
            labels: ["car"],
            sub_labels: [],
            zones: [],
          }),
        ),
      };
    };
  });

  await page.getByRole("button", { name: "Summary Page", exact: true }).click();
  const summary = page.getByRole("region", { name: "Summary Page" });
  const filters = summary.getByRole("group", { name: "Cameras" });
  const cameraButtons = filters.getByRole("button");
  await expect(cameraButtons).toHaveCount(8);
  const sameLine = await cameraButtons.evaluateAll((buttons) =>
    buttons.every(
      (button) =>
        button.getBoundingClientRect().top ===
        buttons[0].getBoundingClientRect().top,
    ),
  );
  expect(sameLine).toBe(true);
  expect(
    await filters.evaluate(
      (element) => element.scrollWidth > element.clientWidth,
    ),
  ).toBe(true);
  await cameraButtons.last().focus();
  expect(
    await filters.evaluate((element) => element.scrollLeft),
  ).toBeGreaterThan(0);
  await page.keyboard.press("Space");
  await expect(cameraButtons.last()).toHaveAttribute("aria-pressed", "false");

  const events = summary.getByRole("region", { name: "Events", exact: true });
  const first = summary.getByRole("listitem").first();
  await expect(first).toBeInViewport();
  for (const row of [summary.locator(".selected-detail"), first]) {
    const [name, time, duration] = await Promise.all(
      [".detail strong", ".detail .time", ".duration"].map((selector) =>
        row.locator(selector).boundingBox(),
      ),
    );
    expect(time!.x).toBeGreaterThan(name!.x + name!.width);
    expect(time!.y + time!.height).toBeCloseTo(
      duration!.y + duration!.height,
      0,
    );
  }
  const allocation = await events.evaluate((element) => ({
    visible: element.clientHeight,
    scrollable: element.scrollHeight,
  }));
  expect(allocation.visible).toBeGreaterThanOrEqual(100);
  expect(allocation.scrollable).toBeGreaterThan(allocation.visible);
  await events.hover();
  await page.mouse.wheel(0, 100);
  await expect
    .poll(() => events.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
});
