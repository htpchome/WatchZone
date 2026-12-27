import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

test("browser fullscreen includes the original live top controls", async ({
  page,
}) => {
  await installPreview(page, 1100, false, 900, {
    realMedia: true,
    liveMediaFixture: "live-presentation-4x3.mp4",
    stageFlow: { default: ["default-stage"], phone: ["default-mobile-stage"] },
  });
  await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
  const camera = page.locator("wzc-camera");
  const carousel = camera.locator(".camera-carousel");
  const activeSlide = carousel.locator('.swiper-slide[aria-hidden="false"]');
  const viewport = activeSlide.locator("wzc-camera-live .viewport");
  const picker = camera.locator("wzc-camera-switcher .trigger");
  const slideshow = camera.locator("wzc-slideshow button");
  const takeover = camera.locator(
    'wzc-activity-takeover-toggle[presentation="overlay"] button',
  );
  const fullscreen = activeSlide.locator('[data-control="fullscreen"]');
  await expect
    .poll(() =>
      activeSlide
        .locator(".fallback-host video")
        .evaluate((el: HTMLVideoElement) => el.videoWidth),
    )
    .toBeGreaterThan(0);
  await viewport.hover();
  await expect(picker).toBeVisible();
  await fullscreen.click();
  await expect
    .poll(() =>
      camera.evaluate((el) =>
        el.matches(":is(:fullscreen, :-webkit-full-screen)"),
      ),
    )
    .toBe(true);
  await viewport.hover({ position: { x: 300, y: 220 } });

  await expect(picker).toBeVisible();
  await expect(slideshow).toBeVisible();
  await expect(takeover).toHaveAttribute("aria-hidden", "false");
  await picker.click();
  await camera.getByRole("option", { name: "Camera 4", exact: true }).click();
  await expect(picker).toContainText("Camera 4");
  await expect
    .poll(async () => (await viewport.boundingBox())?.x)
    .toBeCloseTo(0, 0);
  await viewport.hover();
  await carousel.getByRole("button", { name: "Previous camera" }).click();
  await expect(picker).toContainText("Camera 3");

  await expect
    .poll(async () => (await viewport.boundingBox())?.x)
    .toBeCloseTo(0, 0);
  const box = (await viewport.boundingBox())!;
  const startX = box.x + box.width * 0.71;
  const y = box.y + box.height / 2;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, y, { steps: 12 });
  await page.mouse.up();
  await expect(picker).toContainText("Camera 4");
  await expect(activeSlide.locator("wzc-camera-view")).toHaveJSProperty(
    "entityId",
    "camera.preview_4",
  );
  await expect
    .poll(() =>
      activeSlide
        .locator(".fallback-host video")
        .evaluate((el: HTMLVideoElement) => el.currentTime),
    )
    .toBeGreaterThan(0.1);
  await viewport.hover();
  await takeover.hover();
  await takeover.click();
  await expect(takeover).toHaveAttribute("aria-pressed", "true");
  await viewport.hover();
  await fullscreen.click();
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement))
    .toBeNull();
  await expect(picker).toContainText("Camera 4");
});

test("browser fullscreen keeps both camera and activity carousels usable", async ({
  page,
}) => {
  await installPreview(page, 1100, false, 900, {
    cameraOnly: true,
    realMedia: true,
    liveMediaFixture: "live-presentation-4x3.mp4",
  });
  const camera = page.locator("wzc-camera");
  const active = camera.locator('.swiper-slide[aria-hidden="false"]');
  const picker = camera.locator("wzc-camera-switcher .trigger");
  await active.locator(".viewport").first().hover();
  await picker.click();
  await camera.getByRole("option", { name: "Camera 3", exact: true }).click();
  const viewport = active.locator("wzc-camera-live .viewport");
  const fullscreen = active.locator('[data-control="fullscreen"]');
  await expect
    .poll(() =>
      active
        .locator(".fallback-host video")
        .evaluate((el: HTMLVideoElement) => el.videoWidth),
    )
    .toBeGreaterThan(0);
  const activity = page.locator("wzc-carousel-frame");
  const grid = page.locator(".stage-grid");
  await expect(activity).toBeAttached();
  await viewport.hover();
  await fullscreen.click();
  await expect
    .poll(() => grid.evaluate((el) => el.matches(":fullscreen")))
    .toBe(true);
  await viewport.hover();
  await activity.getByRole("button", { name: "Open camera activity" }).click();
  await expect(
    activity.getByRole("tab", { name: "Reviews", exact: true }),
  ).toBeVisible();
  const recordings = activity.getByRole("tab", {
    name: "Recordings",
    exact: true,
  });
  await recordings.click();
  await expect(recordings).toHaveAttribute("aria-selected", "true");
  await expect(
    activity.getByRole("tab", { name: "Exports", exact: true }),
  ).toBeVisible();
  await activity.getByRole("button", { name: "Close camera activity" }).click();
  await viewport.hover();
  await camera.getByRole("button", { name: "Next camera" }).click();
  await expect(picker).toContainText("Camera 4");
  await viewport.hover();
  await fullscreen.click();
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement))
    .toBeNull();
  await viewport.hover();
  await expect(
    activity.getByRole("button", { name: "Open camera activity" }),
  ).toBeVisible();
});

for (const side of ["left", "right"] as const) {
  test(`fullscreen PTZ drawer docks to the bottom ${side} and accepts input`, async ({
    page,
  }) => {
    await installPreview(page, 1100, false, 900, {
      ptzDrawerSide: side,
      realMedia: true,
      liveMediaFixture: "live-presentation-4x3.mp4",
      stageFlow: {
        default: ["default-stage"],
        phone: ["default-mobile-stage"],
      },
    });
    await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
    const camera = page.locator("wzc-camera");
    const active = camera.locator('.swiper-slide[aria-hidden="false"]');
    const viewport = active.locator("wzc-camera-live .viewport");
    await expect
      .poll(() =>
        active
          .locator(".fallback-host video")
          .evaluate((el: HTMLVideoElement) => el.videoWidth),
      )
      .toBeGreaterThan(0);
    await viewport.hover();
    await active.locator('[data-control="fullscreen"]').click();
    await expect(camera).toHaveAttribute("fullscreen-viewport");
    await viewport.hover({ position: { x: 300, y: 220 } });
    await active.locator('[data-control="wzc-ptz"]').click();

    const drawer = camera.locator(".ptz-drawer");
    await expect(drawer).toHaveAttribute("data-placement", "fullscreen");
    const bounds = (await camera.boundingBox())!;
    const panel = (await drawer.boundingBox())!;
    expect(bounds.y + bounds.height - panel.y - panel.height).toBeCloseTo(
      16,
      0,
    );
    expect(
      side === "left"
        ? panel.x - bounds.x
        : bounds.x + bounds.width - panel.x - panel.width,
    ).toBeCloseTo(16, 0);
    await drawer
      .getByRole("button", { name: "Move camera to Entrance", exact: true })
      .click();
    await expect
      .poll(() =>
        page.evaluate(() => Reflect.get(window, "previewFixture").serviceCalls),
      )
      .toContain("Entrance");
    await expect(drawer).toBeVisible();
    await drawer.getByRole("button", { name: "Close", exact: true }).click();
    await expect(drawer).toBeHidden();
  });
}
