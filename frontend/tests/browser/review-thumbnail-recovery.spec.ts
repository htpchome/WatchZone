import { expect, test } from "@playwright/test";
import type { ActivityList } from "../../src/ui/activity-list";
import { installRecordings } from "./recording-history-fixture";

const source = "/transient-review.webp?authSig=unchanged-signature&v=active";
const valid =
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><path fill="green" d="M0 0h160v90H0z"/></svg>';

for (const cameraOnly of [false, true]) {
  test(`corrupt review thumbnails recover at the same URL without a refresh, cameraOnly=${cameraOnly}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    let requests = 0;
    const urls: string[] = [];
    await page.route("**/transient-review.webp?*", async (route) => {
      requests += 1;
      urls.push(route.request().url());
      await route.fulfill({
        body: requests < 3 ? "truncated image" : valid,
        contentType: requests < 3 ? "image/webp" : "image/svg+xml",
        headers: { "Cache-Control": "public, max-age=3600" },
      });
    });
    await page.addInitScript(() => {
      const original = window.fetch.bind(window);
      const attempts: RequestInit[] = [];
      Object.assign(window, { thumbnailRecoveryAttempts: attempts });
      window.fetch = (input, init) => {
        if (String(input).includes("/transient-review.webp"))
          attempts.push(init ?? {});
        return original(input, init);
      };
    });
    const frame = await installRecordings(page, {
      dark: false,
      cameraOnly,
      reviewCount: 1,
      reviewThumbnail: source,
    });
    if (cameraOnly) {
      await page.locator("wzc-camera .viewport").first().hover({ force: true });
      await frame.locator(".handle").click();
    } else {
      await page
        .getByRole("navigation", { name: "Activity modules", exact: true })
        .getByRole("button", { name: "Reviews", exact: true })
        .click();
    }
    const list = page.locator("wzc-reviews wzc-activity-list");
    const originalList = await list.elementHandle();
    await expect(list.locator(".tile")).toHaveCount(1);
    await expect(list.locator(".thumbnail")).toHaveCount(0);
    await expect(list.locator(".placeholder svg")).toBeVisible();
    await list.evaluate((element) => {
      const list = element as ActivityList;
      list.items = list.items.map((item) => ({
        ...item,
        revision: "metadata-only",
      }));
    });
    const image = list.locator("img.thumbnail.loaded");
    await expect(image).toBeVisible({ timeout: 12_000 });
    await expect(image).toHaveJSProperty("naturalWidth", 160);
    expect(requests).toBe(3);
    expect(
      urls.every(
        (url) => new URL(url).pathname + new URL(url).search === source,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(() =>
        (
          window as unknown as { thumbnailRecoveryAttempts: RequestInit[] }
        ).thumbnailRecoveryAttempts.map(({ cache }) => cache),
      ),
    ).toEqual(["reload", "reload"]);
    const retained = await image.elementHandle();
    await list.evaluate((element) => {
      const list = element as ActivityList;
      list.items = list.items.map((item) => ({
        ...item,
        revision: "completed",
        inProgress: false,
      }));
    });
    await expect(image).toBeVisible();
    expect(
      await image.evaluate((node, previous) => node === previous, retained),
    ).toBe(true);
    expect(
      await list.evaluate((node, previous) => node === previous, originalList),
    ).toBe(true);
    expect(requests).toBe(3);
  });
}

test("a decoded fallback remains visible until thumbnail recovery is ready", async ({
  page,
}) => {
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route("**/transient-review.webp?*", async (route) => {
    requests += 1;
    if (requests > 1) await pending;
    await route.fulfill({
      body: requests === 1 ? "broken" : valid,
      contentType: requests === 1 ? "image/webp" : "image/svg+xml",
    });
  });
  await page.setViewportSize({ width: 1100, height: 900 });
  await installRecordings(page, {
    dark: false,
    reviewCount: 1,
    reviewThumbnail: source,
    reviewSnapshot: "/history-thumbnail.svg",
  });
  await page
    .getByRole("navigation", { name: "Activity modules", exact: true })
    .getByRole("button", { name: "Reviews", exact: true })
    .click();
  const list = page.locator("wzc-reviews wzc-activity-list");
  const image = list.locator("img.thumbnail.loaded");
  await expect(image).toHaveAttribute("src", "/history-thumbnail.svg");
  await expect.poll(() => requests).toBe(2);
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("src", "/history-thumbnail.svg");
  release();
  await expect(image).toHaveAttribute("src", /^blob:/);
  await expect(image).toBeVisible();
  await expect(image).toHaveJSProperty("naturalWidth", 160);
});
