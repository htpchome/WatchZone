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

test("standard Preview steps through one to five columns without replacing cameras", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  const fewer = preview.getByRole("button", {
    name: "Fewer columns",
    exact: true,
  });
  const more = preview.getByRole("button", {
    name: "More columns",
    exact: true,
  });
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
  const counts = [3, 4, 5, 4, 3, 2, 1, 2, 3];
  const measurements: Awaited<ReturnType<typeof geometry>>[] = [];
  for (const [index, count] of counts.entries()) {
    await expect(fewer).toHaveAttribute("title", "Fewer columns");
    await expect(more).toHaveAttribute("title", "More columns");
    await expect(fewer).toBeEnabled({ enabled: count > 1 });
    await expect(more).toBeEnabled({ enabled: count < 5 });
    const value = await geometry(preview);
    expect(value.width / value.height).toBeCloseTo(16 / 9, 2);
    expect(value.overflow).toBeLessThanOrEqual(1);
    expect(value.columns).toBe(count);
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
    if (index < counts.length - 1)
      await (counts[index + 1] > count ? more : fewer).click();
  }
  expect(measurements[2].width).toBeLessThan(measurements[0].width);
  expect(measurements[6].width).toBeGreaterThan(measurements[0].width);
  expect(measurements[8].width).toBeCloseTo(measurements[0].width, 1);
  await fewer.click();
  await fewer.click();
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
    const control = preview.getByRole("button", { name: /^(List|Grid) view$/ });
    await expect(
      preview.getByRole("button", { name: /^(More|Fewer) columns$/ }),
    ).toHaveCount(0);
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

test("standard column choices stay inside a narrow card", async ({ page }) => {
  await installPreview(page, 320);
  const preview = page.locator("wzc-camera-preview");
  const fewer = preview.getByRole("button", {
    name: "Fewer columns",
    exact: true,
  });
  const more = preview.getByRole("button", {
    name: "More columns",
    exact: true,
  });
  await fewer.click();
  await fewer.click();
  for (let count = 1; count <= 5; count++) {
    const value = await geometry(preview);
    expect(value.columns).toBe(count);
    expect(value.left).toBeGreaterThanOrEqual(value.gridLeft - 1);
    expect(value.right).toBeLessThanOrEqual(value.gridRight + 1);
    expect(value.overflow).toBeLessThanOrEqual(1);
    expect(value.width / value.height).toBeCloseTo(16 / 9, 2);
    if (count < 5) await more.click();
  }
});
