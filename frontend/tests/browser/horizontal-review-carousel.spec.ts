import { expect, test } from "@playwright/test";

test("Bottom Drawer paints loaded Reviews after paging beyond the virtual window and changing themes", async ({
  page,
}) => {
  await page.route("**/collection-thumbnail.svg*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="blue"/></svg>',
    }),
  );
  await page.goto("/");
  await page.evaluate(async () => {
    const frameSource = "/src/ui/carousel-frame.ts";
    const listSource = "/src/ui/activity-list/index.ts";
    const themeSource = "/src/styles/theme-tokens.ts";
    const [, , { themeTokens }] = await Promise.all([
      import(frameSource),
      import(listSource),
      import(themeSource),
    ]);
    const frame = Object.assign(document.createElement("wzc-carousel-frame"), {
      id: "review-carousel",
      open: true,
      placement: "bottom_drawer",
      previousLabel: "Previous page",
      nextLabel: "Next page",
    });
    frame.style.cssText =
      "position:fixed;inset:30px;inline-size:600px;block-size:350px;z-index:20;--secondary-background-color: rgb(239, 240, 241);--primary-text-color: rgb(34, 35, 36);";
    const list = Object.assign(document.createElement("wzc-activity-list"), {
      presentation: "thumbnail",
      listKey: "reviews.list",
      reviewTiles: true,
      items: Array.from({ length: 32 }, (_, index) => ({
        cameraLabel: "Porch",
        clipUrl: null,
        endTime: 1_800_000_000 - 600 * index + 5,
        id: `review-${index + 1}`,
        objectLabels: ["person"],
        playbackSources: [],
        playable: true,
        preferredTransport: "file",
        revision: "1",
        snapshotUrl: null,
        startTime: 1_800_000_000 - 600 * index,
        thumbnailUrl: `/collection-thumbnail.svg?id=${index + 1}`,
        zones: [],
      })),
    });
    frame.append(list);
    document.body.append(frame);
    const style = document.createElement("style");
    style.textContent = themeTokens.cssText;
    frame.shadowRoot!.append(style);
  });
  const frame = page.locator("#review-carousel");
  await expect(frame).toHaveAttribute("effective-placement", "bottom_drawer");
  const nextPage = frame.getByRole("button", { name: "Next page" });
  await expect(nextPage).toBeEnabled();
  const viewport = frame.locator(".scroller");
  await expect(viewport).toHaveAttribute(
    "data-carousel-orientation",
    "horizontal",
  );
  const initialTiles = viewport.locator(".tile");
  await expect
    .poll(async () => {
      const [first, second] = await Promise.all([
        initialTiles.nth(0).boundingBox(),
        initialTiles.nth(1).boundingBox(),
      ]);
      return Boolean(
        first &&
        second &&
        first.width >= 176 &&
        first.width === second.width &&
        Math.abs(first.y - second.y) < 1 &&
        Math.abs(second.x - first.x - first.width - 8) < 1,
      );
    })
    .toBe(true);
  const finalTile = viewport.locator('[data-activity-id="review-32"]');
  await expect(finalTile).toHaveCount(0);
  await viewport.dispatchEvent("keydown", { key: "End" });
  await expect(nextPage).toBeDisabled();
  const image = finalTile.locator("img.thumbnail");
  await expect(image).toHaveClass(/\bloaded\b/);
  await expect
    .poll(() =>
      image.evaluate((node) => {
        const image = node as HTMLImageElement;
        const viewport = image.closest(".scroller")!.getBoundingClientRect();
        const bounds = image.getBoundingClientRect();
        return (
          image.complete &&
          image.naturalWidth === 160 &&
          bounds.left >= viewport.left &&
          bounds.right <= viewport.right &&
          bounds.height > 95
        );
      }),
    )
    .toBe(true);
  await expect(finalTile).toHaveCSS("background-color", "rgb(239, 240, 241)");
  await expect(finalTile).toHaveCSS("color", "rgb(34, 35, 36)");
  const original = await image.elementHandle();
  await frame.evaluate((element) => {
    element.style.setProperty(
      "--secondary-background-color",
      "rgb(31, 32, 33)",
    );
    element.style.setProperty("--primary-text-color", "rgb(237, 238, 239)");
  });
  await expect(finalTile).toHaveCSS("background-color", "rgb(31, 32, 33)");
  await expect(finalTile).toHaveCSS("color", "rgb(237, 238, 239)");
  expect(
    await image.evaluate((current, initial) => current === initial, original),
  ).toBe(true);

  const screenshot = await image.screenshot();
  const pixel = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return Array.from(
      context.getImageData(
        Math.floor(image.width / 2),
        Math.floor(image.height / 2),
        1,
        1,
      ).data,
    );
  }, screenshot.toString("base64"));
  expect(pixel).toEqual([0, 0, 255, 255]);
});
