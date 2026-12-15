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

for (const placement of ["overlay", "side_drawer", "bottom_drawer"] as const) {
  test(`carousel ${placement} plays Review timelapses inside the thumbnail on hover and long press`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 880 });
    await page.route("**/review-once.gif", (route) =>
      route.fulfill({ body: animation, contentType: "image/gif" }),
    );
    const frame = await installRecordings(page, {
      cameraOnly: true,
      cameraOnlyCarousel: placement,
      dark: false,
      previewUrl: "/review-once.gif",
    });
    await page.locator("camera-optics-card").evaluate((card) => {
      Object.assign(card.style, { width: "660px", marginLeft: "390px" });
    });
    const stage = page.locator("wzc-camera .viewport").first();
    const opener = frame.getByRole("button", { name: "Open camera activity" });
    await expect(async () => {
      await page.mouse.move(0, 0);
      await stage.hover({ force: true });
      await expect(opener).toBeVisible({ timeout: 700 });
    }).toPass({ timeout: 5_000 });
    await opener.click();
    await expect(frame).toHaveAttribute("effective-placement", placement);
    await expect(frame.locator(".frame")).not.toHaveAttribute(
      "data-moving",
      "true",
    );

    const tile = frame.locator("wzc-reviews .tile").first();
    const thumb = tile.locator(".thumbnail-wrap");
    const still = thumb.locator(".thumbnail");
    const preview = thumb.locator("img.inline-preview");
    await expect(still).toHaveClass(/loaded/);
    const stillSource = await still.getAttribute("src");
    const size = await thumb.boundingBox();
    await thumb.hover({ force: true });
    await expect(preview).toHaveAttribute("src", /^blob:/);
    const hoverSource = await preview.getAttribute("src");
    await expect.poll(() => color(page, preview)).toBe("blue");
    expect(await preview.boundingBox()).toEqual(size);
    await expect(frame.locator(".thumbnail-preview")).toHaveCount(0);
    await expect(still).toHaveAttribute("src", stillSource!);

    await page.mouse.move(0, 0);
    await expect(preview).toHaveCount(0);
    await thumb.dispatchEvent("pointerdown", {
      isPrimary: true,
      button: 0,
      pointerId: 41,
      pointerType: "touch",
      clientX: size!.x + 10,
      clientY: size!.y + 10,
    });
    await expect(preview).toHaveAttribute("src", /^blob:/);
    expect(await preview.getAttribute("src")).not.toBe(hoverSource);
    await expect.poll(() => color(page, preview)).toBe("blue");
    await tile.evaluate((element) => {
      element.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          isPrimary: true,
          button: 0,
          pointerId: 41,
          pointerType: "touch",
        }),
      );
      element.querySelector<HTMLButtonElement>(".tile-player")?.click();
    });
    await expect(preview).toHaveCount(0);
    await expect(
      page.locator(
        "wzc-review-media-dialog dialog, wzc-recorded-media-bottom-drawer dialog",
      ),
    ).toHaveCount(0);

    await thumb.hover({ force: true });
    await expect(preview).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(preview).toHaveCount(0);
  });
}
