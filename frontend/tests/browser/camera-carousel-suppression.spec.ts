import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

for (const width of [320, 600, 1100]) {
  test(`an open activity carousel suppresses the complete camera header and arrows at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const frame = await installRecordings(page, {
      cameraOnly: true,
      cameraSwitcher: true,
      dark: false,
      takeover: true,
    });
    const camera = page.locator("wzc-camera");
    await camera
      .locator(".camera-view")
      .first()
      .evaluate((view) => {
        // Exercise the indicator's real header placement without starting a job.
        Object.defineProperty(view, "recordingActive", {
          configurable: true,
          get: () => true,
        });
      });
    await camera.evaluate((element) =>
      (element as HTMLElement & { requestUpdate(): void }).requestUpdate(),
    );
    await camera.locator(".viewport").first().hover({ force: true });
    await expect(
      page.locator(
        'wzc-activity-takeover-toggle[presentation="overlay"] button',
      ),
    ).toBeVisible();
    const header = camera.locator(".overlay-top");
    const indicator = header.locator(".recording-indicator");
    await expect(indicator).toBeVisible();
    const controls = camera.locator('[slot="overlay-top"] button');
    await expect.poll(() => controls.count()).toBeGreaterThanOrEqual(3);
    await controls.evaluateAll((buttons) => {
      // Portable controls may explicitly restore their own visibility.
      for (const button of buttons)
        (button as HTMLElement).style.visibility = "visible";
    });
    const visibleBefore = await Promise.all(
      (await controls.all()).map((button) => button.isVisible()),
    );
    await frame.locator(".handle").hover();
    await frame.locator(".handle").click();
    await expect(frame).toHaveAttribute("open", "");
    await expect(header).toHaveCSS("display", "none");
    await expect(indicator).toBeHidden();
    for (const button of await controls.all())
      await expect(button).toBeHidden();
    const arrows = camera.locator(".carousel-navigation");
    for (const arrow of await arrows.all()) {
      await expect(arrow).toHaveCSS("display", "none");
      await expect(arrow).toHaveAttribute("inert", "");
      await expect(arrow).toHaveAttribute("aria-hidden", "true");
    }
    // Hovering the uncovered video cannot revive navigation over the rail.
    await camera.locator(".viewport").first().hover({ force: true });
    for (const arrow of await arrows.all()) await expect(arrow).toBeHidden();
    await frame.locator(".handle").click();
    await camera.locator(".viewport").first().hover({ force: true });
    await expect(header).toHaveCSS("display", "grid");
    await expect(indicator).toBeVisible();
    await expect
      .poll(() =>
        controls
          .all()
          .then((buttons) =>
            Promise.all(buttons.map((button) => button.isVisible())),
          ),
      )
      .toEqual(visibleBefore);
    for (const arrow of await arrows.all()) {
      await expect(arrow).not.toHaveAttribute("hidden", "");
      await expect(arrow).not.toHaveAttribute("inert", "");
    }
  });
}
