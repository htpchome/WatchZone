import { expect, test, type Locator, type Page } from "@playwright/test";
import { iconPath } from "../../src/ui/icons";
import { MEDIA_OVERLAY_HIDE_DELAY_MS } from "../../src/ui/media-overlay/visibility.controller";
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

async function expectDrawerToolbar(frame: Locator) {
  for (const [label, icon] of [
    ["Reviews", "reviews"],
    ["Recordings", "movie"],
    ["Exports", "export"],
  ] as const) {
    const tab = frame.getByRole("tab", { name: label, exact: true });
    await expect(tab.locator("svg path")).toHaveAttribute("d", iconPath(icon)!);
    await expect(tab).toHaveCSS("border-radius", "50%");
    await expect(tab).toHaveCSS("width", "38px");
  }
  const selected = frame.getByRole("tab", { name: "Reviews", exact: true });
  await expect(selected).toHaveAttribute("aria-selected", "true");
  await expect(selected).toHaveCSS("background-color", "rgb(0, 143, 183)");
  const inactive = frame.getByRole("tab", { name: "Recordings", exact: true });
  const drawerBackground = await frame
    .locator(".drawer-surface")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await expect(inactive).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(inactive).not.toHaveCSS("background-color", drawerBackground);
  for (const label of ["Open activity calendar", "Open activity filters"]) {
    const accessory = frame.getByRole("button", { name: label, exact: true });
    await expect(accessory).toHaveCSS("border-top-width", "0px");
    await expect(accessory).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(accessory).toHaveCSS("width", "38px");
  }
}

for (const placement of ["side_drawer", "bottom_drawer", "overlay"] as const) {
  test(`camera control visibility follows the video boundary with activity placement ${placement}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1250, height: 850 });
    const frame = await installRecordings(page, {
      cameraOnly: true,
      cameraOnlyCarousel: placement,
      dark: false,
    });
    await placeCameraCard(page, 600, 350);
    await revealCameraControls(page);
    await frame.getByRole("button", { name: "Open camera activity" }).click();
    await expect(frame).toHaveAttribute("effective-placement", placement);
    await expect(frame.locator(".frame")).not.toHaveAttribute(
      "data-moving",
      "true",
    );
    const thumb = frame.locator(".thumbnail-wrap").first();
    if (placement === "overlay") {
      await page.mouse.move(0, 0);
      await expect(frame).toHaveJSProperty("handleVisible", false);
      await thumb.hover({ force: true });
      await expect(frame).toHaveJSProperty("handleVisible", true);
      await page.waitForTimeout(MEDIA_OVERLAY_HIDE_DELAY_MS + 100);
      await expect(frame).toHaveJSProperty("handleVisible", true);
    } else {
      await thumb.hover({ force: true });
      await expect(frame).toHaveJSProperty("handleVisible", false);
      await thumb.hover({ force: true, position: { x: 8, y: 8 } });
      await expect(frame).toHaveJSProperty("handleVisible", false);
      await expect(frame.locator(".panel")).toBeVisible();
      await cameraOn(page).locator(".viewport").first().hover({ force: true });
      await expect(frame).toHaveJSProperty("handleVisible", true);
    }
  });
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
  await expectDrawerToolbar(frame);
  await expect(frame.locator(".frame")).not.toHaveAttribute(
    "data-moving",
    "true",
  );
  const tabCenter = (await frame.getByRole("tab").first().boundingBox())!;
  for (const label of ["Open activity calendar", "Open activity filters"]) {
    const button = (await frame
      .getByRole("button", { name: label, exact: true })
      .boundingBox())!;
    expect(
      Math.abs(
        button.x + button.width / 2 - (tabCenter.x + tabCenter.width / 2),
      ),
    ).toBeLessThan(1);
  }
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
  const overlayTab = frame.getByRole("tab", { name: "Reviews", exact: true });
  await expect(overlayTab).toHaveText("Reviews");
  await expect(overlayTab.locator("svg")).toHaveCount(0);
  await expect(
    frame.getByRole("button", { name: "Open activity calendar", exact: true }),
  ).toHaveCSS("border-top-width", "1px");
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
  await expectDrawerToolbar(frame);
  const close = (await surface
    .getByRole("button", { name: "Close", exact: true })
    .boundingBox())!;
  const leadingTab = (await tabs.first().boundingBox())!;
  expect(leadingTab.x - close.x - close.width).toBeLessThan(8);
  const filter = (await frame
    .getByRole("button", { name: "Open activity filters", exact: true })
    .boundingBox())!;
  const toolbar = (await surface.locator(".edge").boundingBox())!;
  expect(toolbar.x + toolbar.width - filter.x - filter.width).toBeLessThan(8);
  await tabs.first().press("ArrowRight");
  await expect(
    frame.getByRole("tab", { name: "Recordings", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  const recordingsTab = frame.getByRole("tab", {
    name: "Recordings",
    exact: true,
  });
  await expect(recordingsTab).toBeFocused();
  await expect(recordingsTab).toHaveCSS("outline-style", "solid");
  await expect(recordingsTab).toHaveCSS("outline-width", "2px");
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
    const close = frame.locator(".drawer-close");
    await expect(drawer).not.toHaveAttribute("data-moving", "true");
    await expect(close).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(close).toHaveCSS("border-top-width", "0px");
    const [surface, hitArea, closeButton, panel, firstTab] = await Promise.all([
      frame.locator(".drawer-surface").boundingBox(),
      grip.boundingBox(),
      close.boundingBox(),
      frame.locator(".panel").boundingBox(),
      frame.getByRole("tab").first().boundingBox(),
    ]);
    expect(closeButton!.width).toBeCloseTo(44, 0);
    expect(closeButton!.height).toBeCloseTo(44, 0);
    const pill = await grip.evaluate((element) => {
      const style = getComputedStyle(element, "::before");
      return {
        width: parseFloat(style.inlineSize),
        height: parseFloat(style.blockSize),
      };
    });
    if (placement === "side_drawer") {
      expect(hitArea!.x).toBeCloseTo(surface!.x, 0);
      expect(hitArea!.height).toBeCloseTo(surface!.height, 0);
      expect(hitArea!.width).toBeGreaterThan(pill.width);
      expect(pill.width).toBe(4);
      expect(pill.height).toBeCloseTo(surface!.height * 0.53, 0);
      expect(firstTab!.y - surface!.y).toBeCloseTo(44, 0);
      expect(closeButton!.y + closeButton!.height).toBeCloseTo(firstTab!.y, 0);
      expect(closeButton!.x).toBeCloseTo(hitArea!.x, 0);
    } else {
      await expect(
        frame.locator("footer.drawer-footer .drawer-close"),
      ).toBeVisible();
      expect(hitArea!.x).toBeCloseTo(surface!.x, 0);
      expect(hitArea!.width).toBeCloseTo(surface!.width, 0);
      expect(hitArea!.height).toBe(48);
      expect(hitArea!.y).toBeCloseTo(panel!.y + panel!.height, 0);
      expect(hitArea!.y + hitArea!.height).toBeCloseTo(
        surface!.y + surface!.height,
        0,
      );
      expect(pill.width).toBeCloseTo(hitArea!.width * 0.44, 0);
      expect(pill.height).toBe(4);
      expect(closeButton!.x - hitArea!.x).toBeLessThan(8);
      expect(closeButton!.y).toBeGreaterThan(hitArea!.y);
      expect(closeButton!.y + closeButton!.height).toBeLessThan(
        hitArea!.y + hitArea!.height,
      );
    }
    const drag = async (distance: number) => {
      await expect(drawer).not.toHaveAttribute("data-moving", "true");
      const { x, y, width, height } = (await grip.boundingBox())!;
      const start = {
        x: x + width * (placement === "bottom_drawer" ? 0.9 : 0.5),
        y: y + height / 2,
      };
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
    await close.click();
    await expect(frame.locator(".panel")).toBeHidden();
  });
}

for (const direction of ["ltr", "rtl"] as const) {
  test(`left live buttons mirror the Side Drawer and its Overlay fallback in ${direction}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 850 });
    const frame = await installRecordings(page, {
      cameraOnly: true,
      cameraOnlyCarousel: "side_drawer",
      dark: false,
      reviewCount: 8,
    });
    const card = page.locator("camera-optics-card");
    await card.evaluate((element, direction) => {
      document.documentElement.dir = direction;
      Object.assign(element.style, {
        position: "absolute",
        width: "600px",
        left: "100px",
      });
      const card = element as HTMLElement & {
        setConfig(config: unknown): void;
      };
      card.setConfig({
        type: "custom:camera-optics-card",
        stage_type: "camera_only",
        camera_only_carousel: "side_drawer",
        live_media_player_overlay_buttons_position: "left",
        cameras: [
          { entity_id: "camera.front", title: "Front porch" },
          { entity_id: "camera.back", title: "Back porch" },
        ],
      });
    }, direction);

    await expect(frame).toHaveAttribute("side", "right");
    await revealCameraControls(page);
    const toggle = frame.locator(".handle");
    const camera = cameraOn(page);
    const right = (box: { x: number; width: number }) => box.x + box.width;
    await expect
      .poll(async () =>
        Math.abs(
          right((await toggle.boundingBox())!) -
            right((await camera.boundingBox())!),
        ),
      )
      .toBeLessThan(1);
    await expect(toggle.locator("svg path")).toHaveAttribute(
      "d",
      iconPath("chevronRight")!,
    );
    await toggle.click();
    await expect(frame).toHaveAttribute("effective-placement", "side_drawer");
    const surface = frame.locator(".drawer-surface");
    const grip = frame.locator(".swipe-handle");
    const close = frame.locator(".drawer-close");
    const panel = frame.locator(".panel");
    await expect(frame.locator(".frame")).not.toHaveAttribute(
      "data-moving",
      "true",
    );
    const surfaceBox = (await surface.boundingBox())!;
    expect(surfaceBox.x).toBeCloseTo(right((await camera.boundingBox())!), 0);
    expect((await panel.boundingBox())!.x).toBeCloseTo(surfaceBox.x, 0);
    expect(right((await close.boundingBox())!)).toBeCloseTo(
      right(surfaceBox),
      0,
    );
    const gripBox = (await grip.boundingBox())!;
    expect(right(gripBox)).toBeCloseTo(right(surfaceBox), 0);
    await expect(toggle.locator("svg path")).toHaveAttribute(
      "d",
      iconPath("chevronLeft")!,
    );

    const x = gripBox.x + gripBox.width / 2;
    const y = gripBox.y + gripBox.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 115, y, { steps: 6 });
    await page.mouse.up();
    await expect(panel).toBeHidden();

    await revealCameraControls(page);
    await toggle.click();
    await expect(frame).toHaveAttribute("effective-placement", "side_drawer");
    await card.evaluate((element) => {
      element.style.left = "590px";
    });
    await expect(frame).toHaveAttribute("effective-placement", "overlay");
    await expect
      .poll(async () =>
        Math.abs(
          right((await panel.boundingBox())!) -
            right((await camera.boundingBox())!),
        ),
      )
      .toBeLessThan(1);
    await expect(toggle.locator("svg path")).toHaveAttribute(
      "d",
      iconPath("chevronRight")!,
    );
    const tabBox = (await frame
      .getByRole("tab", { name: "Reviews" })
      .boundingBox())!;
    expect(right(tabBox)).toBeCloseTo((await panel.boundingBox())!.x, 0);
  });
}
