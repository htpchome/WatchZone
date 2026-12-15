import { expect, test, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

async function configure(
  page: Page,
  recent_alerts: "active" | "all",
  padding: boolean,
  highlight = "both",
) {
  await page.locator("camera-optics-card").evaluate(
    (element, settings) => {
      (element as HTMLElement & { setConfig(value: unknown): void }).setConfig({
        type: "custom:camera-optics-card",
        stage_type: "camera_only",
        card_height_mode: "auto",
        card_height_mode_phone: "auto",
        outer_padding: settings.padding,
        outer_padding_phone: settings.padding,
        view_timelapse_on_thumbnail_hover: false,
        camera_only: {
          activity_carousel: "outside",
          recent_alerts: settings.recent_alerts,
          recent_alert_highlight: settings.highlight,
        },
        cameras: [
          { entity_id: "camera.front", title: "Front porch" },
          { entity_id: "camera.back", title: "Back porch" },
        ],
      });
    },
    { recent_alerts, padding, highlight },
  );
}

for (const width of [390, 1100])
  for (const padding of [false, true]) {
    test(`recent alert images stay outside the card and retain height across scope changes at ${width}px, padding=${padding}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1000 });
      await installRecordings(page, {
        dark: false,
        cameraOnly: true,
        reviewCount: 24,
        previewUrl: "/recent-preview.gif",
      });
      const card = page.locator("camera-optics-card");
      const strip = card.locator(
        'wzc-reviews[presentation="recent-thumbnails"]',
      );
      for (const scope of ["active", "all", "active", "all"] as const) {
        await configure(page, scope, padding);
        await expect(strip.locator(".tile").first()).toBeVisible();
        await expect
          .poll(async () => (await strip.boundingBox())!.height)
          .toBe(104);
        const surface = (await card.locator("ha-card").boundingBox())!;
        const row = (await strip.boundingBox())!;
        expect(row.y).toBeGreaterThan(surface.y + surface.height);
        expect(
          await strip.evaluate(
            (element) =>
              element.getRootNode() instanceof ShadowRoot &&
              !(element.getRootNode() as ShadowRoot)
                .querySelector("ha-card")!
                .contains(element),
          ),
        ).toBe(true);
        await expect(
          strip.locator(".thumbnail-footer,.analysis-title,.duration"),
        ).toHaveCount(0);
        const boxes = await strip.locator(".tile").evaluateAll((tiles) =>
          tiles.map((tile) => {
            const box = tile.getBoundingClientRect();
            return { width: box.width, height: box.height, y: box.y };
          }),
        );
        expect(boxes.length).toBeGreaterThan(0);
        for (const box of boxes) {
          expect(box.height).toBe(104);
          expect(box.width).toBe(104);
          expect(Math.abs(box.y - row.y)).toBeLessThan(1);
        }
        await expect(
          strip.locator('img[src*="recent-preview.gif"]'),
        ).toHaveCount(0);
      }
      const next = strip.getByRole("button", {
        name: "Next page",
        exact: true,
      });
      await page.mouse.move(0, 0);
      await expect(next).toHaveCSS("opacity", "0");
      await expect(strip.locator(".recent-page").first()).toHaveCSS(
        "opacity",
        "0",
      );
      await strip
        .locator(".recent-strip")
        .hover({ position: { x: 10, y: 10 } });
      await expect(next).toHaveCSS("opacity", "1");
      await next.click();
      await expect
        .poll(() =>
          strip.locator(".scroller").evaluate((node) => node.scrollLeft),
        )
        .toBeGreaterThan(40);
      for (
        let pageIndex = 0;
        pageIndex < 24 && (await next.isEnabled());
        pageIndex++
      )
        await next.click();
      await expect(next).toBeDisabled();
      await expect(strip.locator('.tile[aria-posinset="24"]')).toBeInViewport();
      await expect
        .poll(async () => (await strip.boundingBox())!.height)
        .toBe(104);
      for (const highlight of ["alerts", "detections", "both"]) {
        await configure(page, "all", padding, highlight);
        await expect
          .poll(() =>
            strip
              .locator(".tile")
              .evaluateAll(
                (tiles, highlighted) =>
                  tiles.length > 0 &&
                  tiles.every(
                    (tile) =>
                      Boolean(tile.querySelector(".thumbnail-wrap.alert")) ===
                      highlighted,
                  ),
                highlight === "alerts" || highlight === "both",
              ),
          )
          .toBe(true);
      }
      const entities = await page.evaluate(() =>
        (
          window as unknown as {
            recordingFixtureCalls: Record<string, unknown>[];
          }
        ).recordingFixtureCalls
          .filter((call) => call.type === "camera_optics/reviews/list")
          .map((call) => call.entity_id),
      );
      expect(entities).toContain("camera.front");
      expect(entities).toContain("camera.back");
      const camera = await card.locator("wzc-camera").elementHandle();
      await card.evaluate((element) =>
        (
          element as HTMLElement & { setConfig(value: unknown): void }
        ).setConfig({
          type: "custom:camera-optics-card",
          stage_type: "camera_only",
          cameras: [
            { entity_id: "camera.front", title: "Front porch" },
            { entity_id: "camera.back", title: "Back porch" },
          ],
          camera_only: { recent_alerts: "none" },
        }),
      );
      await expect(strip).toHaveCount(0);
      expect(
        await card
          .locator("wzc-camera")
          .evaluate((element, original) => element === original, camera),
      ).toBe(true);
    });
  }

test("recent alerts use hover and long press for timelapse, with no automatic requests", async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 900 });
  let gifRequests = 0;
  await page.route("**/recent-preview.gif*", (route) => {
    gifRequests++;
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="blue"/></svg>',
    });
  });
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    reviewCount: 24,
    previewUrl: "/recent-preview.gif",
  });
  await expect(
    page.locator('wzc-reviews[presentation="recent-thumbnails"]'),
  ).toHaveCount(0);
  await configure(page, "all", true);
  const strip = page.locator('wzc-reviews[presentation="recent-thumbnails"]');
  await expect(strip.locator(".tile").first()).toBeVisible();
  expect(gifRequests).toBe(0);
  const target = strip.locator(".tile-player").first();
  await target.hover();
  await expect(strip.locator(".thumbnail-preview")).toBeVisible();
  await expect.poll(() => gifRequests).toBeGreaterThan(0);
  await page.mouse.move(0, 0);
  await expect(strip.locator(".thumbnail-preview")).toHaveCount(0);
  await target.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    element.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 37,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
        clientX: bounds.x + bounds.width / 2,
        clientY: bounds.y + bounds.height / 2,
      }),
    );
  });
  await expect(strip.locator(".thumbnail-preview")).toBeVisible();
  await target.evaluate((element) => {
    element.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 37,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
      }),
    );
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await expect(strip.locator(".thumbnail-preview")).toHaveCount(0);
  await expect(
    page.locator("wzc-review-media-dialog,wzc-recorded-video-viewer"),
  ).toHaveCount(0);
});

test("ordinary Reviews and exterior thumbnails have independent display policies", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 1000 });
  const frame = await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    reviewCount: 6,
    mixedReviews: true,
  });
  const select = async (review_display: string, recent_activity: string) => {
    await page.locator("camera-optics-card").evaluate(
      (element, settings) => {
        (
          element as HTMLElement & { setConfig(value: unknown): void }
        ).setConfig({
          type: "custom:camera-optics-card",
          stage_type: "camera_only",
          review_display: settings.review_display,
          camera_only: {
            recent_alerts: "active",
            recent_activity: settings.recent_activity,
          },
          cameras: [{ entity_id: "camera.front", title: "Front" }],
        });
      },
      { review_display, recent_activity },
    );
  };
  const strip = page.locator('wzc-reviews[presentation="recent-thumbnails"]');
  const ordinary = page.locator('wzc-reviews[presentation="thumbnail"]');
  await select("alerts", "detections");
  await page.locator("wzc-camera .viewport").first().hover({ force: true });
  await frame
    .getByRole("button", { name: "Open camera activity", exact: true })
    .click();
  await expect(ordinary.locator(".tile")).toHaveCount(5);
  await expect(strip.locator(".tile")).toHaveCount(1);
  await select("detections", "alerts");
  await expect(ordinary.locator(".tile")).toHaveCount(1);
  await expect(strip.locator(".tile")).toHaveCount(5);
  await select("both", "both");
  await expect(ordinary.locator(".tile")).toHaveCount(6);
  await expect(strip.locator(".tile")).toHaveCount(6);
});
