import { expect, test, type Page } from "@playwright/test";
import { iconPath } from "../../src/ui/icons";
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
  const viewport = cameraOn(page).locator(".viewport").first();
  await expect(async () => {
    // A card resize may move the active viewport underneath the initial mouse
    // position before the composition has settled.
    await page.mouse.move(0, 0);
    await viewport.hover({ force: true });
    await expect(
      page.getByRole("button", { name: "Open camera activity" }),
    ).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 5_000 });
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
  await expect(opener.locator("svg path")).toHaveAttribute(
    "d",
    iconPath("chevronLeft")!,
  );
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
  await expect(frame.locator(".handle svg path")).toHaveAttribute(
    "d",
    iconPath("chevronLeft")!,
  );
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
  await expect(frame.locator(".handle svg path")).toHaveAttribute(
    "d",
    iconPath("chevronRight")!,
  );
  await frame.getByRole("button", { name: "Close", exact: true }).click();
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
  await expect(frame.locator(".handle svg path")).toHaveAttribute(
    "d",
    iconPath("chevronDown")!,
  );
  await frame.getByRole("button", { name: "Open camera activity" }).click();
  await expect(frame).toHaveAttribute("effective-placement", "bottom_drawer");
  await expect(frame.locator(".handle svg path")).toHaveAttribute(
    "d",
    iconPath("chevronUp")!,
  );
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

for (const placement of ["side_drawer", "bottom_drawer"] as const) {
  test(`${placement} swipe grip settles after a short drag and closes toward Camera`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 950 });
    const frame = await installRecordings(page, {
      cameraOnly: true,
      cameraOnlyCarousel: placement,
      dark: false,
      reviewCount: 5,
    });
    await placeCameraCard(page, 600, 320);
    await revealCameraControls(page);
    await frame.getByRole("button", { name: "Open camera activity" }).click();
    await expect(frame).toHaveAttribute("effective-placement", placement);
    const drawer = frame.locator(".frame");
    const grip = frame.locator(".swipe-handle");
    const drag = async (distance: number) => {
      await expect(drawer).not.toHaveAttribute("data-moving", "true");
      const { x, y, width, height } = (await grip.boundingBox())!;
      const start = { x: x + width / 2, y: y + height / 2 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(
        start.x + (placement === "side_drawer" ? distance : 0),
        start.y - (placement === "bottom_drawer" ? distance : 0),
        { steps: 6 },
      );
      await page.mouse.up();
    };
    await drag(20);
    await expect(grip).toBeVisible();
    await drag(120);
    await expect(grip).toHaveCount(0);
    await expect(frame.locator(".panel")).toBeHidden();
    await revealCameraControls(page);
    await frame.getByRole("button", { name: "Open camera activity" }).click();
    await expect(reviewThumbnails(page).first()).toHaveClass(/loaded/);
  });
}
