import { expect, test, type Page } from "@playwright/test";
import type { CameraPreviewModule } from "../../src/stage/modules/camera-preview/preview";
import { installPreview } from "./preview-fixture";

async function updateLight(page: Page, state: "on" | "off", brightness = 128) {
  await page.locator("camera-optics-card").evaluate(
    (element, { state, brightness }) => {
      const card = element as HTMLElement & { hass: unknown };
      const preview = card.shadowRoot!.querySelector(
        "wzc-camera-preview",
      ) as HTMLElement & { hass: { states: Record<string, unknown> } };
      card.hass = {
        ...preview.hass,
        states: {
          ...preview.hass.states,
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
  test(`Preview opens the shared light panel without navigating at ${width}px`, async ({
    page,
  }) => {
    await installPreview(page, width, width === 390);
    const preview = page.locator("wzc-camera-preview");
    const tile = preview.locator('[data-entity-id="camera.preview_1"]');
    const lights = tile.locator("wzc-light-controls");
    const trigger = lights.locator(".light-trigger");
    await expect(trigger).toHaveCount(1);
    await updateLight(page, "on", 51);
    await expect(trigger).toHaveClass(/active/);
    const target = (await trigger.boundingBox())!;
    const metadata = (await tile.locator(".metadata").boundingBox())!;
    expect(target.height).toBeCloseTo(36, 1);
    expect(target.width).toBeCloseTo(36, 1);
    expect(metadata.height).toBeCloseTo(36, 1);
    expect(target.y + target.height).toBeLessThanOrEqual(
      metadata.y + metadata.height + 1,
    );
    await trigger.press("Enter");
    const panel = lights.getByRole("dialog", {
      name: "Linked light controls",
      exact: true,
    });
    await expect(panel).toBeVisible();
    expect(await serviceCalls(page)).toEqual([]);
    expect(await panel.evaluate((element) => element.matches(":modal"))).toBe(
      width === 390,
    );
    await expect(preview).toBeVisible();
    const slider = panel.locator("ha-control-slider");
    const value = () =>
      slider.evaluate(
        (element) => (element as HTMLElement & { value: number }).value,
      );
    await expect.poll(value).toBe(20);
    await updateLight(page, "off", 255);
    await expect.poll(value).toBe(0);
    await expect(panel.locator(".power-button")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await updateLight(page, "on", 51);
    await slider.evaluate((element) =>
      element.dispatchEvent(
        new CustomEvent("value-changed", { detail: { value: 65 } }),
      ),
    );
    await expect
      .poll(() => serviceCalls(page))
      .toEqual([
        [
          "light",
          "turn_on",
          { brightness_pct: 65 },
          { entity_id: "light.porch" },
        ],
      ]);
    await panel.locator(".power-button").click();
    await expect.poll(() => serviceCalls(page)).toHaveLength(2);
    expect((await serviceCalls(page))[1]).toEqual([
      "light",
      "turn_off",
      undefined,
      { entity_id: "light.porch" },
    ]);
    await expect(trigger).not.toHaveClass(/active/);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(preview).toBeVisible();
  });
}

test("Preview's final metadata launcher remains reachable and service errors restore state", async ({
  page,
}) => {
  await installPreview(page, 390, true);
  await updateLight(page, "on");
  const preview = page.locator("wzc-camera-preview");
  const tile = preview.locator('[data-entity-id="camera.preview_1"]');
  const lights = tile.locator("wzc-light-controls");
  await preview.evaluate((element) => {
    (
      element as HTMLElement & { hass: { callService: () => Promise<never> } }
    ).hass.callService = async () => {
      throw new Error("Service unavailable");
    };
  });
  await lights.locator(".light-trigger").click();
  const panel = lights.locator(".light-panel");
  await panel.locator(".power-button").click();
  await expect(panel.locator("wzc-toast-region")).toContainText(
    "Unable to control the light.",
  );
  await expect(lights.locator(".light-trigger")).toHaveClass(/active/);
  await expect(panel.locator(".power-button")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await preview.evaluate((element) => {
    const module = element as CameraPreviewModule;
    module.config = {
      ...module.config,
      cameras: module.config.cameras.map((camera) => ({
        ...camera,
        lights: [{ entity_id: "light.porch" }],
      })),
    };
  });
  const last = preview.locator('[data-entity-id="camera.preview_8"]');
  await last.scrollIntoViewIfNeeded();
  const lastButton = last.locator(".light-trigger");
  await expect(lastButton).toBeInViewport();
  expect(
    await last
      .locator(".metadata")
      .evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBeLessThanOrEqual(1);
});
