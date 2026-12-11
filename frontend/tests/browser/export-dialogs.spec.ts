import { expect, test, type Locator, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

async function checkDialog(page: Page, dialog: Locator, title: string) {
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(title);
  await expect(dialog.locator("header h2")).toHaveText(title);
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(close).toHaveCount(1);
  const closeBox = (await close.boundingBox())!;
  const heading = (await dialog.locator("h2").boundingBox())!;
  expect(closeBox.width).toBeGreaterThanOrEqual(44);
  expect(closeBox.height).toBeGreaterThanOrEqual(44);
  expect(closeBox.x + closeBox.width).toBeLessThanOrEqual(heading.x);
  expect(await dialog.evaluate((node) => node.matches(":modal"))).toBe(true);
  const card = (await page.locator("camera-optics-card").boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!;
      const targetX = Math.min(
        Math.max(8, card.x + (card.width - box.width) / 2),
        (await page.viewportSize())!.width - box.width - 8,
      );
      const targetY = Math.min(
        Math.max(8, card.y + (card.height - box.height) / 2),
        (await page.viewportSize())!.height - box.height - 8,
      );
      return Math.max(Math.abs(box.x - targetX), Math.abs(box.y - targetY));
    })
    .toBeLessThan(2);
  const mask = await dialog.evaluate((node) => ({
    variable: node.style.getPropertyValue("--wzc-dialog-scrim-mask"),
    paint: getComputedStyle(node, "::backdrop").maskImage,
  }));
  expect(mask.variable).toContain("data:image/svg+xml");
  expect(mask.paint).toContain("data:image/svg+xml");
}

for (const cameraOnly of [false, true]) {
  for (const phone of [false, true]) {
    test(`Export and Case dialogs share card placement and dismissal, cameraOnly=${cameraOnly}, phone=${phone}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1100, height: 1000 });
      const frame = await installRecordings(page, {
        dark: false,
        cameraOnly,
        phone,
        exportLibrary: true,
      });
      await page.locator("camera-optics-card").evaluate((card) => {
        card.style.width = "80%";
        card.style.margin = "50px 0 0 30px";
      });
      if (cameraOnly) {
        await page
          .locator("wzc-camera .viewport")
          .first()
          .hover({ force: true });
        await frame.locator(".handle").click();
        await frame.getByRole("tab", { name: "Exports", exact: true }).click();
      } else {
        await page
          .getByRole("navigation", { name: "Activity modules", exact: true })
          .getByRole("button", { name: "Exports", exact: true })
          .click();
      }
      const library = page.locator("wzc-exports");
      await expect(library.locator(".tile")).toHaveCount(1);
      const dialog = library.locator("dialog");
      for (const [selector, title, dismissal] of [
        ["Edit title", "Edit title", "outside"],
        ["Remove export", "Remove export?", "close"],
        ["Add to case", "Add to case", "escape"],
        ["Add Case", "Add Case", "outside"],
      ]) {
        await library
          .getByRole("button", { name: selector, exact: true })
          .first()
          .click();
        await checkDialog(page, dialog, title);
        if (dismissal === "outside") await page.mouse.click(1, 1);
        else if (dismissal === "escape") await page.keyboard.press("Escape");
        else
          await dialog
            .getByRole("button", { name: "Close", exact: true })
            .click();
        await expect(dialog).toHaveCount(0);
      }
      await library.getByRole("tab", { name: "Cases", exact: true }).click();
      for (const [selector, title] of [
        [".case-edit", "Edit Case"],
        [".case-remove", "Remove Case"],
      ]) {
        await library.locator(selector).first().click();
        await checkDialog(page, dialog, title);
        await page.mouse.click(1, 1);
        await expect(dialog).toHaveCount(0);
      }
      await expect(library.locator(".case-tile")).toHaveCount(1);
    });
  }
}

test("Camera Only carousel disables hover and long-press previews without loading inactive libraries", async ({
  page,
}) => {
  let previews = 0;
  await page.route("**/carousel-preview.gif*", (route) => {
    previews++;
    return route.abort();
  });
  const frame = await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    previewUrl: "/carousel-preview.gif",
  });
  const calls = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            recordingFixtureCalls: { type: string; path?: string }[];
          }
        ).recordingFixtureCalls,
    );
  expect(
    (await calls()).filter(
      ({ type }) =>
        type === "camera_optics/exports/list" ||
        type === "camera_optics/recordings/list",
    ),
  ).toHaveLength(0);
  await expect(page.locator("wzc-reviews")).toHaveCount(1);
  await expect(page.locator("wzc-recording-hourly, wzc-exports")).toHaveCount(
    0,
  );
  await page.locator("wzc-camera .viewport").first().hover({ force: true });
  await frame.locator(".handle").click();
  const thumb = page.locator("wzc-reviews .thumbnail-wrap").first();
  await expect(thumb).toBeVisible();
  await thumb.hover({ force: true });
  const box = (await thumb.boundingBox())!;
  await thumb.dispatchEvent("pointerdown", {
    pointerType: "touch",
    pointerId: 2,
    button: 0,
    clientX: box.x + 10,
    clientY: box.y + 10,
  });
  await page.waitForTimeout(750);
  await expect(page.locator("wzc-reviews .thumbnail-preview")).toHaveCount(0);
  await thumb.dispatchEvent("pointercancel", {
    pointerType: "touch",
    pointerId: 2,
  });
  expect(previews).toBe(0);
  expect(
    (await calls()).filter(
      ({ type }) =>
        type === "camera_optics/exports/list" ||
        type === "camera_optics/recordings/list",
    ),
  ).toHaveLength(0);
  await frame.getByRole("tab", { name: "Exports", exact: true }).click();
  await expect(page.locator("wzc-reviews, wzc-recording-hourly")).toHaveCount(
    0,
  );
  const library = page.locator("wzc-exports");
  await expect(library).toHaveCount(1);
  const signedBefore = (await calls()).filter(
    ({ type }) => type === "auth/sign_path",
  ).length;
  const exportThumb = library.locator(".thumbnail").first();
  await exportThumb.hover({ force: true });
  const exportBox = (await exportThumb.boundingBox())!;
  await exportThumb.dispatchEvent("pointerdown", {
    pointerType: "touch",
    pointerId: 3,
    button: 0,
    clientX: exportBox.x + 10,
    clientY: exportBox.y + 10,
  });
  await page.waitForTimeout(750);
  await expect(library.locator("video.hover-preview")).toHaveCount(0);
  await exportThumb.dispatchEvent("pointercancel", {
    pointerType: "touch",
    pointerId: 3,
  });
  expect(
    (await calls()).filter(({ type }) => type === "auth/sign_path"),
  ).toHaveLength(signedBefore);
  const libraryCalls = (await calls()).filter(
    ({ type }) => type === "camera_optics/exports/list",
  );
  // One batched request for both cameras, through a single active library.
  expect(libraryCalls).toHaveLength(1);
});

for (const phone of [false, true]) {
  test(`Review and segment export naming uses the same card modal, phone=${phone}`, async ({
    page,
  }) => {
    await installRecordings(page, { dark: false, cameraOnly: true, phone });
    for (const variant of ["review", "segment"]) {
      await page
        .locator("camera-optics-card")
        .evaluate(async (card, variant) => {
          const source = "/src/features/exports/export-name-dialog.ts";
          const constants = "/src/core/constants.ts";
          await import(source);
          const { EXPORT_NAME_DIALOG_TAG, EXPORT_NAME_CLOSE_EVENT } =
            await import(constants);
          const surface = document.createElement(
            EXPORT_NAME_DIALOG_TAG,
          ) as HTMLElement & { draft?: { name: string }; variant: string };
          surface.variant = variant;
          surface.draft = { name: "Visitor recording" };
          surface.addEventListener(EXPORT_NAME_CLOSE_EVENT, () => {
            surface.draft = undefined;
          });
          surface.id = "export-name-under-test";
          card.shadowRoot!.append(surface);
        }, variant);
      const surface = page.locator("#export-name-under-test");
      const dialog = surface.locator("dialog");
      await checkDialog(
        page,
        dialog,
        variant === "review"
          ? "Export review video"
          : "Export recording segment",
      );
      await page.mouse.click(1, 1);
      await expect(dialog).not.toBeVisible();
      await surface.evaluate((node) => node.remove());
    }
  });
}
