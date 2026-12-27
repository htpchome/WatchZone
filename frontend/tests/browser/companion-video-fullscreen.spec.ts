import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

test.use({ hasTouch: true });

for (const platform of ["iOS", "Android"] as const) {
  test(`Companion video stays expanded through rotation on ${platform}`, async ({
    page,
  }) => {
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant"
            : "Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36 Mobile Home Assistant/2026.9",
      });
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: undefined,
      });
    }, platform);
    await installPreview(page, 390, false, 844, {
      realMedia: true,
      liveMediaFixture: "live-presentation-4x3.mp4",
      stageFlow: {
        default: ["default-stage"],
        phone: ["default-mobile-stage"],
      },
    });
    await page.getByRole("button", { name: /later cameras/ }).click();
    await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
    const player = page.locator(".swiper-slide-active wzc-camera-live");
    const viewport = player.locator(".viewport");
    const video = player.locator(".fallback-host:not(.candidate) video");
    await expect
      .poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth))
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await viewport.boundingBox())?.x)
      .toBeCloseTo(8, 0);
    const original = await viewport.boundingBox();
    const originalVideo = await video.elementHandle();
    const surface = player.locator(".media-surface");
    const matrix = () =>
      surface.evaluate((el) => {
        const transform = new DOMMatrix(getComputedStyle(el).transform);
        return { scale: transform.a, panX: transform.e };
      });
    const toggle = player.locator(".video-expand");
    await expect(toggle).toBeAttached();
    await expect(toggle).toBeHidden();
    await viewport.tap({ position: { x: 100, y: 80 } });
    await expect(toggle).toBeVisible();
    await toggle.tap();
    await expect
      .poll(() => viewport.boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
    await expect
      .poll(async () => (await matrix()).scale)
      .toBeCloseTo(844 / (390 * 0.75), 2);
    await page.mouse.move(150, 330);
    await page.mouse.down();
    await page.mouse.move(235, 330, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await matrix()).panX).toBeGreaterThan(30);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect
      .poll(() => viewport.boundingBox())
      .toEqual({ x: 0, y: 0, width: 844, height: 390 });
    await expect.poll(matrix).toEqual({ scale: 1, panX: 0 });
    await viewport.press("+");
    await expect.poll(async () => (await matrix()).scale).toBeGreaterThan(1);
    await viewport.press("0");
    await expect.poll(matrix).toEqual({ scale: 1, panX: 0 });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => viewport.boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
    await toggle.tap();
    await expect.poll(() => viewport.boundingBox()).toEqual(original);
    expect(
      await video.evaluate((el, before) => el === before, originalVideo),
    ).toBe(true);
  });
}
