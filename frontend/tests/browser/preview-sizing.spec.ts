import { expect, test, type Locator } from "@playwright/test";
import { installPreview } from "./preview-fixture";

async function geometry(preview: Locator) {
  const grid = preview.locator(".tiles");
  return grid.evaluate((element) => {
    const tile = element.querySelector<HTMLElement>("[data-entity-id]")!;
    const picture = tile.shadowRoot!.querySelector<HTMLElement>(".picture")!;
    const rect = picture.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return {
      columns: getComputedStyle(element).gridTemplateColumns.split(" ").length,
      width: rect.width,
      height: rect.height,
      left: rect.left,
      right: rect.right,
      gridLeft: box.left,
      gridRight: box.right,
      overflow: element.scrollWidth - element.clientWidth,
    };
  });
}

test("standard Preview cycles larger 16:9 tiles through five sizes without replacing cameras", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  const grid = preview.locator(".tiles");
  const control = preview.locator("[data-preview-size-control]");
  await page.locator("camera-optics-card").evaluate((element) => {
    const fixture = (
      window as unknown as {
        previewFixture: { config: Record<string, unknown> };
      }
    ).previewFixture;
    fixture.config = { ...fixture.config, preview_page: { live: "always" } };
    (element as HTMLElement & { setConfig(value: unknown): void }).setConfig(
      fixture.config,
    );
    (
      window as unknown as { previewSizingTiles: Element[] }
    ).previewSizingTiles = [
      ...element
        .shadowRoot!.querySelector("wzc-camera-preview")!
        .shadowRoot!.querySelectorAll("[data-entity-id]"),
    ];
  });
  await expect(
    preview.locator('[data-entity-id="camera.preview_1"] video'),
  ).not.toHaveCount(0);
  const firstFactoryCount = () =>
    page.evaluate(
      () =>
        (
          window as unknown as { previewFixture: { created: string[] } }
        ).previewFixture.created.filter((id) => id === "camera.preview_1")
          .length,
    );
  const created = await firstFactoryCount();
  expect(created).toBeGreaterThan(0);
  const sizes = ["small", "medium", "large", "extra_large", "full", "small"];
  const labels = [
    "Small",
    "Medium",
    "Large",
    "Extra large",
    "Full width",
    "Small",
  ];
  const measurements: Awaited<ReturnType<typeof geometry>>[] = [];
  for (const [index, size] of sizes.entries()) {
    await expect(grid).toHaveAttribute("data-size", size);
    await expect(control).toHaveAttribute(
      "aria-label",
      `Preview size: ${labels[index]}. Switch to ${labels[(index + 1) % 5]}.`,
    );
    await expect(control).toHaveAttribute(
      "title",
      (await control.getAttribute("aria-label")) ?? "",
    );
    const value = await geometry(preview);
    expect(value.width / value.height).toBeCloseTo(16 / 9, 2);
    expect(value.overflow).toBeLessThanOrEqual(1);
    measurements.push(value);
    expect(
      await preview.evaluate((element) => {
        const current = [
          ...element.shadowRoot!.querySelectorAll("[data-entity-id]"),
        ];
        const original = (
          window as unknown as { previewSizingTiles: Element[] }
        ).previewSizingTiles;
        return (
          current.length === original.length &&
          current.every((tile, position) => tile === original[position])
        );
      }),
    ).toBe(true);
    expect(await firstFactoryCount()).toBe(created);
    if (index < sizes.length - 1) await control.click();
  }
  expect(measurements[0].columns).toBe(3);
  expect(measurements[1].columns).toBe(3);
  expect(measurements[1].width).toBeGreaterThan(measurements[0].width + 20);
  expect(measurements[2].columns).toBe(2);
  expect(measurements[3].columns).toBe(2);
  expect(measurements[3].width).toBeGreaterThan(measurements[2].width + 60);
  expect(measurements[4].columns).toBe(1);
  expect(measurements[4].width).toBeGreaterThan(measurements[3].width);
  expect(measurements[5].width).toBeCloseTo(measurements[0].width, 1);
  for (let step = 0; step < 4; step++) await control.click();
  const last = preview.locator("[data-entity-id]").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});

for (const width of [390, 844])
  test(`phone Preview retains only one/two full-width columns at ${width}px`, async ({
    page,
  }) => {
    await installPreview(page, width, true, width === 844 ? 390 : 900);
    const preview = page.locator("wzc-camera-preview");
    const control = preview.locator("[data-preview-size-control]");
    await expect(control).toHaveAccessibleName("List view");
    expect((await geometry(preview)).columns).toBe(2);
    await control.click();
    await expect(control).toHaveAccessibleName("Grid view");
    const full = await geometry(preview);
    expect(full.columns).toBe(1);
    expect(full.overflow).toBeLessThanOrEqual(1);
    await control.click();
    await expect(control).toHaveAccessibleName("List view");
    expect((await geometry(preview)).columns).toBe(2);
  });

test("standard sizing stays inside a narrow card at every size", async ({
  page,
}) => {
  await installPreview(page, 320);
  const preview = page.locator("wzc-camera-preview");
  const control = preview.locator("[data-preview-size-control]");
  for (let step = 0; step < 5; step++) {
    const value = await geometry(preview);
    expect(value.columns).toBe(1);
    expect(value.left).toBeGreaterThanOrEqual(value.gridLeft - 1);
    expect(value.right).toBeLessThanOrEqual(value.gridRight + 1);
    expect(value.overflow).toBeLessThanOrEqual(1);
    expect(value.width / value.height).toBeCloseTo(16 / 9, 2);
    await control.click();
  }
});
