import { expect, test, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

async function stage(page: Page, value: "full" | "camera_only") {
  await page.locator("camera-optics-card").evaluate((element, stage_type) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      stage_type,
      card_height_mode: "auto",
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
  }, value);
  if (value === "camera_only") {
    const frame = page.locator("wzc-carousel-frame");
    await expect(frame).toBeVisible();
    if (
      !(await frame.evaluate(
        (element) => (element as HTMLElement & { open: boolean }).open,
      ))
    ) {
      await page.locator("wzc-camera .viewport").first().hover({ force: true });
      await frame.locator(".handle").click();
    }
  }
  await expect(page.locator("wzc-reviews .tile-player").first()).toBeVisible();
  return page.locator("wzc-activity-filter");
}
for (const width of [390, 1100]) {
  test(`filters keep facets, checked state, highlight and results across repeated Stage switches at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1100 });
    await installRecordings(page, {
      dark: false,
      cameraOnly: true,
      mixedReviews: true,
    });
    let filter = await stage(page, "camera_only");
    await filter.locator(".filter-trigger").click();
    await expect(
      filter.getByRole("checkbox", { name: "car", exact: true }),
    ).toBeVisible();
    await filter.getByText("car", { exact: true }).click();
    await filter.getByRole("button", { name: "Close", exact: true }).click();
    await expect(filter.locator(".filter-trigger")).toHaveClass(/selected/);
    await expect(page.locator("wzc-reviews .tile-player")).toHaveCount(1);
    for (const destination of [
      "full",
      "camera_only",
      "full",
      "camera_only",
      "full",
    ] as const) {
      filter = await stage(page, destination);
      await expect(filter.locator(".filter-trigger")).toHaveClass(/selected/);
      await filter.locator(".filter-trigger").click();
      await expect(
        filter.getByRole("checkbox", { name: "car", exact: true }),
      ).toBeChecked();
      await expect(
        filter.getByRole("checkbox", { name: "person", exact: true }),
      ).toBeVisible();
      await expect(
        filter.getByRole("checkbox", { name: "Porch", exact: true }),
      ).toBeVisible();
      await expect(
        filter.getByRole("checkbox", { name: "Driveway", exact: true }),
      ).toBeVisible();
      await expect(page.locator("wzc-reviews .tile-player")).toHaveCount(1);
      if (destination === "camera_only") {
        await filter
          .getByRole("button", { name: "Close", exact: true })
          .click();
        const frame = page.locator("wzc-carousel-frame");
        await frame.locator(".handle").click();
        await page
          .locator("wzc-camera .viewport")
          .first()
          .hover({ force: true });
        await frame.locator(".handle").click();
      } else await page.keyboard.press("Escape");
    }
    await filter.locator(".filter-trigger").click();
    await filter.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(
      filter.getByRole("checkbox", { name: "car", exact: true }),
    ).not.toBeChecked();
    await expect(filter.locator(".filter-trigger")).not.toHaveClass(/selected/);
    await expect(page.locator("wzc-reviews .tile-player")).toHaveCount(2);
  });
}
