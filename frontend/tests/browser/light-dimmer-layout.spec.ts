import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import { MEDIA_OVERLAY_HIDE_DELAY_MS } from "../../src/ui/media-overlay/visibility.controller";

for (const size of [
  { width: 1100, height: 800 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  for (const dark of [false, true]) {
    test(`shared dimmer geometry and trigger anchoring at ${size.width}x${size.height} (${dark ? "dark" : "light"})`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.setViewportSize(size);
      await page.goto("/");
      await page.evaluate(async (dark) => {
        const lightsPath = "/src/ui/light-controls/light-controls.ts";
        const tokensPath = "/src/styles/theme-tokens.ts";
        await import(lightsPath);
        const { themeTokens } = await import(tokensPath);
        const host = document.createElement("div");
        host.id = "dimmer-fixture";
        host.style.cssText = `position:fixed;left:calc(50% - 60px);top:calc(100% - 80px);width:120px;height:48px;container-type:inline-size;overflow:hidden;--primary-background-color:${dark ? "#202020" : "#ffffff"};--primary-text-color:${dark ? "#ffffff" : "#202020"}`;
        const root = host.attachShadow({ mode: "open" });
        const style = document.createElement("style");
        style.textContent = themeTokens.cssText.replaceAll(":host", "#tokens");
        const wrapper = document.createElement("div");
        wrapper.id = "tokens";
        const lights = document.createElement(
          "wzc-light-controls",
        ) as HTMLElement & { lights: unknown; hass: unknown };
        lights.lights = [{ entityId: "light.one" }, { entityId: "light.two" }];
        lights.hass = {
          states: {
            "light.one": {
              entity_id: "light.one",
              state: "on",
              attributes: { friendly_name: "Porch Light", brightness: 51 },
            },
            "light.two": {
              entity_id: "light.two",
              state: "off",
              attributes: { friendly_name: "Second Light", brightness: 100 },
            },
          },
          callService: async () => undefined,
        };
        wrapper.append(lights);
        root.append(style, wrapper);
        const dialog = document.createElement("dialog");
        dialog.id = "dimmer-parent";
        dialog.append(host);
        document.body.append(dialog);
        dialog.showModal();
      }, dark);
      const lights = page.locator("#dimmer-fixture wzc-light-controls");
      const panel = lights.locator(".dimmer-panel");
      let geometry: number[] | undefined;
      const powerStates = new Map<number, unknown>();
      for (const presentation of ["standard", "overlay", "metadata"]) {
        await lights.evaluate((element, presentation) => {
          const control = element as HTMLElement & {
            presentation: string;
            hass: { states: Record<string, object> };
          };
          control.presentation = presentation;
          control.hass = {
            ...control.hass,
            states: Object.fromEntries(
              Object.entries(control.hass.states).map(([id, state]) => [
                id,
                { ...state },
              ]),
            ),
          };
        }, presentation);
        for (const index of [0, 1]) {
          const trigger = lights.locator(".light-button").nth(index);
          await trigger.press("ArrowUp");
          await expect(panel).toBeVisible();
          expect(
            await panel
              .locator("ha-control-slider")
              .evaluate(
                (element) => (element as HTMLElement & { value: number }).value,
              ),
          ).toBe(index === 0 ? 20 : 0);
          await expect
            .poll(() =>
              panel.evaluate((element) => element.matches(":popover-open")),
            )
            .toBe(true);
          await expect
            .poll(async () => {
              const button = (await trigger.boundingBox())!;
              const bounds = (await panel.boundingBox())!;
              return Math.abs(
                button.x + button.width / 2 - bounds.x - bounds.width / 2,
              );
            })
            .toBeLessThan(1);
          const bounds = (await panel.boundingBox())!;
          await expect(panel.locator("ha-control-slider")).toHaveAttribute(
            "tooltip-position",
            "top",
          );
          const slider = (await panel
            .locator("ha-control-slider")
            .boundingBox())!;
          const power = (await panel.locator(".power-button").boundingBox())!;
          expect(bounds.width).toBeCloseTo(74, 1);
          expect(slider.width).toBeCloseTo(56, 1);
          expect(slider.height).toBeCloseTo(160, 1);
          expect(power.width).toBeCloseTo(44, 1);
          expect(power.height).toBeCloseTo(44, 1);
          expect(power.y).toBeGreaterThan(slider.y + slider.height);
          expect(bounds.y).toBeGreaterThanOrEqual(15);
          expect(bounds.y + bounds.height).toBeLessThanOrEqual(
            size.height - 15,
          );
          const current = [
            bounds.width,
            bounds.height,
            slider.y - bounds.y,
            power.y - bounds.y,
          ];
          if (geometry)
            current.forEach((value, i) =>
              expect(value).toBeCloseTo(geometry![i], 1),
            );
          else geometry = current;
          const powerButton = panel.locator(".power-button");
          await powerButton.hover();
          const hover = await powerButton.evaluate((element) => {
            const style = getComputedStyle(element);
            return [style.color, style.backgroundColor];
          });
          await page.mouse.down();
          const active = await powerButton.evaluate((element) => {
            const style = getComputedStyle(element);
            return [style.color, style.backgroundColor];
          });
          await page.mouse.up();
          if (powerStates.has(index))
            expect({ hover, active }).toEqual(powerStates.get(index));
          else powerStates.set(index, { hover, active });
          await page.keyboard.press("Escape");
          await expect(panel).toHaveCount(0);
          await expect(trigger).toBeFocused();
          expect(
            await page
              .locator("#dimmer-parent")
              .evaluate((element) => element.matches(":modal")),
          ).toBe(true);
        }
      }
      // The popup follows the selected trigger on resize, including viewport clamping.
      const trigger = lights.locator(".light-button").first();
      await trigger.press("ArrowUp");
      await page.setViewportSize({ width: 320, height: 320 });
      await expect
        .poll(async () => {
          const button = (await trigger.boundingBox())!;
          const bounds = (await panel.boundingBox())!;
          return Math.abs(
            button.x + button.width / 2 - bounds.x - bounds.width / 2,
          );
        })
        .toBeLessThan(1);
      await page
        .locator("#dimmer-fixture")
        .evaluate((element) => ((element as HTMLElement).style.left = "0px"));
      await page.evaluate(() => window.dispatchEvent(new Event("resize")));
      await expect.poll(async () => (await panel.boundingBox())!.x).toBe(16);
      await page.locator("body").dispatchEvent("pointerdown");
      await expect(panel).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
}

test("open dimmer stays actionable through Companion Stage rotation", async ({
  page,
}) => {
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
  const trigger = lights.locator(".light-button").first();
  await expect(trigger).toBeVisible();
  await trigger.focus();
  await expect(trigger).toBeFocused();
  await trigger.press("ArrowUp");
  const panel = lights.locator(".dimmer-panel");
  await expect(panel).toBeVisible();
  const original = await panel.elementHandle();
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
    // A retained popup behind the promoted Stage cannot receive this click.
    await panel.locator(".power-button").click();
    await expect(panel).toBeVisible();
    const bounds = (await panel.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(15);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(size.height - 15);
    await expect(panel.locator("ha-control-slider")).toHaveCSS(
      "height",
      "160px",
    );
  }
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});

for (const width of [390, 1100]) {
  test(`open dimmer does not pin unrelated live overlays at ${width}px`, async ({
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
    const actions = card
      .locator(
        'wzc-camera .swiper-slide-active wzc-camera-controls button[data-control="mute"]',
      )
      .first();
    await expect(actions).toBeVisible();
    const lights = card.locator("wzc-light-control");
    const trigger = lights.locator(".light-button").first();
    await expect(trigger).toBeVisible();
    const bounds = (await trigger.boundingBox())!;
    await page.mouse.move(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    await page.mouse.down();
    await page.waitForTimeout(550);
    await page.mouse.up();
    const panel = lights.locator(".dimmer-panel");
    await expect(panel).toBeVisible();
    await page.mouse.move(0, 899);
    await expect(actions).toBeHidden({
      timeout: MEDIA_OVERLAY_HIDE_DELAY_MS + 1500,
    });
    await expect(panel).toBeVisible();
    await expect(panel.locator("ha-control-slider")).toBeEnabled();
  });
}
