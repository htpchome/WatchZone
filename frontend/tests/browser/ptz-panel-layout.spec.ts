import { expect, test } from "@playwright/test";

for (const platform of ["iOS", "Android"]) {
  test(`PTZ fits and scrolls through ${platform} Companion rotation`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform },
      });
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari"
            : "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant/2026.9",
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
    }, platform);
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.locator("camera-optics-card").evaluate((element) => {
      const card = element as HTMLElement & {
        setConfig(config: unknown): void;
        hass: unknown;
      };
      card.setConfig({
        type: "custom:camera-optics-card",
        card_height_mode: "fit_viewport",
        cameras: [{ entity_id: "camera.front", ptz_enabled: true }],
      });
      card.hass = {
        states: {
          "camera.front": {
            entity_id: "camera.front",
            state: "streaming",
            attributes: { friendly_name: "Front" },
          },
        },
        connection: { subscribeMessage: async () => () => undefined },
        hassUrl: (path: string) => path,
        callWS: async (message: { type: string; preset?: string }) => {
          if (message.type === "camera_optics/live/camera/ready")
            return { ready: false };
          if (message.type === "camera_optics/ptz/capability")
            return {
              supported: true,
              pan: true,
              tilt: true,
              zoom: false,
              focus: false,
              presets: [
                "Entrance One",
                "Entrance Two",
                "Entrance Three",
                "Entrance Four",
                "Entrance Five",
                "Entrance Six",
              ],
            };
          if (message.type === "camera_optics/ptz/preset")
            Object.assign(window, { recalledPreset: message.preset });
          if (message.type.endsWith("/list")) return { items: [] };
          return undefined;
        },
      };
    });
    await page.locator("wzc-ptz-panel-toggle button").click();
    const module = page.locator("wzc-ptz-panel");
    const component = module.locator("wzc-ptz[presentation='panel']");
    const pad = component.locator(".ptz-panel-directional");
    const viewport = component.locator(".ptz-panel-presentation");
    const presets = component.locator(".ptz-preset");
    await expect(presets).toHaveCount(6);
    const original = await component.elementHandle();
    const portrait = (await pad.boundingBox())!;
    expect((await presets.first().boundingBox())!.height).toBe(44);

    for (const size of [
      { width: 844, height: 390 },
      { width: 740, height: 360 },
    ]) {
      await page.setViewportSize(size);
      await expect(module).toHaveAttribute("short", "");
      await expect(page.locator(".stage-grid")).toHaveAttribute(
        "data-stage-presentation",
        "wide-short",
      );
      await expect(page.locator("camera-optics-card")).not.toHaveClass(
        /companion-rotation-settling/,
      );
      await expect
        .poll(async () => {
          const [dial, first, view] = await Promise.all([
            pad.boundingBox(),
            presets.first().boundingBox(),
            viewport.boundingBox(),
          ]);
          return (
            !!dial &&
            !!first &&
            !!view &&
            view.x + view.width <= size.width &&
            dial.x >= view.x &&
            dial.x + dial.width <= view.x + view.width &&
            dial.y >= view.y &&
            first.y + first.height <= view.y + view.height
          );
        })
        .toBe(true);
      const dial = (await pad.boundingBox())!;
      expect(dial.width).toBeLessThanOrEqual(272);
      expect(dial.width).toBeCloseTo(dial.height, 1);
      expect((await presets.first().boundingBox())!.height).toBe(32);
      await page.screenshot({
        path: test.info().outputPath(`ptz-${size.width}.png`),
      });
      await expect
        .poll(() =>
          viewport.evaluate(
            (element) => element.scrollHeight > element.clientHeight,
          ),
        )
        .toBe(true);
      await viewport.hover();
      await page.mouse.wheel(0, 600);
      await expect
        .poll(() => viewport.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0);
      await presets.last().click();
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { recalledPreset?: string }).recalledPreset,
          ),
        )
        .toBe("Entrance Six");
      await viewport.evaluate((element) => {
        element.scrollTop = 0;
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(module).not.toHaveAttribute("short", "");
      await expect(page.locator("camera-optics-card")).not.toHaveClass(
        /companion-rotation-settling/,
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(module).not.toHaveAttribute("short", "");
    await expect
      .poll(async () => (await pad.boundingBox())!.width)
      .toBeCloseTo(portrait.width, 1);
    expect(
      await component.evaluate(
        (element, original) => element === original,
        original,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}
