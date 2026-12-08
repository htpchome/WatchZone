import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

for (const platform of ["iOS", "Android"] as const) {
  test(`open drawer stays above the Stage in every ${platform} rotation frame`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari"
            : "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant/2026.9",
      });
    }, platform);
    const recordings = await installRecordings(page, {
      dark: false,
      phone: true,
      phonePlatform: platform,
    });
    await recordings
      .getByRole("button", { name: /^Play / })
      .first()
      .click();
    const drawer = page.locator("wzc-recorded-media-bottom-drawer");
    await expect(drawer.locator("dialog")).toBeVisible();
    await expect
      .poll(() =>
        drawer.locator("dialog").evaluate((e) => {
          const transform = getComputedStyle(e).transform;
          return transform === "none"
            ? 0
            : new DOMMatrixReadOnly(transform).m42;
        }),
      )
      .toBe(0);
    await drawer.evaluate((element) => {
      const frames: Array<{
        portrait: boolean;
        pending: boolean;
        reachable: boolean;
      }> = [];
      let running = true;
      const card = document.querySelector("camera-optics-card")!;
      const sample = () => {
        const close = element.shadowRoot!.querySelector<HTMLElement>(".close")!;
        const bounds = close.getBoundingClientRect();
        const hit = element.shadowRoot!.elementFromPoint(
          bounds.x + bounds.width / 2,
          bounds.y + bounds.height / 2,
        );
        frames.push({
          portrait: innerWidth <= innerHeight,
          pending: card.classList.contains("companion-rotation-settling"),
          reachable: !!hit && (hit === close || close.contains(hit)),
        });
        if (running) requestAnimationFrame(() => setTimeout(sample, 0));
      };
      Object.assign(window, {
        drawerRotationFrames: frames,
        stopDrawerFrames: () => {
          running = false;
        },
      });
      requestAnimationFrame(() => setTimeout(sample, 0));
    });
    const card = page.locator("camera-optics-card");
    for (const size of [
      { width: 844, height: 390 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      await expect(card.locator(".stage-grid")).toHaveAttribute(
        "data-stage-variant",
        size.width > size.height ? "default" : "phone",
      );
      await expect(card).not.toHaveClass(/companion-rotation-settling/);
    }
    const frames = await page.evaluate(() => {
      const state = window as unknown as {
        drawerRotationFrames: Array<{
          portrait: boolean;
          pending: boolean;
          reachable: boolean;
        }>;
        stopDrawerFrames(): void;
      };
      state.stopDrawerFrames();
      return state.drawerRotationFrames;
    });
    expect(frames.some((frame) => frame.pending && !frame.portrait)).toBe(true);
    expect(frames.some((frame) => frame.pending && frame.portrait)).toBe(true);
    expect(
      frames.every((frame) => frame.reachable),
      JSON.stringify(frames),
    ).toBe(true);
    await drawer.locator(".close").click();
    await expect(drawer).toHaveCount(0);
  });
}
