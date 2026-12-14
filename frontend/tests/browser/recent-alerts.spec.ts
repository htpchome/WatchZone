import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

test("recent alerts reserve square pages and loop only visible previews", async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 900 });
  await page.route("**/recent-preview.gif*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"><rect width="30" height="30" fill="blue"/></svg>',
    }),
  );
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    reviewCount: 18,
    previewUrl: "/recent-preview.gif",
  });
  await page.locator("camera-optics-card").evaluate((element) => {
    const card = element as HTMLElement & { setConfig(value: unknown): void };
    card.setConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      card_height_mode: "auto",
      view_timelapse_on_thumbnail_hover: false,
      camera_only: {
        activity_carousel: "overlay",
        recent_alerts: "active",
        recent_alert_thumbnails: "timelapse",
      },
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
  });
  const strip = page.locator('wzc-reviews[presentation="recent-thumbnails"]');
  await expect(strip).toHaveCount(1);
  const tiles = strip.locator(".tile");
  await expect(tiles).toHaveCount(18);
  const box = await tiles.first().boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box!.width - box!.height)).toBeLessThan(1);
  expect((await strip.boundingBox())!.height).toBeLessThanOrEqual(114);
  await expect
    .poll(() => strip.locator('img[src*="recent-preview.gif"]').count())
    .toBeGreaterThan(0);
  expect(
    await strip.locator('img[src*="recent-preview.gif"]').count(),
  ).toBeLessThan(18);
  const firstX = (await tiles.first().boundingBox())!.x;
  await strip.locator("button.recent-page").last().click();
  await expect
    .poll(async () => (await tiles.first().boundingBox())!.x)
    .toBeLessThan(firstX - 50);
  const calls = await page.evaluate(
    () =>
      (
        window as unknown as {
          recordingFixtureCalls: Record<string, unknown>[];
        }
      ).recordingFixtureCalls,
  );
  expect(
    calls.some((call) => call.classification === "alert" && call.limit === 24),
  ).toBe(true);
});

test("default None does not load a strip and Static never starts GIF previews", async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 900 });
  let gifRequests = 0;
  await page.route("**/recent-preview.gif*", (route) => {
    gifRequests++;
    return route.abort();
  });
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    reviewCount: 18,
    previewUrl: "/recent-preview.gif",
  });
  await expect(
    page.locator('wzc-reviews[presentation="recent-thumbnails"]'),
  ).toHaveCount(0);
  const filteredRequests = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            recordingFixtureCalls: Record<string, unknown>[];
          }
        ).recordingFixtureCalls.filter(
          (call) => call.classification === "alert",
        ).length,
    );
  expect(await filteredRequests()).toBe(0);
  await page.locator("camera-optics-card").evaluate((element) => {
    (element as HTMLElement & { setConfig(value: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      card_height_mode: "auto",
      camera_only: { recent_alerts: "all", recent_alert_thumbnails: "static" },
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
  });
  const strip = page.locator('wzc-reviews[presentation="recent-thumbnails"]');
  await expect(strip.locator(".tile")).toHaveCount(18);
  await expect(strip.locator('img[src*="history-thumbnail.svg"]')).toHaveCount(
    18,
  );
  await expect(strip.locator('img[src*="recent-preview.gif"]')).toHaveCount(0);
  expect(gifRequests).toBe(0);
  const entities = await page.evaluate(() =>
    (
      window as unknown as { recordingFixtureCalls: Record<string, unknown>[] }
    ).recordingFixtureCalls
      .filter((call) => call.classification === "alert")
      .map((call) => call.entity_id),
  );
  expect(entities).toContain("camera.front");
  expect(entities).toContain("camera.back");
});
