import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

test("empty Reviews stays visible during background refresh", async ({
  page,
}) => {
  await installRecordings(page, {
    dark: false,
    reviewCount: 0,
    reviewRequestDelayMs: 750,
  });
  await page
    .getByRole("navigation", { name: "Activity modules", exact: true })
    .getByRole("button", { name: "Reviews", exact: true })
    .click();
  const reviews = page.locator("wzc-reviews");
  const empty = reviews.getByText("No recent review activity for this camera.");
  const requests = () =>
    page.evaluate(
      () =>
        (
          window as Window & {
            recordingFixtureCalls?: Record<string, unknown>[];
          }
        ).recordingFixtureCalls?.filter(
          (call) =>
            call.type === "camera_optics/reviews/list" &&
            call.entity_id === "camera.front" &&
            call.summary_only === false,
        ).length ?? 0,
    );
  await expect(empty).toBeVisible();
  const initialRequests = await requests();
  await expect
    .poll(requests, { timeout: 8_000 })
    .toBeGreaterThan(initialRequests);
  expect(await empty.isVisible()).toBe(true);
  expect(await reviews.locator(".skeleton-list").count()).toBe(0);
});

for (const cameraOnly of [false, true]) {
  test(`Review display filters existing ${cameraOnly ? "carousel" : "Full Stage"} tiles`, async ({
    page,
  }) => {
    const frame = await installRecordings(page, {
      dark: false,
      cameraOnly,
      mixedReviews: true,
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

    const reviews = page.locator("wzc-reviews");
    const tiles = reviews.locator(".tile");
    await expect(tiles).toHaveCount(2);
    const original = await reviews.elementHandle();
    const card = page.locator("camera-optics-card");
    for (const [mode, classification] of [
      ["alerts", "alert"],
      ["detections", "detection"],
      ["both", undefined],
    ] as const) {
      await card.evaluate(
        (element, { mode, cameraOnly }) => {
          (
            element as HTMLElement & { setConfig(config: unknown): void }
          ).setConfig({
            type: "custom:camera-optics-card",
            stage_type: cameraOnly ? "camera_only" : "full",
            ...(cameraOnly ? { edge_to_edge_phone: false } : {}),
            review_display: mode,
            cameras: [
              { entity_id: "camera.front", title: "Front porch" },
              { entity_id: "camera.back", title: "Back porch" },
            ],
          });
        },
        { mode, cameraOnly },
      );
      await expect
        .poll(() =>
          page.evaluate(() => {
            const calls = (
              window as unknown as {
                recordingFixtureCalls: Record<string, unknown>[];
              }
            ).recordingFixtureCalls;
            return calls
              .filter(
                (call) =>
                  call.type === "camera_optics/reviews/list" &&
                  call.summary_only === false,
              )
              .at(-1)?.classification;
          }),
        )
        .toBe(classification);
      await expect(tiles).toHaveCount(classification ? 1 : 2);
      if (classification) {
        await expect(tiles.first()).toHaveAttribute(
          "data-activity-id",
          classification === "alert" ? "review-1" : "review-2",
        );
      }
      expect(
        await reviews.evaluate((element, prior) => element === prior, original),
      ).toBe(true);
    }
  });
}
