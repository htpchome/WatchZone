import { expect, test, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

const cameraOn = (page: Page) => page.locator("wzc-camera");
const reviewThumbnails = (page: Page) =>
  page.locator("wzc-reviews img.thumbnail");

async function placeCameraCard(page: Page, width: number, left: number) {
  await page.locator("camera-optics-card").evaluate(
    (card, { width, left }) => {
      Object.assign(card.style, {
        width: `${width}px`,
        marginLeft: `${left}px`,
      });
    },
    { width, left },
  );
}

async function revealCameraControls(page: Page) {
  await cameraOn(page).locator(".viewport").first().hover({ force: true });
}

test("None removes the Camera Only carousel and its Review requests", async ({
  page,
}) => {
  await installRecordings(page, {
    cameraOnly: true,
    cameraOnlyCarousel: "none",
    dark: false,
  });
  await expect(cameraOn(page)).toBeVisible();
  await expect(page.locator("wzc-carousel-frame, wzc-reviews")).toHaveCount(0);
  const reviewCalls = await page.evaluate(() =>
    (
      window as unknown as {
        recordingFixtureCalls: { type: string; summary_only?: boolean }[];
      }
    ).recordingFixtureCalls.filter(
      ({ type, summary_only }) =>
        type === "camera_optics/reviews/dates" ||
        (type === "camera_optics/reviews/list" && summary_only === false),
    ),
  );
  expect(reviewCalls).toEqual([]);
});

test("Side Drawer uses the camera opener and retains painted thumbnails when it falls back to Overlay", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  const frame = await installRecordings(page, {
    cameraOnly: true,
    cameraOnlyCarousel: "side_drawer",
    dark: false,
    reviewCount: 8,
  });
  await placeCameraCard(page, 600, 320);
  const panel = frame.locator(".panel");
  const surface = frame.locator(".drawer-surface");
  await revealCameraControls(page);
  const opener = frame.getByRole("button", { name: "Open camera activity" });
  const openerBefore = await opener.boundingBox();
  expect(openerBefore).toBeTruthy();
  await opener.click();

  await expect(frame).toHaveAttribute("effective-placement", "side_drawer");
  await expect
    .poll(async () => {
      const camera = (await cameraOn(page).boundingBox())!;
      const drawer = (await surface.boundingBox())!;
      return Math.abs(drawer.x + drawer.width - camera.x);
    })
    .toBeLessThan(2);
  await expect(cameraOn(page).locator(".overlay-top")).not.toHaveAttribute(
    "inert",
    "",
  );
  await expect(reviewThumbnails(page).first()).toHaveClass(/loaded/);
  const firstThumbnail = await reviewThumbnails(page).first().elementHandle();
  const sideBackground = await surface.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );

  await placeCameraCard(page, 604, 8);
  await expect(frame).toHaveAttribute("effective-placement", "overlay");
  await expect(cameraOn(page).locator(".overlay-top")).toHaveAttribute(
    "inert",
    "",
  );
  await expect
    .poll(async () => (await panel.boundingBox())!.x)
    .toBeCloseTo((await cameraOn(page).boundingBox())!.x);
  await expect
    .poll(() =>
      panel.evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    .not.toBe(sideBackground);
  await expect(reviewThumbnails(page).first()).toHaveClass(/loaded/);
  expect(
    await reviewThumbnails(page)
      .first()
      .evaluate(
        (img, original) =>
          img === original && (img as HTMLImageElement).naturalWidth > 0,
        firstThumbnail,
      ),
  ).toBe(true);

  await placeCameraCard(page, 600, 320);
  await expect(frame).toHaveAttribute("effective-placement", "side_drawer");
  await expect(cameraOn(page).locator(".overlay-top")).not.toHaveAttribute(
    "inert",
    "",
  );
  await frame
    .getByRole("tab", { name: "Reviews", exact: true })
    .press("Escape");
  await expect(panel).toBeHidden();
});

test("Bottom Drawer places its categories and tools above horizontal thumbnails", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  const frame = await installRecordings(page, {
    cameraOnly: true,
    cameraOnlyCarousel: "bottom_drawer",
    dark: true,
    reviewCount: 16,
    hourCount: 16,
    exportLibrary: true,
  });
  await placeCameraCard(page, 580, 200);
  await revealCameraControls(page);
  await frame.getByRole("button", { name: "Open camera activity" }).click();
  await expect(frame).toHaveAttribute("effective-placement", "bottom_drawer");
  const surface = frame.locator(".drawer-surface");
  const tabs = frame.getByRole("tab");
  await expect(tabs).toHaveText(["Reviews", "Recordings", "Exports"]);
  await expect(
    frame.locator("wzc-activity-calendar, wzc-activity-filter"),
  ).toHaveCount(2);
  await expect
    .poll(async () => {
      const camera = (await cameraOn(page).boundingBox())!;
      const drawer = (await surface.boundingBox())!;
      return Math.abs(drawer.y - camera.y - camera.height);
    })
    .toBeLessThan(2);
  for (const [tab, module] of [
    ["Reviews", "wzc-reviews"],
    ["Recordings", "wzc-recording-hourly"],
    ["Exports", "wzc-exports"],
  ] as const) {
    await frame.getByRole("tab", { name: tab, exact: true }).click();
    const viewport = frame.locator(
      `${module} [data-carousel-orientation="horizontal"]`,
    );
    await expect(viewport).toBeVisible();
    const tabBottom = (await tabs.first().boundingBox())!;
    const thumbs = (await viewport.boundingBox())!;
    expect(thumbs.y).toBeGreaterThanOrEqual(tabBottom.y + tabBottom.height - 1);
  }
});
