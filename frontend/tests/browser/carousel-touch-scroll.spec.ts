import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

test.use({ hasTouch: true });
for (const view of ["Reviews", "Recordings", "Exports", "Cases"] as const) {
  test(`actual touch swipe pages overlay ${view} without opening media`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "CDP supplies a real browser touch-drag sequence.",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    const frame = await installRecordings(page, {
      dark: false,
      cameraOnly: true,
      phone: true,
      reviewCount: 18,
      hourCount: 18,
      exportCount: 18,
      caseCount: 18,
    });
    await page.locator("wzc-camera .viewport").first().hover({ force: true });
    await frame.locator(".handle").click();
    if (view !== "Reviews")
      await frame
        .getByRole("tab", {
          name: view === "Cases" ? "Exports" : view,
          exact: true,
        })
        .click();
    if (view === "Cases")
      await page
        .locator("wzc-exports")
        .getByRole("tab", { name: "Cases", exact: true })
        .click();
    const owner =
      view === "Reviews"
        ? "wzc-reviews"
        : view === "Recordings"
          ? "wzc-recording-hourly"
          : "wzc-exports";
    const scroller = page.locator(`${owner} .scroller`);
    await expect(frame.locator(".page.next")).toBeEnabled();
    const tile = scroller
      .locator(view === "Cases" ? ".case-tile-open" : ".tile-player")
      .first();
    const box = (await tile.boundingBox())!;
    const viewport = (await scroller.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = Math.min(
      box.y + box.height / 2,
      viewport.y + viewport.height - 10,
    );
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let i = 1; i <= 8; i++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y - i * 8 }],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect
      .poll(() => scroller.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(40);
    await expect(
      page.locator(
        "wzc-review-media-dialog,wzc-recording-media-dialog,wzc-export-media-dialog",
      ),
    ).toHaveCount(0);
  });
}

test("actual touch swipe pages recent alerts horizontally without opening media", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "CDP supplies a real touch drag.");
  await page.setViewportSize({ width: 390, height: 844 });
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    phone: true,
    reviewCount: 18,
  });
  await page.locator("camera-optics-card").evaluate((element) => {
    (element as HTMLElement & { setConfig(value: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      card_height_mode: "auto",
      camera_only: { activity_carousel: "none", recent_alerts: "active" },
      cameras: [{ entity_id: "camera.front", title: "Front porch" }],
    });
  });
  const strip = page.locator('wzc-reviews[presentation="recent-thumbnails"]');
  await expect(strip.locator(".tile")).toHaveCount(18);
  const scroller = strip.locator(".scroller");
  const box = (await strip.locator(".tile-player").first().boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  for (let index = 1; index <= 8; index++)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x - index * 8, y }],
    });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(() => scroller.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(40);
  await expect(page.locator("wzc-review-media-dialog")).toHaveCount(0);
});
