import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

test("Landscape Extended keeps Camera, Activity, and Preview in their allocated columns", async ({
  page,
}) => {
  await installPreview(page, 1500, false, 800, {
    reviewCount: 36,
    previewSettings: { grid_columns: 1 },
    stageFlow: {
      default: ["default-landscape-extended-stage"],
      phone: ["default-mobile-stage"],
    },
  });
  const stage = page.locator(
    '[data-stage-design="wzc:default-landscape-extended-stage"]',
  );
  const camera = stage.locator("wzc-camera");
  const navigation = stage.locator("wzc-camera-navigation");
  const activity = stage.locator("[data-stage-activity]");
  const reviews = activity.locator("wzc-activity-list .scroller");
  const preview = stage.locator("wzc-camera-preview");
  const tiles = preview.locator(".tiles");

  for (const { width, height } of [
    { width: 1500, height: 800 },
    { width: 2230, height: 760 },
  ]) {
    await page.setViewportSize({ width, height });
    await expect(tiles.locator("[data-entity-id]")).toHaveCount(8);
    await expect(tiles).toHaveCSS("--wzc-preview-columns", "1");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
      .toBe(height);
    await expect
      .poll(async () => {
        const frame = (await camera.boundingBox())!;
        return Math.abs(frame.width - (frame.height * 16) / 9);
      })
      .toBeLessThanOrEqual(1);
    const frame = (await camera.boundingBox())!;
    const nav = (await navigation.boundingBox())!;
    const left = (await activity.boundingBox())!;
    const right = (await preview.boundingBox())!;
    expect(right.y).toBeCloseTo(frame.y, 0);
    expect(right.x).toBeGreaterThan(left.x + left.width);
    expect(nav.y).toBeGreaterThanOrEqual(frame.y + frame.height - 1);
    expect(left.y).toBeGreaterThanOrEqual(nav.y + nav.height - 1);
    expect(left.y + left.height).toBeCloseTo(right.y + right.height, 0);
  }

  await expect(reviews.locator("article").first()).toBeVisible();
  await reviews.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect
    .poll(() => reviews.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  expect(await tiles.evaluate((element) => element.scrollTop)).toBe(0);
  await tiles.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(
    tiles.getByRole("button", { name: "Camera 8", exact: true }),
  ).toBeInViewport();
  await expect
    .poll(() => reviews.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);

  await page.setViewportSize({ width: 560, height: 850 });
  await expect(stage).toHaveAttribute("data-stage-variant", "phone");
  await expect(camera).toBeVisible();
  await expect(preview).toBeVisible();
});
