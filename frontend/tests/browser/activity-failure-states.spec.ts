import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

for (const cameraOnly of [true, false]) {
  test(`notices and empty results follow the active camera (${cameraOnly ? "Camera Only" : "Full"})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 1000 });
    await installRecordings(page, {
      dark: false,
      cameraOnly: true,
      failedFront: true,
      cameraSwitcher: true,
    });
    if (!cameraOnly)
      await page.locator("camera-optics-card").evaluate((element) => {
        (
          element as HTMLElement & { setConfig(config: unknown): void }
        ).setConfig({
          type: "custom:camera-optics-card",
          stage_type: "full",
          card_height_mode: "auto",
          camera_switcher_overlay: true,
          cameras: [
            { entity_id: "camera.front", title: "Front porch" },
            { entity_id: "camera.back", title: "Back porch" },
          ],
        });
      });
    else {
      await page.locator("wzc-camera .viewport").first().hover({ force: true });
      await page.locator("wzc-carousel-frame .handle").click();
    }
    const reviews = page.locator("wzc-reviews");
    await expect(reviews.locator(".toast")).toHaveCount(1);
    await expect(reviews.locator(".empty-state")).toBeVisible();
    await expect(reviews.locator(".empty-state")).toHaveText(
      "No recent review activity for this camera.",
    );
    await expect(
      reviews.locator(".empty-state svg, .empty-state ha-icon"),
    ).toHaveCount(0);
    if (cameraOnly) {
      await page.locator("wzc-carousel-frame .handle").click();
      await page.locator("wzc-camera .viewport").first().hover({ force: true });
      await page
        .locator("wzc-camera-switcher")
        .getByRole("button", { name: "Select camera", exact: true })
        .click();
      await page
        .locator("wzc-camera-switcher")
        .getByRole("option", { name: "Back porch", exact: true })
        .click();
      await page.locator("wzc-carousel-frame .handle").click();
    } else
      await page
        .locator("wzc-camera-navigation")
        .getByRole("tab", { name: "Back porch", exact: true })
        .click();
    await expect(reviews.locator(".tile-player")).toHaveCount(2);
    await expect(reviews.locator(".toast")).toHaveCount(0);
  });
}

test("startup recovers activity automatically without a stale failure panel", async ({
  page,
}) => {
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    startupPending: true,
  });
  await page.locator("wzc-camera .viewport").first().hover({ force: true });
  await page.locator("wzc-carousel-frame .handle").click();
  await expect(
    page.getByText("CameraOptics couldn’t start", { exact: true }),
  ).toHaveCount(0);
  await page.evaluate(() => {
    (
      window as unknown as { recordingFixtureControl: { ready: boolean } }
    ).recordingFixtureControl.ready = true;
  });
  await expect(page.locator("wzc-reviews .tile-player")).toHaveCount(2, {
    timeout: 10000,
  });
  await expect(
    page.getByText("CameraOptics couldn’t start", { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".toast")).toHaveCount(0);
});

test("a confirmed removed camera shows its reason and no connecting label", async ({
  page,
}) => {
  await installRecordings(page, {
    dark: true,
    cameraOnly: true,
    missingFront: true,
  });
  const live = page
    .locator("wzc-camera-view")
    .first()
    .locator("wzc-camera-live");
  await expect(
    live.getByText("Camera not found in Home Assistant.", { exact: true }),
  ).toBeVisible();
  await expect(live.getByText("Connecting…", { exact: true })).toHaveCount(0);
});

test("empty recording days do not mount an interactive timeline", async ({
  page,
}) => {
  await installRecordings(page, { dark: false, hourCount: 0 });
  await page.getByRole("tab", { name: "Timeline", exact: true }).click();
  const timeline = page.locator("wzc-recording-timeline");
  await expect(timeline.locator(".empty-state")).toContainText(
    "No recordings for this camera on this day.",
  );
  await expect(timeline.locator("wzc-recording-history")).toHaveCount(0);
});

test("empty recording tiles share the configured corners and shadows", async ({
  page,
}) => {
  await installRecordings(page, {
    dark: false,
    hourCount: 0,
    reviewCount: 0,
    eventCount: 0,
  });
  await page.locator("camera-optics-card").evaluate((element) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: "auto",
      event_rounded_corners: false,
      event_shadows: false,
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
  });
  for (const [name, tag] of [
    ["Hourly", "wzc-recording-hourly"],
    ["Timeline", "wzc-recording-timeline"],
    ["Details", "wzc-recording-details"],
    ["Events", "wzc-recording-events"],
  ]) {
    await page.getByRole("tab", { name, exact: true }).click();
    const tile = page.locator(`${tag} .empty-state`);
    await expect(tile).toBeVisible();
    await expect(tile).not.toBeEmpty();
    await expect(tile.locator("svg, ha-icon")).toHaveCount(0);
    await expect(tile).toHaveCSS("border-top-left-radius", "0px");
    await expect(tile).toHaveCSS("box-shadow", "none");
  }
  await page.getByRole("button", { name: "Reviews", exact: true }).click();
  await expect(page.locator("wzc-reviews .empty-state")).toBeVisible();
  await expect(page.locator("wzc-reviews .empty-state")).toHaveCSS(
    "border-top-left-radius",
    "0px",
  );
  await expect(page.locator("wzc-reviews .empty-state")).toHaveCSS(
    "box-shadow",
    "none",
  );
});
