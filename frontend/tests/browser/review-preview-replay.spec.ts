import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

const animation = readFileSync(
  new URL("./fixtures/review-once.gif", import.meta.url),
);

async function color(page: Page, image: Locator): Promise<string> {
  const clip = (await image.boundingBox())!;
  const screenshot = (await page.screenshot({ clip })).toString("base64");
  return page.evaluate(async (bytes) => {
    const image = new Image();
    image.src = `data:image/png;base64,${bytes}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0, 1, 1);
    const [r, , b] = context.getImageData(0, 0, 1, 1).data;
    return r > b + 100 ? "red" : b > r + 100 ? "blue" : "other";
  }, screenshot);
}

test("hover and long press restart a completed review timelapse every time", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.route("**/review-once.gif", (route) =>
    route.fulfill({
      body: animation,
      contentType: "image/gif",
      headers: { "Cache-Control": "public, max-age=3600" },
    }),
  );
  await installRecordings(page, {
    dark: false,
    previewUrl: "/review-once.gif",
  });
  await page
    .getByRole("navigation", { name: "Activity modules", exact: true })
    .getByRole("button", { name: "Reviews", exact: true })
    .click();
  const list = page.locator("wzc-reviews wzc-activity-list");
  await expect(list.locator(".tile").first()).toBeVisible();
  const tile = list.locator(".tile").first();
  const thumb = tile.locator(".thumbnail-wrap");
  await thumb.scrollIntoViewIfNeeded();
  for (const touch of [false, true]) {
    for (let iteration = 0; iteration < 3; iteration += 1) {
      if (touch)
        await thumb.dispatchEvent("pointerdown", {
          bubbles: true,
          button: 0,
          isPrimary: true,
          pointerId: iteration + 1,
          pointerType: "touch",
          ...(await thumb.evaluate((e) => {
            const b = e.getBoundingClientRect();
            return { clientX: b.x + 10, clientY: b.y + 10 };
          })),
        });
      else await tile.hover({ position: { x: 10, y: 10 } });
      const preview = list.locator(".thumbnail-preview img");
      await page.waitForFunction(() => {
        const card = document.querySelector("camera-optics-card")!;
        const reviews = card.shadowRoot!.querySelector("wzc-reviews")!;
        const list = reviews.shadowRoot!.querySelector("wzc-activity-list")!;
        const image = list.shadowRoot!.querySelector<HTMLImageElement>(
          ".thumbnail-preview img",
        );
        return image?.complete && image.naturalWidth === 160;
      });
      await expect
        .poll(() => color(page, preview), {
          message: `open ${iteration + 1} starts from the first frame`,
          timeout: 1000,
          intervals: [50],
        })
        .toBe("red");
      await expect.poll(() => color(page, preview)).toBe("blue");
      // Let the GIF's finite repeat finish before dismissing and reopening it.
      await page.waitForTimeout(3000);
      await expect.poll(() => color(page, preview)).toBe("blue");
      if (touch)
        await thumb.dispatchEvent("pointerup", {
          bubbles: true,
          button: 0,
          isPrimary: true,
          pointerId: iteration + 1,
          pointerType: "touch",
        });
      else await page.mouse.move(0, 0);
      await expect(preview).toHaveCount(0);
    }
  }
});
