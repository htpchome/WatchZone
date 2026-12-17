import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

for (const view of ["hourly", "timeline", "details", "events"] as const) {
  test(`standalone recording-${view} works without the Recordings stack or sibling recording modules`, async ({
    page,
  }) => {
    const module = await installRecordings(page, {
      dark: false,
      standalone: view,
      eventCount: 3,
    });
    await expect(module).toBeVisible();
    await expect(page.locator("wzc-camera")).toHaveCount(1);
    await expect(page.locator("wzc-recordings, wzc-events")).toHaveCount(0);
    await expect(page.locator(".stage-stack-tabs")).toHaveCount(0);
    await expect(module.getByRole("tablist")).toHaveCount(0);
    for (const sibling of ["hourly", "timeline", "details", "events"])
      await expect(page.locator(`wzc-recording-${sibling}`)).toHaveCount(
        sibling === view ? 1 : 0,
      );
    if (view === "hourly")
      await expect(module.locator(".tile:not(.skeleton)")).toHaveCount(1);
    else if (view === "details")
      await expect(module.locator(".detail-heading")).toHaveCount(2);
    else if (view === "events") {
      await expect(module.locator(".event-tile")).toHaveCount(3);
      await expect(module.locator(".object-icon").first()).toHaveAttribute(
        "title",
        "person",
      );
    } else {
      const rail = module.locator("wzc-timeline");
      await expect(rail.getByRole("slider")).toBeVisible();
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
      const stage = page.locator("wzc-recording-stage");
      await expect(stage).toBeVisible();
      await expect
        .poll(() =>
          stage
            .locator("video")
            .evaluate((video: HTMLVideoElement) => video.readyState >= 2),
        )
        .toBe(true);
      await module.evaluate((element) => element.remove());
      await expect(stage).toHaveCount(0);
      await expect(page.locator("wzc-camera")).toHaveCount(1);
    }
  });
}

test("nested recording navigation retains its selected child and releases inactive playback", async ({
  page,
}) => {
  const stack = await installRecordings(page, { dark: false, eventCount: 3 });
  const tabs = stack.getByRole("tablist", { name: "Recordings", exact: true });
  await tabs.getByRole("tab", { name: "Timeline", exact: true }).click();
  const timeline = stack.locator("wzc-recording-timeline");
  const original = await timeline.elementHandle();
  await expect(stack.locator("wzc-recording-hourly")).toHaveCount(0);
  await expect(stack.locator("wzc-recording-details")).toHaveCount(0);
  await expect(stack.locator("wzc-recording-events")).toHaveCount(0);
  await timeline.locator("wzc-timeline").evaluate((element) =>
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
  const player = page.locator("wzc-recording-stage wzc-recorded-video-player");
  await expect
    .poll(() =>
      player.evaluate(
        (element) =>
          (element as HTMLElement & { request?: { networkIsolation?: true } })
            .request?.networkIsolation,
      ),
    )
    .toBe(true);
  const outer = page.getByRole("navigation", {
    name: "Activity modules",
    exact: true,
  });
  await outer.getByRole("button", { name: "Reviews", exact: true }).click();
  await expect(timeline).toHaveCount(0);
  await expect(page.locator("wzc-recording-stage")).toHaveCount(0);
  await outer.getByRole("button", { name: "Recordings", exact: true }).click();
  await expect(
    tabs.getByRole("tab", { name: "Timeline", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(timeline).toBeVisible();
  expect(
    await timeline.evaluate(
      (element, original) => element === original,
      original,
    ),
  ).toBe(true);
  await tabs.getByRole("tab", { name: "Events", exact: true }).click();
  await expect(page.locator("wzc-recording-stage")).toHaveCount(0);
  await expect(stack.locator(".event-tile")).toHaveCount(3);
  await expect(stack.locator(".detail-heading")).toHaveCount(0);
  await expect(page.locator("wzc-events, wzc-recordings")).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (
        window as unknown as {
          recordingFixtureCalls: Record<string, unknown>[];
        }
      ).recordingFixtureCalls.some(
        (message) =>
          message.type === "camera_optics/events/list" &&
          message.entity_id === "camera.front" &&
          message.selected_date === "2026-12-05" &&
          message.timezone === "UTC",
      ),
    ),
  ).toBe(true);
});

test("simple event tiles retain their camera placeholder when thumbnails cannot load", async ({
  page,
}) => {
  await page.route("**/unavailable-event.jpg", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  const module = await installRecordings(page, {
    dark: true,
    standalone: "events",
    eventCount: 3,
    eventThumbnail: "/unavailable-event.jpg",
  });
  const tiles = module.locator(".event-tile");
  await expect(tiles).toHaveCount(3);
  await expect(tiles.first().locator(".thumbnail img")).toHaveCount(0);
  await expect(
    tiles.first().locator(".thumbnail .placeholder svg"),
  ).toBeVisible();
  await expect(tiles.first().locator(".duration")).toHaveText("0:03");
  await expect(tiles.first()).toBeEnabled();
});

test("recording children share a browsed day and outer navigation restores the explicit calendar day", async ({
  page,
}) => {
  const stack = await installRecordings(page, { dark: false });
  const calendar = page.locator("wzc-activity-calendar");
  await calendar.locator(".calendar-trigger").click();
  await calendar.locator('.day[aria-label^="December 4, 2026"]').click();
  await expect(stack.locator(".date")).toContainText("Fri, Dec 4");
  await stack.getByRole("button", { name: /next.*day/i }).click();
  await expect(stack.locator(".date")).toContainText("Sat, Dec 5");
  const tabs = stack.getByRole("tablist", { name: "Recordings", exact: true });
  for (const view of ["Details", "Events", "Timeline"]) {
    await test.step(`retains browsed day in ${view}`, async () => {
      await tabs.getByRole("tab", { name: view, exact: true }).click();
      await expect(
        stack.locator("wzc-recording-navigation .date"),
      ).toContainText("Sat, Dec 5");
    });
  }
  const modules = page.getByRole("navigation", {
    name: "Activity modules",
    exact: true,
  });
  await modules.getByRole("button", { name: "Reviews", exact: true }).click();
  await modules
    .getByRole("button", { name: "Recordings", exact: true })
    .click();
  await expect(
    tabs.getByRole("tab", { name: "Timeline", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(stack.locator(".date")).toContainText("Fri, Dec 4");
});

test("Timeline retains a later calendar choice after the camera changed while Timeline was active", async ({
  page,
}) => {
  const stack = await installRecordings(page, { dark: false });
  const tabs = stack.getByRole("tablist", { name: "Recordings", exact: true });
  await tabs.getByRole("tab", { name: "Timeline", exact: true }).click();
  await expect(stack.locator("wzc-timeline .time")).toHaveText("Live");
  await page
    .locator("wzc-camera-navigation")
    .getByRole("tab", { name: "Back porch", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as {
            recordingFixtureCalls: Record<string, unknown>[];
          }
        ).recordingFixtureCalls.some(
          (message) =>
            message.type === "camera_optics/recordings/list" &&
            message.entity_id === "camera.back",
        ),
      ),
    )
    .toBe(true);
  await expect(stack.locator("wzc-timeline .time")).toHaveText("Live");
  await tabs.getByRole("tab", { name: "Details", exact: true }).click();
  await expect(stack.locator(".detail-heading")).toHaveCount(2);
  const calendar = page.locator("wzc-activity-calendar");
  await calendar.locator(".calendar-trigger").click();
  await calendar.locator('.day[aria-label^="December 4, 2026"]').click();
  await expect(stack.locator(".date")).toContainText("Fri, Dec 4");
  await tabs.getByRole("tab", { name: "Timeline", exact: true }).click();
  await expect(stack.locator(".date")).toContainText("Fri, Dec 4");
  await expect(stack.locator("wzc-timeline .time")).not.toHaveText("Live");
  await expect(page.locator("wzc-recording-stage")).toBeVisible();
});

test("Hourly revalidates and resumes its bounded current-day refresh after an inner tab switch", async ({
  page,
}) => {
  await page.clock.install();
  const stack = await installRecordings(page, { dark: false });
  const tabs = stack.getByRole("tablist", { name: "Recordings", exact: true });
  const requests = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            recordingFixtureCalls: Record<string, unknown>[];
          }
        ).recordingFixtureCalls.filter(
          (message) =>
            message.type === "camera_optics/recordings/list" &&
            message.entity_id === "camera.front" &&
            message.selected_date === "2026-12-05",
        ).length,
    );
  await tabs.getByRole("tab", { name: "Details", exact: true }).click();
  await expect(stack.locator(".detail-heading")).toHaveCount(2);
  const beforeReconnect = await requests();
  await tabs.getByRole("tab", { name: "Hourly", exact: true }).click();
  await expect(stack.locator(".tile:not(.skeleton)")).toHaveCount(1);
  await expect.poll(requests).toBeGreaterThan(beforeReconnect);
  const resumed = await requests();
  await page.clock.fastForward(60_001);
  await expect.poll(requests).toBe(resumed + 1);
  await expect(stack.locator(".tile:not(.skeleton)")).toHaveCount(1);
});

for (const standalone of [false, true]) {
  test(`Events day arrows browse retained recording days with actual event queries, standalone=${standalone}`, async ({
    page,
  }) => {
    const surface = await installRecordings(page, {
      dark: false,
      retainedDates: ["2026-12-01", "2026-12-03", "2026-12-05"],
      ...(standalone ? { standalone: "events" as const } : {}),
    });
    if (!standalone)
      await surface.getByRole("tab", { name: "Events", exact: true }).click();
    const header = surface.locator("wzc-recording-navigation");
    await expect(header).toHaveCount(1);
    await expect(surface.locator(".event-tile")).toHaveCount(2);
    const previous = header.getByRole("button", { name: /previous.*day/i });
    const next = header.getByRole("button", { name: /next.*day/i });
    await expect(previous).toBeEnabled();
    await expect(next).toBeDisabled();
    await previous.click();
    await expect(header.locator(".date")).toContainText("Thu, Dec 3");
    await expect(surface.locator(".event-tile")).toHaveCount(2);
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as {
              recordingFixtureCalls: Record<string, unknown>[];
            }
          ).recordingFixtureCalls.some(
            (call) =>
              call.type === "camera_optics/events/list" &&
              call.entity_id === "camera.front" &&
              call.selected_date === "2026-12-03",
          ),
        ),
      )
      .toBe(true);
    await expect(next).toBeEnabled();
    await next.click();
    await expect(header.locator(".date")).toContainText("Sat, Dec 5");
    await expect(next).toBeDisabled();
    const dayQueries = await page.evaluate(() =>
      (
        window as unknown as {
          recordingFixtureCalls: Record<string, unknown>[];
        }
      ).recordingFixtureCalls
        .filter((call) => call.type === "camera_optics/events/list")
        .map((call) => call.selected_date),
    );
    expect(dayQueries).not.toContain("2026-12-04");
  });
}

test("all four recording tabs share one day header with arrows beside the links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  const stack = await installRecordings(page, { dark: false });
  const header = stack.locator("wzc-recording-navigation");
  await expect(header).toHaveCount(1);
  const original = await header.elementHandle();
  for (const view of ["Hourly", "Timeline", "Details", "Events"]) {
    await stack.getByRole("tab", { name: view, exact: true }).click();
    await expect(header).toHaveCount(1);
    await expect(stack.locator("wzc-media-day-header")).toHaveCount(0);
    const links = stack.getByRole("tablist", {
      name: "Recordings",
      exact: true,
    });
    const previous = header.getByRole("button", { name: /previous.*day/i });
    const next = header.getByRole("button", { name: /next.*day/i });
    await expect(previous).toBeEnabled();
    await expect(next).toBeDisabled();
    await expect(previous.locator(".day-label")).toBeVisible();
    const [tabs, prev, following, date] = await Promise.all([
      links.boundingBox(),
      previous.boundingBox(),
      next.boundingBox(),
      header.locator(".date").boundingBox(),
    ]);
    expect(
      Math.abs(prev!.y + prev!.height / 2 - tabs!.y - tabs!.height / 2),
    ).toBeLessThan(1);
    expect(
      Math.abs(
        following!.y + following!.height / 2 - tabs!.y - tabs!.height / 2,
      ),
    ).toBeLessThan(1);
    expect(tabs!.x - prev!.x - prev!.width).toBeGreaterThanOrEqual(7.9);
    expect(following!.x - tabs!.x - tabs!.width).toBeGreaterThanOrEqual(7.9);
    expect(date!.y).toBeGreaterThanOrEqual(tabs!.y + tabs!.height - 1);
    expect(
      await header.evaluate(
        (element, original) => element === original,
        original,
      ),
    ).toBe(true);
    await expect(
      stack.locator(
        "wzc-recording-hourly wzc-recording-navigation, wzc-recording-timeline wzc-recording-navigation, wzc-recording-details wzc-recording-navigation, wzc-recording-events wzc-recording-navigation",
      ),
    ).toHaveCount(0);
  }
});

test("recording header uses icon arrows on one line before moving them below the links", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  const stack = await installRecordings(page, { dark: false });
  const header = stack.locator("wzc-recording-navigation");
  const previous = header.getByRole("button", { name: /previous.*day/i });
  const next = header.getByRole("button", { name: /next.*day/i });
  await page.setViewportSize({ width: 600, height: 900 });
  await expect(previous.locator(".day-label")).toBeHidden();
  await expect(header.locator(".row")).not.toHaveClass(/wrapped/);
  const sameLine = async () => {
    const tabs = (await stack
      .getByRole("tablist", { name: "Recordings", exact: true })
      .boundingBox())!;
    const button = (await previous.boundingBox())!;
    return Math.abs(tabs.y + tabs.height / 2 - button.y - button.height / 2);
  };
  await expect.poll(sameLine).toBeLessThan(1);
  await page.setViewportSize({ width: 320, height: 900 });
  await expect(previous.locator(".day-label")).toBeHidden();
  await expect(next.locator(".day-label")).toBeHidden();
  await expect(header.locator(".row")).toHaveClass(/wrapped/);
  const tabs = (await stack
    .getByRole("tablist", { name: "Recordings", exact: true })
    .boundingBox())!;
  const [prev, following, date] = await Promise.all([
    previous.boundingBox(),
    next.boundingBox(),
    header.locator(".date").boundingBox(),
  ]);
  expect(prev!.y - tabs.y - tabs.height).toBeGreaterThanOrEqual(7.9);
  expect(
    Math.abs(prev!.y + prev!.height / 2 - following!.y - following!.height / 2),
  ).toBeLessThan(1);
  expect(
    Math.abs(prev!.y + prev!.height / 2 - date!.y - date!.height / 2),
  ).toBeLessThan(1);
  expect(prev!.width).toBeGreaterThanOrEqual(44);
  expect(prev!.height).toBeGreaterThanOrEqual(44);
  expect(following!.width).toBeGreaterThanOrEqual(44);
  expect(following!.height).toBeGreaterThanOrEqual(44);
  for (const button of [previous, next]) {
    const pill = (await button.locator(".day-content").boundingBox())!;
    expect(pill.width).toBeGreaterThanOrEqual(36);
    expect(pill.height).toBeGreaterThanOrEqual(36);
  }
  await page.screenshot({
    path: testInfo.outputPath("recording-header-wrapped.png"),
  });
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(previous.locator(".day-label")).toBeVisible();
  await expect(header.locator(".row")).not.toHaveClass(/wrapped/);
  await expect.poll(sameLine).toBeLessThan(1);
});

test("recording navigation stays available while a new tab implementation is loading", async ({
  page,
}) => {
  let release!: () => void;
  let started!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route(
    "**/src/stage/modules/recording-details/recording-details.ts*",
    async (route) => {
      started();
      await gate;
      await route.continue();
    },
  );
  const stack = await installRecordings(page, { dark: false });
  const header = stack.locator("wzc-recording-navigation");
  try {
    await stack.getByRole("tab", { name: "Details", exact: true }).click();
    await requested;
    await expect(header).toHaveCount(1);
    await expect(
      header.getByRole("button", { name: /previous.*day/i }),
    ).toBeVisible();
    await expect(
      header.getByRole("button", { name: /next.*day/i }),
    ).toBeVisible();
    await expect(
      stack.getByRole("tab", { name: "Hourly", exact: true }),
    ).toBeVisible();
    await stack.getByRole("tab", { name: "Hourly", exact: true }).click();
    await expect(stack.locator(".tile:not(.skeleton)")).toHaveCount(1);
  } finally {
    release();
  }
  await expect(
    stack.getByRole("tab", { name: "Hourly", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(stack.locator("wzc-recording-details")).toHaveCount(0);
});

test("recording day pills retain 36px visuals and 44px targets with a small root font", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  const stack = await installRecordings(page, { dark: false });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "14px";
  });
  const header = stack.locator("wzc-recording-navigation");
  for (const width of [1100, 600, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const direction of ["previous", "next"]) {
      const button = header.getByRole("button", {
        name: new RegExp(`${direction}.*day`, "i"),
      });
      const target = (await button.boundingBox())!;
      const pill = (await button.locator(".day-content").boundingBox())!;
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
      expect(pill.width).toBeGreaterThanOrEqual(36);
      expect(pill.height).toBeGreaterThanOrEqual(36);
    }
  }
});
