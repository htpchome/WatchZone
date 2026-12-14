import { expect, test, type Page, type Locator } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

async function setup(
  page: Page,
  options: {
    width?: number;
    phone?: boolean;
    playerType?: "draggable" | "bottom_drawer";
  } = {},
) {
  await page.setViewportSize({ width: options.width ?? 1100, height: 850 });
  const frame = await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    cameraSwitcher: true,
    reviewCount: 18,
    hourCount: 18,
    phone: options.phone,
    playerType: options.playerType,
  });
  return frame;
}

async function centeredOnCard(page: Page, dialog: Locator) {
  const card = (await page.locator("camera-optics-card").boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!;
      return Math.abs(box.x + box.width / 2 - card.x - card.width / 2);
    })
    .toBeLessThan(2);
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!;
      return Math.abs(box.y + box.height / 2 - card.y - card.height / 2);
    })
    .toBeLessThan(2);
  expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(
    true,
  );
  expect(
    await dialog.evaluate((element) =>
      element.style.getPropertyValue("--wzc-dialog-scrim-mask"),
    ),
  ).toContain("data:image/svg+xml");
}

for (const width of [320, 600, 1100]) {
  test(`Camera Only carousel stays inside the camera and restores top controls at ${width}px`, async ({
    page,
  }) => {
    const frame = await setup(page, { width });
    await expect(frame.locator(".panel")).toBeHidden();
    await expect(frame.getByRole("tab")).toHaveCount(0);
    await expect(page.locator("wzc-reviews")).toHaveCount(1);
    await expect(page.locator("wzc-reviews img.thumbnail").first()).toHaveClass(
      /loaded/,
    );
    const retainedReview = await page.locator("wzc-reviews").elementHandle();
    await expect(page.locator("wzc-recording-hourly, wzc-exports")).toHaveCount(
      0,
    );
    const camera = page.locator("wzc-camera");
    const original = await camera.elementHandle();
    const before = (await camera.boundingBox())!;
    await page.locator("wzc-camera .viewport").first().hover({ force: true });
    await frame.locator(".handle").click();
    await expect(frame).toHaveAttribute("open", "");
    await expect(page.locator("wzc-reviews .tile").first()).toBeVisible();
    expect(
      await page
        .locator("wzc-reviews")
        .evaluate((node, previous) => node === previous, retainedReview),
    ).toBe(true);
    await expect(camera.locator(".overlay-top")).toHaveAttribute("inert", "");
    const panel = (await frame.locator(".panel").boundingBox())!;
    expect(panel.x).toBeCloseTo(before.x, 1);
    expect(panel.y).toBeCloseTo(before.y, 1);
    expect(panel.height).toBeCloseTo(before.height, 1);
    const expectedWidth =
      before.width <= 480
        ? 120
        : before.width <= 600
          ? 136
          : before.width <= 767
            ? 152
            : before.width <= 1023
              ? 180
              : 220;
    expect(panel.width).toBeCloseTo(expectedWidth, 1);
    const [handleBox, tabBox, calendarBox] = await Promise.all([
      frame.locator(".handle").boundingBox(),
      frame.getByRole("tab", { name: "Reviews", exact: true }).boundingBox(),
      frame.locator("wzc-activity-calendar .calendar-trigger").boundingBox(),
    ]);
    expect(handleBox!.height).toBeGreaterThanOrEqual(30);
    expect(handleBox!.height).toBeLessThanOrEqual(100);
    expect(handleBox!.width).toBeLessThanOrEqual(30);
    expect(handleBox!.x).toBeCloseTo(panel.x + panel.width, 1);
    expect(tabBox!.x).toBeCloseTo(panel.x + panel.width, 1);
    expect(calendarBox!.y).toBeGreaterThanOrEqual(before.y);
    expect(calendarBox!.y + calendarBox!.height).toBeLessThanOrEqual(
      before.y + before.height + 1,
    );
    const filterBox = (await frame
      .locator("wzc-activity-filter .filter-trigger")
      .boundingBox())!;
    expect(filterBox.y + filterBox.height).toBeLessThanOrEqual(
      before.y + before.height + 1,
    );
    const lastTab = (await frame
      .getByRole("tab", { name: "Exports", exact: true })
      .boundingBox())!;
    expect(calendarBox!.y).toBeGreaterThanOrEqual(lastTab.y + lastTab.height);
    expect(calendarBox!.y - (lastTab.y + lastTab.height)).toBeLessThanOrEqual(
      10,
    );
    expect(filterBox.y).toBeGreaterThanOrEqual(
      calendarBox!.y + calendarBox!.height,
    );
    expect(handleBox!.y).toBeGreaterThanOrEqual(filterBox.y + filterBox.height);
    const up = frame.locator(".page.previous");
    await expect(up).toBeDisabled();
    await expect(up).toHaveCSS("opacity", "1");
    const upBox = (await up.boundingBox())!;
    expect(upBox.width).toBeGreaterThan(44);
    expect(upBox.height).toBeLessThan(36);
    const review = page.locator("wzc-reviews .tile").first();
    expect(
      await review.evaluate((tile) => {
        const probe = document.createElement("span");
        probe.style.background = "var(--wzc-media-overlay-surface)";
        tile.append(probe);
        const matches =
          getComputedStyle(tile).backgroundColor ===
          getComputedStyle(probe).backgroundColor;
        probe.remove();
        return matches;
      }),
    ).toBe(true);
    await expect(review).toHaveCSS("box-shadow", "none");
    expect(panel.y).toBeGreaterThanOrEqual(before.y);
    expect(panel.y + panel.height).toBeLessThanOrEqual(
      before.y + before.height + 1,
    );
    expect((await camera.boundingBox())!.height).toBeCloseTo(before.height, 1);
    await frame.locator(".handle").click();
    await expect(frame.locator(".panel")).toBeHidden();
    await expect(camera.locator(".overlay-top")).not.toHaveAttribute(
      "inert",
      "",
    );
    expect(
      await camera.evaluate((node, previous) => node === previous, original),
    ).toBe(true);
    await page.locator("wzc-camera .viewport").first().hover({ force: true });
    await frame.locator(".handle").click();
    await frame.getByRole("tab", { name: "Recordings", exact: true }).click();
    await expect(
      page.locator("wzc-recording-hourly .tile:not(.skeleton)").first(),
    ).toBeVisible();
    await expect(
      page.locator(
        "wzc-recording-timeline, wzc-recording-details, wzc-recording-events",
      ),
    ).toHaveCount(0);
    await expect(
      page.locator("wzc-recording-hourly wzc-recording-navigation"),
    ).toHaveCount(0);
    const movie = page.locator("wzc-recording-hourly .tile .movie").first();
    expect(
      await movie
        .locator("svg")
        .evaluate((icon) => icon.getBoundingClientRect().width),
    ).toBeGreaterThanOrEqual(28);
    expect(
      await movie.evaluate((pane) => {
        const probe = document.createElement("span");
        probe.style.color = "var(--wzc-media-overlay-color)";
        pane.append(probe);
        const matches =
          getComputedStyle(pane).color === getComputedStyle(probe).color;
        probe.remove();
        return matches;
      }),
    ).toBe(true);
  });
}

for (const phone of [false, true]) {
  test(`carousel Calendar, Filter and AI are card-centered modals, phone=${phone}`, async ({
    page,
  }) => {
    const frame = await setup(page, { phone, width: phone ? 600 : 1100 });
    await page.locator("camera-optics-card").evaluate((card) => {
      card.style.width = "80%";
      card.style.margin = "100px 0 0 20px";
    });
    await page.locator("wzc-camera .viewport").first().hover({ force: true });
    // The opener is a Stage overlay sibling of the live viewport. Moving
    // onto it must hold live controls beyond the pointer-leave frame.
    await frame.locator(".handle").hover();
    await page.waitForTimeout(100);
    await expect(frame.locator(".handle")).toBeVisible();
    await frame.locator(".handle").click();
    await expect(
      page.locator("wzc-reviews .analysis-title").first(),
    ).toBeVisible();
    const firstReview = page.locator("wzc-reviews .tile").first();
    const [imageBox, aiButtonBox, footerBox] = await Promise.all([
      firstReview.locator(".thumbnail-wrap").boundingBox(),
      firstReview.locator(".analysis-title").boundingBox(),
      firstReview.locator(".thumbnail-footer").boundingBox(),
    ]);
    expect(imageBox).not.toBeNull();
    expect(aiButtonBox).not.toBeNull();
    expect(footerBox).not.toBeNull();
    expect(Math.abs(aiButtonBox!.x - imageBox!.x)).toBeLessThanOrEqual(8);
    expect(Math.abs(aiButtonBox!.y - imageBox!.y)).toBeLessThanOrEqual(8);
    expect(aiButtonBox!.y + aiButtonBox!.height).toBeLessThanOrEqual(
      footerBox!.y,
    );
    for (const kind of ["calendar", "filter"] as const) {
      const accessory = frame.locator(`wzc-activity-${kind}`);
      await accessory.locator(`.${kind}-trigger`).click();
      const dialog = accessory.locator("dialog.card-modal");
      await expect(dialog).toBeVisible();
      await centeredOnCard(page, dialog);
      await expect(dialog.locator(".wzc-bottom-sheet-handle")).toHaveCount(0);
      const cameraIndex = await page
        .locator("wzc-camera .camera-carousel")
        .evaluate(
          (element) =>
            (element as HTMLElement & { swiper: { activeIndex: number } })
              .swiper.activeIndex,
        );
      const box = (await dialog.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 35, box.y + 20, {
        steps: 4,
      });
      await page.mouse.up();
      expect(
        await page
          .locator("wzc-camera .camera-carousel")
          .evaluate(
            (element) =>
              (element as HTMLElement & { swiper: { activeIndex: number } })
                .swiper.activeIndex,
          ),
      ).toBe(cameraIndex);
      if (kind === "calendar")
        await page.mouse.click(
          page.viewportSize()!.width - 3,
          page.viewportSize()!.height - 3,
        );
      else
        await dialog
          .getByRole("button", { name: "Close", exact: true })
          .click();
      await expect(dialog).toHaveCount(0);
    }
    const mediaDialogs = page.locator(
      "wzc-review-media-dialog dialog[open], wzc-recorded-media-bottom-drawer dialog[open]",
    );
    await expect(mediaDialogs).toHaveCount(0);
    await page.locator("wzc-reviews .analysis-title").first().click();
    const ai = page.locator("wzc-review-analysis-dialog dialog.card-modal");
    await expect(mediaDialogs).toHaveCount(0);
    await expect(ai).toBeVisible();
    await centeredOnCard(page, ai);
    await expect(ai).toContainText("Visitor at porch");
    await ai
      .getByRole("button", { name: "Close AI analysis", exact: true })
      .click();
    await expect(ai).not.toBeVisible();
    await expect(frame).toHaveAttribute("open", "");
  });
}

for (const playerType of ["draggable", "bottom_drawer"] as const) {
  test(`carousel thumbnails retain configured ${playerType} playback and Exports/Cases navigation`, async ({
    page,
  }) => {
    const frame = await setup(page, { playerType });
    await page.locator("wzc-camera .viewport").first().hover({ force: true });
    await frame.locator(".handle").click();
    for (const [tab, selector] of [
      ["Reviews", "wzc-reviews .tile-player"],
      ["Recordings", "wzc-recording-hourly .tile-player"],
      ["Exports", "wzc-exports .tile-player"],
    ]) {
      await frame.getByRole("tab", { name: tab, exact: true }).click();
      await page.locator(selector!).first().click();
      const shell = page.locator(
        playerType === "draggable"
          ? "wzc-review-media-dialog, wzc-recording-media-dialog, wzc-export-media-dialog"
          : "wzc-recorded-media-bottom-drawer",
      );
      await expect(shell.locator("dialog")).toBeVisible();
      // Use the public viewer close intent, preserving the same rail selection.
      await shell.evaluate((element) =>
        element.dispatchEvent(
          new CustomEvent("wzc-recorded-video-close", {
            bubbles: true,
            composed: true,
          }),
        ),
      );
      await expect(shell.locator("dialog")).not.toBeVisible();
    }
    const exports = page.locator("wzc-exports");
    await exports.getByRole("tab", { name: "Cases", exact: true }).click();
    await expect(exports).toContainText("Visitor case");
  });
}

for (const roundedCorners of [true, false]) {
  test(`carousel clips to the owning camera corner policy: rounded=${roundedCorners}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 850 });
    const frame = await installRecordings(page, {
      dark: false,
      cameraOnly: true,
      roundedCorners,
    });
    await page.locator("wzc-camera .viewport").first().hover({ force: true });
    await frame.locator(".handle").click();
    const corner = await frame.evaluate((element) => ({
      radius: Number.parseFloat(getComputedStyle(element).borderTopLeftRadius),
      clipPath: getComputedStyle(element).clipPath,
    }));
    expect(corner.radius > 0).toBe(roundedCorners);
    expect(corner.clipPath).not.toBe("none");
    const box = (await frame.boundingBox())!;
    const hit = async (y: number) =>
      page.evaluate(
        ({ x, y }) => {
          let current = document.elementFromPoint(x, y);
          while (current?.shadowRoot) {
            if (current.localName === "wzc-carousel-frame") return true;
            const next = current.shadowRoot.elementFromPoint(x, y);
            if (!next || next === current) break;
            current = next;
          }
          return current?.localName === "wzc-carousel-frame";
        },
        { x: box.x + 1, y },
      );
    expect(await hit(box.y + 1)).toBe(!roundedCorners);
    expect(await hit(box.y + box.height - 1)).toBe(!roundedCorners);
  });
}
