import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

for (const phone of [false, true]) {
  test(`review preview floats above the unchanged thumbnail (${phone ? "phone" : "standard"})`, async ({
    page,
  }) => {
    await page.setViewportSize(
      phone ? { width: 390, height: 844 } : { width: 1100, height: 900 },
    );
    await page.route("**/review-overlay-preview.svg*", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#567"/></svg>',
      }),
    );
    await installRecordings(page, { dark: phone, phone });
    await page
      .getByRole("navigation", { name: "Activity modules", exact: true })
      .getByRole("button", { name: "Reviews", exact: true })
      .click();
    const list = page.locator("wzc-reviews wzc-activity-list");
    await expect(list.locator(".tile").first()).toBeVisible();
    await list.evaluate((element) => {
      const activity = element as HTMLElement & {
        items: Array<{ hoverPreviewUrl?: string }>;
      };
      activity.items = activity.items.map((item) => ({
        ...item,
        hoverPreviewUrl: "/review-overlay-preview.svg",
      }));
    });
    const tile = list.locator(".tile").first();
    const thumb = tile.locator(".thumbnail-wrap");
    await thumb.scrollIntoViewIfNeeded();
    const original = await thumb.locator("img").getAttribute("src");
    const bounds = (await thumb.boundingBox())!;
    await tile.hover({ position: { x: 10, y: 10 } });
    const preview = list.locator(".thumbnail-preview");
    await expect(preview).toBeVisible();
    await expect
      .poll(async () => {
        const popup = (await preview.boundingBox())!;
        return Math.abs(popup.width - bounds.width * 1.5);
      })
      .toBeLessThan(1);
    const popup = (await preview.boundingBox())!;
    expect(popup.x).toBeCloseTo(bounds.x, 0);
    expect(popup.y + popup.height).toBeLessThanOrEqual(bounds.y - 3);
    await expect(thumb.locator("img")).toHaveAttribute("src", original!);
    expect((await thumb.boundingBox())!.height).toBeCloseTo(bounds.height, 1);
    await page.mouse.move(0, 0);
    await expect(preview).toHaveCount(0);

    await tile.evaluate(async (element) => {
      const thumb = element
        .querySelector(".thumbnail-wrap")!
        .getBoundingClientRect();
      element.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          clientX: thumb.left + 10,
          clientY: thumb.top + 10,
          isPrimary: true,
          pointerId: 41,
          pointerType: "touch",
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 650));
    });
    await expect(preview).toBeVisible();
    await tile.evaluate((element) => {
      element.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          button: 0,
          isPrimary: true,
          pointerId: 41,
          pointerType: "touch",
        }),
      );
      element.querySelector<HTMLElement>(".tile-player")!.click();
    });
    await expect(preview).toHaveCount(0);
    await expect(
      page.locator("wzc-review-media-dialog dialog[open]"),
    ).toHaveCount(0);
  });
}
