import { expect, test, type Page } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import { MEDIA_OVERLAY_HIDE_DELAY_MS } from "../../src/ui/media-overlay/visibility.controller";

async function installLights(
  page: Page,
  size: { width: number; height: number },
  phone: boolean,
  count: number,
  dark: boolean,
) {
  await page.setViewportSize(size);
  if (phone)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform: "Android" },
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
    });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(
    async ({ count, dark, horizontal }) => {
      const lightPath = "/src/ui/light-controls/light-controls.ts";
      const tokenPath = "/src/styles/theme-tokens.ts";
      await import(lightPath);
      const { themeTokens } = await import(tokenPath);
      const host = document.createElement("div");
      host.id = "light-panel-fixture";
      host.style.cssText = `position:fixed;left:calc(50% - 24px);bottom:60px;width:48px;height:48px;overflow:hidden;container-type:inline-size;--primary-color:#039be5;--primary-background-color:${dark ? "#202020" : "#ffffff"};--primary-text-color:${dark ? "#ffffff" : "#202020"}`;
      const root = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = themeTokens.cssText;
      const lights = document.createElement(
        "wzc-light-controls",
      ) as HTMLElement & {
        lights: unknown;
        hass: unknown;
        horizontal: boolean;
      };
      lights.lights = [
        { entityId: "light.one" },
        ...(count === 2 ? [{ entityId: "light.two" }] : []),
      ];
      lights.horizontal = horizontal;
      const calls: unknown[] = [];
      lights.hass = {
        states: {
          "light.one": {
            entity_id: "light.one",
            state: "on",
            attributes: {
              friendly_name: "West entry and driveway flood light",
              brightness: 51,
            },
          },
          "light.two": {
            entity_id: "light.two",
            state: "off",
            attributes: { friendly_name: "Second light", brightness: 100 },
          },
        },
        callService: async (...args: unknown[]) => {
          calls.push(args);
        },
      };
      root.append(style, lights);
      const parent = document.createElement("dialog");
      parent.id = "light-panel-parent";
      parent.append(host);
      document.body.append(parent);
      parent.showModal();
      Object.assign(window, { lightPanelFixture: { calls, lights } });
    },
    { count, dark, horizontal: phone && size.width > size.height },
  );
  return page.locator("#light-panel-fixture wzc-light-controls");
}

for (const count of [1, 2]) {
  test(`${count} lights follow the shared below-first placement and flip as space changes`, async ({
    page,
  }) => {
    const lights = await installLights(
      page,
      { width: 1100, height: 900 },
      false,
      count,
      false,
    );
    await page.locator("#light-panel-fixture").evaluate((host) => {
      host.style.bottom = "auto";
      host.style.top = "420px";
    });
    const trigger = lights.locator(".light-trigger");
    await trigger.click();
    const panel = lights.locator(".light-panel");
    await expect(panel).toHaveAttribute("data-placement", "below");
    const original = await panel.elementHandle();
    const checkPosition = async (placement: "above" | "below") => {
      await expect(panel).toHaveAttribute("data-placement", placement);
      await expect
        .poll(async () => {
          const anchor = (await trigger.boundingBox())!;
          const box = (await panel.boundingBox())!;
          return Math.abs(
            placement === "below"
              ? box.y - anchor.y - anchor.height - 4
              : anchor.y - box.y - box.height - 4,
          );
        })
        .toBeLessThan(1);
      const anchor = (await trigger.boundingBox())!;
      const box = (await panel.boundingBox())!;
      expect(box.x + box.width).toBeCloseTo(anchor.x + anchor.width, 1);
      expect(box.y).toBeGreaterThanOrEqual(16);
      expect(box.y + box.height).toBeLessThanOrEqual(884);
    };
    await checkPosition("below");
    await page.locator("#light-panel-fixture").evaluate((host) => {
      host.style.top = "760px";
      window.dispatchEvent(new Event("resize"));
    });
    await checkPosition("above");
    await page.locator("#light-panel-fixture").evaluate((host) => {
      host.style.top = "420px";
      window.dispatchEvent(new Event("resize"));
    });
    await checkPosition("below");
    expect(
      await panel.evaluate(
        (element, original) => element === original,
        original,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { lightPanelFixture: { calls: unknown[] } })
            .lightPanelFixture.calls,
      ),
    ).toEqual([]);
    await panel.getByRole("button", { name: "Close", exact: true }).click();
    await expect(panel).toHaveCount(0);
  });
}

for (const format of [
  { width: 1100, height: 800, phone: false, dark: false },
  { width: 390, height: 844, phone: false, dark: true },
  { width: 390, height: 844, phone: true, dark: false },
  { width: 320, height: 568, phone: true, dark: false },
  { width: 844, height: 390, phone: true, dark: true },
]) {
  for (const count of [1, 2]) {
    test(`${count} light controls share one panel at ${format.width}x${format.height}, phone=${format.phone}`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const lights = await installLights(
        page,
        format,
        format.phone,
        count,
        format.dark,
      );
      for (const presentation of ["standard", "overlay", "metadata"]) {
        await lights.evaluate((element, presentation) => {
          (element as HTMLElement & { presentation: string }).presentation =
            presentation;
        }, presentation);
        const trigger = lights.locator(".light-trigger");
        await expect(trigger).toHaveCount(1);
        await expect(trigger).toHaveClass(/active/);
        if (presentation === "overlay") {
          const box = (await trigger.boundingBox())!;
          expect(box.width).toBe(30);
          expect(box.height).toBe(30);
          const surface = await trigger.evaluate((button) => {
            const probe = document.createElement("span");
            probe.style.background =
              "var(--wzc-media-overlay-hover-background)";
            button.append(probe);
            const colors = [
              getComputedStyle(button).backgroundColor,
              getComputedStyle(probe).backgroundColor,
            ];
            probe.remove();
            return colors;
          });
          expect(surface[0]).toBe(surface[1]);
        }
        await trigger.press("Enter");
        const panel = lights.getByRole("dialog", {
          name: "Linked light controls",
          exact: true,
        });
        await expect(panel).toBeVisible();
        await expect(panel.locator(".light-control")).toHaveCount(count);
        await expect(panel.locator(".power-button")).toHaveCount(count);
        expect(
          await panel.evaluate((element) => element.matches(":modal")),
        ).toBe(format.phone);
        if (format.phone)
          await expect
            .poll(async () => {
              const box = (await panel.boundingBox())!;
              return box.y + box.height;
            })
            .toBeCloseTo(format.height, 1);
        const bounds = (await panel.boundingBox())!;
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.y).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(format.width + 1);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(format.height + 1);
        if (format.phone) {
          expect(bounds.width).toBeCloseTo(format.width, 1);
          expect(bounds.y + bounds.height).toBeCloseTo(format.height, 1);
        }
        for (const [index, control] of (
          await panel.locator(".light-control").all()
        ).entries()) {
          const slider = control.locator("ha-control-slider");
          await expect(slider).toHaveAttribute("touch-action", "none");
          const box = (await slider.boundingBox())!;
          if (format.phone && format.width > format.height) {
            await expect(slider).not.toHaveAttribute("vertical");
            expect(box.height).toBe(70);
            expect(box.width).toBeGreaterThan(70);
          } else {
            await expect(slider).toHaveAttribute("vertical", "");
            expect(box.width).toBe(70);
            expect(box.height).toBe(160);
          }
          expect(
            await slider.evaluate(
              (element) => (element as HTMLElement & { value: number }).value,
            ),
          ).toBe(index ? 0 : 20);
          const name = control.locator(".light-name");
          await expect(name).toHaveCSS("white-space", "normal");
          expect(
            await name.evaluate(
              (element) => element.scrollWidth - element.clientWidth,
            ),
          ).toBeLessThanOrEqual(1);
          const power = (await control.locator(".power-button").boundingBox())!;
          expect(power.width).toBe(44);
          expect(power.height).toBe(44);
        }
        expect(
          await page.evaluate(
            () =>
              (window as unknown as { lightPanelFixture: { calls: unknown[] } })
                .lightPanelFixture.calls,
          ),
        ).toEqual([]);
        if (presentation === "metadata") await page.keyboard.press("Escape");
        else
          await panel
            .getByRole("button", { name: "Close", exact: true })
            .click();
        await expect(panel).toHaveCount(0);
        await expect(trigger).toBeFocused();
        expect(
          await page
            .locator("#light-panel-parent")
            .evaluate((element) => element.matches(":modal")),
        ).toBe(true);
      }
      expect(errors).toEqual([]);
    });
  }
}

test("touch opening does not toggle; each power and brightness control targets its own light", async ({
  browser,
}) => {
  const context = await browser.newContext({ hasTouch: true });
  try {
    const page = await context.newPage();
    const lights = await installLights(
      page,
      { width: 390, height: 844 },
      true,
      2,
      false,
    );
    const trigger = lights.locator(".light-trigger");
    await trigger.tap();
    const panel = lights.locator(".light-panel");
    await expect(panel).toBeVisible();
    const calls = () =>
      page.evaluate(
        () =>
          (window as unknown as { lightPanelFixture: { calls: unknown[] } })
            .lightPanelFixture.calls,
      );
    expect(await calls()).toEqual([]);
    await panel.locator(".power-button").first().tap();
    await expect(trigger).not.toHaveClass(/active/);
    const offColor = await trigger.evaluate(
      (element) => getComputedStyle(element).color,
    );
    await panel.locator(".power-button").nth(1).tap();
    await expect(trigger).toHaveClass(/active/);
    expect(
      await trigger.evaluate((element) => getComputedStyle(element).color),
    ).not.toBe(offColor);
    await panel
      .locator("ha-control-slider")
      .first()
      .evaluate((element) =>
        element.dispatchEvent(
          new CustomEvent("value-changed", { detail: { value: 35 } }),
        ),
      );
    expect(await calls()).toEqual([
      ["light", "turn_off", undefined, { entity_id: "light.one" }],
      ["light", "turn_on", undefined, { entity_id: "light.two" }],
      ["light", "turn_on", { brightness_pct: 35 }, { entity_id: "light.one" }],
    ]);
    await page.touchscreen.tap(10, 10);
    await expect(panel).toHaveCount(0);
    await trigger.tap();
    await expect(panel).toBeVisible();
    await expect
      .poll(async () => {
        const box = (await panel.boundingBox())!;
        return box.y + box.height;
      })
      .toBeCloseTo(844, 1);
    const handle = (await panel
      .locator(".wzc-bottom-sheet-handle")
      .boundingBox())!;
    await page.mouse.move(
      handle.x + handle.width / 2,
      handle.y + handle.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      handle.x + handle.width / 2,
      handle.y + handle.height / 2 + 180,
      { steps: 5 },
    );
    await page.mouse.up();
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
  } finally {
    await context.close();
  }
});

test("a phone sheet retains its controls and switches orientation through Companion rotation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant/2026.9",
    }),
  );
  await installPreview(page, 390, true, 844, { realMedia: true });
  await page
    .locator('wzc-camera-preview [data-entity-id="camera.preview_1"]')
    .getByRole("button", { name: "Camera 1", exact: true })
    .click();
  const card = page.locator("camera-optics-card");
  const lights = card.locator("wzc-light-control");
  await lights.locator(".light-trigger").click();
  const panel = lights.locator(".light-panel");
  await expect(panel).toBeVisible();
  const original = await panel.elementHandle();
  const slider = panel.locator("ha-control-slider");
  const originalSlider = await slider.elementHandle();
  for (const size of [
    { width: 844, height: 390 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await expect(card).not.toHaveClass(/companion-rotation-settling/);
    await expect(card.locator(".stage-grid")).toHaveAttribute(
      "data-stage-variant",
      size.width > size.height ? "default" : "phone",
    );
    expect(
      await panel.evaluate(
        (element, original) => element === original,
        original,
      ),
    ).toBe(true);
    expect(
      await slider.evaluate(
        (element, original) => element === original,
        originalSlider,
      ),
    ).toBe(true);
    if (size.width > size.height)
      await expect(slider).not.toHaveAttribute("vertical");
    else await expect(slider).toHaveAttribute("vertical", "");
    await panel.locator(".power-button").click();
    await expect(panel).toBeVisible();
    const bounds = (await panel.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeCloseTo(size.height, 1);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const width of [390, 1100]) {
  test(`an open light panel does not pin unrelated live controls at ${width}px`, async ({
    page,
  }) => {
    await installPreview(page, width, width === 390, 900);
    await page
      .locator('wzc-camera-preview [data-entity-id="camera.preview_1"]')
      .getByRole("button", { name: "Camera 1", exact: true })
      .click();
    const card = page.locator("camera-optics-card");
    const viewport = card
      .locator("wzc-camera .swiper-slide-active wzc-camera-live .viewport")
      .first();
    await viewport.hover();
    const mute = card
      .locator(
        'wzc-camera .swiper-slide-active wzc-camera-controls button[data-control="mute"]',
      )
      .first();
    await expect(mute).toBeVisible();
    const lights = card.locator("wzc-light-control");
    await lights.locator(".light-trigger").click();
    const panel = lights.locator(".light-panel");
    await expect(panel).toBeVisible();
    await page.mouse.move(0, 899);
    await expect(mute).toBeHidden({
      timeout: MEDIA_OVERLAY_HIDE_DELAY_MS + 1500,
    });
    await expect(panel).toBeVisible();
  });
}
