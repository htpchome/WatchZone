import { expect, test } from "@playwright/test";
import { MEDIA_OVERLAY_HIDE_DELAY_MS } from "../../src/ui/media-overlay/visibility.controller";
import { installRecordings } from "./recording-history-fixture";

for (const scenario of [
  { width: 480, phone: false, picker: true, overlay: true },
  { width: 481, phone: false, picker: true, overlay: false },
  { width: 1100, phone: true, picker: true, overlay: true },
  { width: 390, phone: false, picker: false, overlay: true },
]) {
  test(`takeover placement ${JSON.stringify(scenario)}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: scenario.width, height: 900 });
    await installRecordings(page, {
      dark: scenario.phone,
      phone: scenario.phone,
      cameraSwitcher: scenario.picker,
      takeover: false,
    });
    const card = page.locator("camera-optics-card");
    const overlay = card.locator(
      'wzc-activity-takeover-toggle[presentation="overlay"] button',
    );
    const toolbar = card.locator(
      "wzc-toolbar wzc-activity-takeover-toggle button",
    );
    const slideshowToolbar = card.locator(
      "wzc-toolbar wzc-activity-slideshow-toggle button",
    );
    const slideshow = card.locator("wzc-slideshow button");
    const viewport = card
      .locator("wzc-camera .swiper-slide")
      .first()
      .locator("wzc-camera-live .viewport");
    await viewport.hover();
    if (!scenario.overlay) {
      await expect(overlay).toBeHidden();
      await expect(toolbar).toBeVisible();
      await expect(slideshowToolbar).toBeVisible();
      await page.mouse.move(0, 899);
      await viewport.hover();
      await page.mouse.move(0, 899);
      await page.waitForTimeout(200);
      expect(errors).toEqual([]);
      return;
    }
    await expect(overlay).toBeVisible();
    await expect(toolbar).toBeHidden();
    await expect(slideshowToolbar).toBeHidden();
    await expect(overlay).toBeEnabled();
    await expect(overlay).toHaveAttribute("aria-pressed", "false");
    const anchor = scenario.picker
      ? card.locator("wzc-camera-switcher .trigger")
      : slideshow;
    const [anchorBox, overlayBox, slideshowBox] = await Promise.all([
      anchor.boundingBox(),
      overlay.boundingBox(),
      slideshow.boundingBox(),
    ]);
    expect(overlayBox!.x).toBeGreaterThanOrEqual(
      anchorBox!.x + anchorBox!.width,
    );
    expect(overlayBox!.y).toBeCloseTo(slideshowBox!.y, 0);
    expect(overlayBox!.height).toBeCloseTo(slideshowBox!.height, 0);
    for (const property of [
      "backgroundColor",
      "borderRadius",
      "borderWidth",
      "color",
    ] as const) {
      expect(
        await overlay.evaluate(
          (element, property) => getComputedStyle(element)[property],
          property,
        ),
      ).toEqual(
        await slideshow.evaluate(
          (element, property) => getComputedStyle(element)[property],
          property,
        ),
      );
    }
    await overlay.click();
    await expect(overlay).toHaveAttribute("aria-pressed", "true");
    await expect(toolbar).toHaveAttribute("aria-pressed", "true");
    await viewport.hover();
    await page.mouse.move(0, 899);
    await expect(overlay).toBeHidden();
    await expect(overlay).toHaveAttribute("aria-hidden", "true");
    await expect(overlay).toHaveAttribute("inert", "");
    await expect(overlay).toHaveAttribute("aria-pressed", "true");
    await viewport.hover();
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute("aria-pressed", "true");
    if (!scenario.phone && scenario.width === 480) {
      const original = await overlay.elementHandle();
      await page.setViewportSize({ width: 481, height: 900 });
      await expect(overlay).toBeHidden();
      await expect(toolbar).toBeVisible();
      await expect(toolbar).toHaveAttribute("aria-pressed", "true");
      await page.setViewportSize({ width: 480, height: 900 });
      await viewport.hover();
      await expect(overlay).toBeVisible();
      await expect(overlay).toHaveAttribute("aria-pressed", "true");
      expect(
        await overlay.evaluate(
          (element, original) => element === original,
          original,
        ),
      ).toBe(true);
    }
    await overlay.click();
    await expect(overlay).toHaveAttribute("aria-pressed", "false");
    if (!scenario.picker) {
      const stage = (await card
        .locator("wzc-camera .camera-carousel")
        .boundingBox())!;
      expect(overlayBox!.x - slideshowBox!.x - slideshowBox!.width).toBeCloseTo(
        8,
        0,
      );
      expect(
        (slideshowBox!.x + overlayBox!.x + overlayBox!.width) / 2,
      ).toBeCloseTo(stage.x + stage.width / 2, 0);
    }
    expect(errors).toEqual([]);
  });
}

test("hovering portable top controls does not hide the other camera controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await installRecordings(page, {
    dark: false,
    cameraSwitcher: true,
    takeover: false,
  });
  const camera = page.locator("wzc-camera");
  const viewport = camera
    .locator(".swiper-slide")
    .first()
    .locator("wzc-camera-live .viewport");
  await viewport.hover();
  await camera.evaluate((element) => {
    const context = (
      element as HTMLElement & {
        cameraSession: {
          subscribe(
            listener: (session?: { overlayVisible: boolean }) => void,
          ): () => void;
        };
      }
    ).cameraSession;
    const states: boolean[] = [];
    Object.assign(window, { overlayHoverStates: states });
    context.subscribe((session) => {
      if (session) states.push(session.overlayVisible);
    });
  });
  for (let repeat = 0; repeat < 3; repeat++) {
    await camera.locator("wzc-slideshow button").hover();
    await page.waitForTimeout(60);
    await viewport.hover();
    await camera.locator("wzc-camera-switcher .trigger").hover();
    await page.waitForTimeout(60);
    await viewport.hover();
  }
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { overlayHoverStates: boolean[] })
          .overlayHoverStates,
    ),
  ).not.toContain(false);
});

test("legacy Off keeps takeover paused while allowing its runtime toggle", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await installRecordings(page, {
    dark: false,
    cameraSwitcher: true,
    takeoverMode: "off",
  });
  const card = page.locator("camera-optics-card");
  await card
    .locator("wzc-camera .swiper-slide")
    .first()
    .locator("wzc-camera-live .viewport")
    .hover();
  const button = card.locator(
    'wzc-activity-takeover-toggle[presentation="overlay"] button',
  );
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.evaluate((element) => (element as HTMLButtonElement).click());
  await expect(button).toHaveAttribute("aria-pressed", "true");
});

test("Preview retains its own takeover header button on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await installRecordings(page, {
    dark: false,
    phone: true,
    phonePlatform: "iOS",
    cameraSwitcher: true,
  });
  const card = page.locator("camera-optics-card");
  await card
    .locator("wzc-camera-navigation")
    .getByRole("tab", { name: "All", exact: true })
    .click();
  await expect(
    card.locator("wzc-camera-preview wzc-activity-takeover-toggle button"),
  ).toBeVisible();
});

for (const cameraOnly of [false, true]) {
  test(`camera switcher fits a short video with every camera reachable, cameraOnly=${cameraOnly}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 480, height: 900 });
    await installRecordings(page, {
      dark: false,
      cameraOnly,
      cameraSwitcher: true,
      extraCameras: 8,
      frontTitle: "Birdfeeder",
    });
    const card = page.locator("camera-optics-card");
    const camera = card.locator("wzc-camera");
    const stage = camera.locator(".camera-carousel");
    const trigger = camera.locator("wzc-camera-switcher button.trigger");
    await stage
      .locator(".swiper-slide-active wzc-camera-live .viewport")
      .hover();
    await expect(trigger).toHaveAttribute("title", "Birdfeeder");
    expect((await trigger.boundingBox())!.width).toBeGreaterThanOrEqual(128);
    await trigger.click();

    const menu = camera.getByRole("listbox", { name: "Camera switcher" });
    await expect(menu.getByRole("option")).toHaveCount(cameraOnly ? 10 : 11);
    for (const width of [480, 350, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect
        .poll(async () => {
          const [stageBox, menuBox, scrollable, labelFits] = await Promise.all([
            stage.boundingBox(),
            menu.boundingBox(),
            menu.evaluate(
              (element) => element.scrollHeight > element.clientHeight,
            ),
            trigger
              .locator("span")
              .evaluate(
                (element) => element.scrollWidth <= element.clientWidth,
              ),
          ]);
          return (
            !!stageBox &&
            !!menuBox &&
            scrollable &&
            labelFits &&
            menuBox.y + menuBox.height <= stageBox.y + stageBox.height
          );
        })
        .toBe(true);
    }

    await menu.getByRole("option", { name: "Back porch", exact: true }).click();
    await expect(menu).toHaveCount(0);
    await expect(trigger).toContainText("Back porch");
  });
}

for (const cameraOnly of [false, true]) {
  for (const width of [480, 1100]) {
    test(`resize handle keeps live overlays visible, cameraOnly=${cameraOnly}, width=${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await installRecordings(page, { dark: false, cameraOnly });
      const camera = page.locator("wzc-camera");
      const view = camera.locator(
        '.swiper-slide[aria-hidden="false"] wzc-camera-view',
      );
      const viewport = view.locator("wzc-camera-live .viewport");
      const handle = view.locator(".stage-resize-handle");
      const next = camera.locator(".carousel-navigation.next");
      await viewport.hover();
      await expect(next).toHaveAttribute("aria-hidden", "false");
      // Include the transparent target around the visible pill, and remain
      // there longer than the ordinary touch/hold-release hide timer.
      const bounds = (await handle.boundingBox())!;
      await handle.hover({ position: { x: bounds.width / 2, y: 2 } });
      await page.waitForTimeout(MEDIA_OVERLAY_HIDE_DELAY_MS + 300);
      await expect(next).toHaveAttribute("aria-hidden", "false");
      await viewport.hover();
      await expect(next).toHaveAttribute("aria-hidden", "false");
      await handle.hover();
      await page.mouse.move(width - 1, 899);
      await expect(next).toHaveAttribute("aria-hidden", "true");
      await viewport.hover();
      await expect(next).toHaveAttribute("aria-hidden", "false");
    });
  }
}
