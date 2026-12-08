import { expect, test, type Page } from "@playwright/test";
import { installPreview } from "./preview-fixture";

async function updateLight(page: Page, state: "on" | "off", brightness = 128) {
  await page.locator("camera-optics-card").evaluate(
    (element, { state, brightness }) => {
      const card = element as HTMLElement & { hass: unknown };
      const preview = card.shadowRoot?.querySelector(
        "wzc-camera-preview",
      ) as HTMLElement & { hass: { states: Record<string, unknown> } };
      const hass = preview.hass;
      card.hass = {
        ...hass,
        states: {
          ...hass.states,
          "light.porch": {
            entity_id: "light.porch",
            state,
            attributes: { friendly_name: "Porch", brightness },
          },
        },
      };
    },
    { state, brightness },
  );
}

const serviceCalls = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { previewFixture: { serviceCalls: unknown[] } })
        .previewFixture.serviceCalls,
  );

for (const width of [390, 1100]) {
  test(`Preview lights share brightness, dimming and accessible input at ${width}px`, async ({
    page,
  }) => {
    await installPreview(page, width, width === 390);
    if (width === 1100)
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "14px";
      });
    const preview = page.locator("wzc-camera-preview");
    const tile = preview.locator('[data-entity-id="camera.preview_1"]');
    const light = tile.locator("wzc-light-controls");
    const button = light.locator(".light-button");
    await updateLight(page, "on");
    await expect(button).toHaveAttribute("data-light-level", "50");
    await expect(button).toHaveAccessibleName("Turn off Porch");
    const target = (await button.boundingBox())!;
    const disc = (await light.locator(".light-disc").boundingBox())!;
    const metadata = (await tile.locator(".metadata").boundingBox())!;
    expect(target.width).toBeCloseTo(36, 1);
    expect(target.height).toBeCloseTo(36, 1);
    expect(disc.width).toBeCloseTo(32, 1);
    expect(disc.height).toBeCloseTo(32, 1);
    expect(disc.x - target.x).toBeCloseTo(2, 1);
    expect(disc.y - target.y).toBeCloseTo(2, 1);
    expect(target.x + target.width - disc.x - disc.width).toBeCloseTo(2, 1);
    expect(target.y + target.height - disc.y - disc.height).toBeCloseTo(2, 1);
    expect(metadata.height).toBeCloseTo(36, 1);
    expect(target.y).toBeGreaterThanOrEqual(metadata.y - 1);
    expect(target.y + target.height).toBeLessThanOrEqual(
      metadata.y + metadata.height + 1,
    );
    await button.click();
    await expect
      .poll(() => serviceCalls(page))
      .toEqual([
        ["light", "turn_off", undefined, { entity_id: "light.porch" }],
      ]);
    await expect(button).toHaveAttribute("data-light-level", "0");
    await expect(preview).toBeVisible();
    await updateLight(page, "on", 128);
    await expect(button).toHaveAttribute("data-light-level", "50");
    await button.focus();
    await button.press("ArrowUp");
    const panel = light.getByRole("dialog", {
      name: "Brightness controls for Porch",
    });
    await expect(panel).toBeVisible();
    await expect
      .poll(() => panel.evaluate((element) => element.matches(":popover-open")))
      .toBe(true);
    const bounds = await panel.boundingBox();
    expect(bounds?.x).toBeGreaterThanOrEqual(15);
    expect((bounds?.x ?? 0) + (bounds?.width ?? 0)).toBeLessThanOrEqual(
      width - 15,
    );
    expect(bounds?.y).toBeGreaterThanOrEqual(15);
    expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeLessThanOrEqual(885);
    if (width === 390) {
      const picture = await tile.locator(".picture").boundingBox();
      expect(bounds?.height).toBeGreaterThan(picture?.height ?? 0);
    }
    const slider = panel.locator("ha-control-slider");
    const sliderValue = () =>
      slider.evaluate(
        (element) => (element as HTMLElement & { value: number }).value,
      );
    await updateLight(page, "on", 51);
    await expect.poll(sliderValue).toBe(20);
    await updateLight(page, "off", 255);
    await expect.poll(sliderValue).toBe(0);
    await expect(panel.locator(".power-button")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await updateLight(page, "on", 51);
    await expect.poll(sliderValue).toBe(20);
    await expect(panel.locator(".power-button")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(slider).toHaveAttribute("vertical", "");
    await expect(slider).toHaveAttribute("show-handle", "");
    await slider.evaluate((element) =>
      element.dispatchEvent(
        new CustomEvent("value-changed", { detail: { value: 72 } }),
      ),
    );
    await expect
      .poll(() => serviceCalls(page))
      .toEqual([
        ["light", "turn_off", undefined, { entity_id: "light.porch" }],
        [
          "light",
          "turn_on",
          { brightness_pct: 72 },
          { entity_id: "light.porch" },
        ],
      ]);
    await expect(button).toHaveAttribute("data-light-level", "72");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(button).toBeFocused();
    const box = await button.boundingBox();
    if (!box) throw new Error("Light control is missing");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(550);
    await page.mouse.up();
    await expect(panel).toBeVisible();
    expect((await serviceCalls(page)).length).toBe(2);
    await page.locator("body").dispatchEvent("pointerdown", {
      pointerId: 55,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
    });
    await expect(panel).toHaveCount(0);
    await expect(preview).toBeVisible();
    await page.locator("camera-optics-card").evaluate((element) => {
      const fixture = (
        window as unknown as {
          previewFixture: {
            config: Record<string, unknown> & {
              cameras: Record<string, unknown>[];
            };
          };
        }
      ).previewFixture;
      fixture.config = {
        ...fixture.config,
        cameras: fixture.config.cameras.map((camera) =>
          camera.entity_id === "camera.preview_8"
            ? { ...camera, lights: [{ entity_id: "light.porch" }] }
            : camera,
        ),
      };
      (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
        fixture.config,
      );
    });
    const last = preview.locator('[data-entity-id="camera.preview_8"]');
    await last.scrollIntoViewIfNeeded();
    const lastButton = last.locator(".light-button");
    await expect(lastButton).toBeInViewport();
    const finalMetadata = (await last.locator(".metadata").boundingBox())!;
    const finalControl = (await lastButton.boundingBox())!;
    expect(finalMetadata.height).toBeCloseTo(36, 1);
    expect(finalControl.y + finalControl.height).toBeLessThanOrEqual(
      finalMetadata.y + finalMetadata.height + 1,
    );
    expect(
      await last
        .locator(".metadata")
        .evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(1);
  });
}

test("Preview light failures revert fill, restore controls and show the shared error notice", async ({
  page,
}) => {
  await installPreview(page, 390, true);
  await updateLight(page, "on");
  const tile = page.locator(
    'wzc-camera-preview [data-entity-id="camera.preview_1"]',
  );
  const button = tile.locator(".light-button");
  await page.locator("wzc-camera-preview").evaluate((element) => {
    const preview = element as HTMLElement & {
      hass: { callService: () => Promise<never> };
    };
    preview.hass.callService = async () => {
      throw new Error("Service unavailable");
    };
  });
  await button.press("Enter");
  await expect(
    tile.locator("wzc-light-controls wzc-toast-region"),
  ).toContainText("Unable to control the light.");
  await expect(button).toBeEnabled();
  await expect(button).toHaveAttribute("data-light-level", "50");
  await expect(page.locator("wzc-camera-preview")).toBeVisible();
});
