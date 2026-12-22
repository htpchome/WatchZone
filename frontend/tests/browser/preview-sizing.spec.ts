import { expect, test, type Locator } from "@playwright/test";
import { installPreview } from "./preview-fixture";

async function geometry(preview: Locator) {
  return preview.locator(".tiles").evaluate((element) => {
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

async function resize(preview: Locator, width: number, columns: number) {
  await preview.evaluate((element, width) => {
    (element as HTMLElement).style.inlineSize = `${width}px`;
  }, width);
  await expect
    .poll(async () => (await preview.boundingBox())!.width)
    .toBe(width);
  await expect
    .poll(async () => (await geometry(preview)).columns)
    .toBe(columns);
  const value = await geometry(preview);
  expect(value.overflow).toBeLessThanOrEqual(1);
  expect(value.width / value.height).toBeCloseTo(16 / 9, 2);
  expect(value.left).toBeGreaterThanOrEqual(value.gridLeft - 1);
  expect(value.right).toBeLessThanOrEqual(value.gridRight + 1);
}

for (const phone of [false, true]) {
  test(`Preview applies independent configured starting columns (${phone ? "phone" : "PC and Tablet"})`, async ({
    page,
  }) => {
    await installPreview(page, 1600, phone, 900, {
      previewSettings: { grid_columns: 7, grid_columns_phone: 1 },
    });
    const preview = page.locator("wzc-camera-preview");
    await resize(preview, 1280, phone ? 1 : 7);
    await resize(preview, 768, phone ? 1 : 3);
    await resize(preview, 320, phone ? 1 : 2);
    await resize(preview, 1280, phone ? 1 : 7);
  });
}

for (const phone of [false, true])
  test(`Preview container boundaries determine defaults and controls independently of physical device (${phone ? "phone" : "standard"})`, async ({
    page,
  }) => {
    await installPreview(page, 1600, phone);
    const preview = page.locator("wzc-camera-preview");
    await preview.evaluate((element) => {
      Object.assign(window, {
        originalPreviewTiles: [
          ...element.shadowRoot!.querySelectorAll("[data-entity-id]"),
        ],
      });
    });
    for (const [width, columns] of [
      [320, 2],
      [480, 2],
      [481, phone ? 2 : 3],
      [768, phone ? 2 : 3],
      [769, phone ? 2 : 3],
      [1023, phone ? 2 : 3],
      [1024, phone ? 2 : 4],
      [1279, phone ? 2 : 4],
      [1280, phone ? 2 : 4],
      [1400, phone ? 2 : 4],
    ]) {
      await resize(preview, width, columns);
      if (width <= 480) {
        await expect(
          preview.getByRole("button", { name: "List view", exact: true }),
        ).toBeVisible();
        await expect(
          preview.getByRole("button", { name: /^(More|Fewer) columns$/ }),
        ).toHaveCount(0);
      } else {
        await expect(
          preview.getByRole("button", { name: /^(List|Grid) view$/ }),
        ).toHaveCount(0);
        await expect(
          preview.getByRole("button", { name: "Fewer columns", exact: true }),
        ).toBeEnabled();
        await expect(
          preview.getByRole("button", { name: "More columns", exact: true }),
        ).toHaveJSProperty("disabled", !phone && width < 1024);
      }
      expect(
        await preview.evaluate((element) => {
          const original = (
            window as unknown as { originalPreviewTiles: Element[] }
          ).originalPreviewTiles;
          const current = [
            ...element.shadowRoot!.querySelectorAll("[data-entity-id]"),
          ];
          return (
            original.length === current.length &&
            current.every((tile, index) => tile === original[index])
          );
        }),
      ).toBe(true);
    }
  });

for (const profile of [
  { width: 481, default: 3, max: 3 },
  { width: 768, default: 3, max: 3 },
  { width: 769, default: 3, max: 3 },
  { width: 1024, default: 4, max: 8 },
  { width: 1280, default: 4, max: 8 },
])
  test(`Preview column controls enforce one to ${profile.max} columns at container ${profile.width}px`, async ({
    page,
  }) => {
    await installPreview(page, 1600);
    const preview = page.locator("wzc-camera-preview");
    await resize(preview, profile.width, profile.default);
    const fewer = preview.getByRole("button", {
      name: "Fewer columns",
      exact: true,
    });
    const more = preview.getByRole("button", {
      name: "More columns",
      exact: true,
    });
    for (let count = profile.default; count > 1; count--) await fewer.click();
    await expect.poll(async () => (await geometry(preview)).columns).toBe(1);
    await expect(fewer).toBeDisabled();
    const disabled = await fewer.evaluate((element) => ({
      opacity: getComputedStyle(element).opacity,
      cursor: getComputedStyle(element).cursor,
    }));
    expect(Number(disabled.opacity)).toBeLessThan(1);
    expect(disabled.cursor).toBe("default");
    for (let count = 1; count < profile.max; count++) await more.click();
    await expect
      .poll(async () => (await geometry(preview)).columns)
      .toBe(profile.max);
    await expect(more).toBeDisabled();
    await expect(fewer).toBeEnabled();
    expect(
      Number(
        await more.evaluate((element) => getComputedStyle(element).opacity),
      ),
    ).toBeLessThan(1);
    expect((await geometry(preview)).overflow).toBeLessThanOrEqual(1);
    await fewer.click();
    await expect(more).toBeEnabled();
  });

test("Preview remembers manual columns separately for each width profile and clamps compact layout", async ({
  page,
}) => {
  await installPreview(page, 1600);
  const preview = page.locator("wzc-camera-preview");
  const more = preview.getByRole("button", {
    name: "More columns",
    exact: true,
  });
  await resize(preview, 1280, 4);
  await more.click();
  await resize(preview, 1024, 4);
  await more.click();
  await resize(preview, 481, 3);
  await preview.getByRole("button", { name: "Fewer columns" }).click();
  await resize(preview, 480, 2);
  await preview.getByRole("button", { name: "List view", exact: true }).click();
  await expect.poll(async () => (await geometry(preview)).columns).toBe(1);
  await resize(preview, 481, 2);
  await expect(more).toBeEnabled();
  await resize(preview, 1024, 5);
  await resize(preview, 1280, 5);
  await expect(more).toBeEnabled();
  await resize(preview, 480, 1);
  await preview.getByRole("button", { name: "Grid view", exact: true }).click();
  await expect.poll(async () => (await geometry(preview)).columns).toBe(2);
  const last = preview.locator("[data-entity-id]").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});
