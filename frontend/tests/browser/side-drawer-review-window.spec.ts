import { expect, test } from "@playwright/test";

import type { ActivityList } from "../../src/ui/activity-list";
import { installRecordings } from "./recording-history-fixture";

test("Side Drawer paints Reviews when a retained virtual window shortens during close", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 950 });
  const frame = await installRecordings(page, {
    cameraOnly: true,
    cameraOnlyCarousel: "side_drawer",
    dark: false,
    reviewCount: 64,
  });
  await page.locator("camera-optics-card").evaluate((card) => {
    Object.assign(card.style, { width: "960px", marginLeft: "400px" });
  });

  const handle = frame.locator(".handle");
  const cameraViewport = page.locator("wzc-camera .viewport").first();
  await cameraViewport.hover({ force: true });
  await handle.click();
  await expect(frame).toHaveAttribute("effective-placement", "side_drawer");
  const list = frame.locator("wzc-reviews wzc-activity-list");
  await expect(list.locator(".list")).toHaveClass(/virtualized/);
  const viewport = list.locator(".scroller");
  await viewport.dispatchEvent("keydown", { key: "End" });
  await expect(viewport.locator('.tile[aria-posinset="64"]')).toBeAttached();

  await handle.click();
  await expect(frame.locator(".panel")).toBeHidden();
  // Exercise the list's normal update boundary while its Stage module is retained.
  const retainedTiles = await list.evaluate(async (node) => {
    const element = node as ActivityList;
    element.items = element.items.slice(0, 59);
    await element.updateComplete;
    return element.shadowRoot?.querySelectorAll(".tile").length;
  });
  expect(retainedTiles).toBeGreaterThan(1);

  await cameraViewport.hover({ force: true });
  await handle.click();
  await expect(frame).toHaveAttribute("effective-placement", "side_drawer");
  await expect(frame.locator(".frame")).not.toHaveAttribute(
    "data-moving",
    "true",
  );
  await expect
    .poll(() =>
      viewport.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return [
          ...element.querySelectorAll<HTMLImageElement>("img.thumbnail.loaded"),
        ].filter((image) => {
          const rect = image.getBoundingClientRect();
          return (
            image.naturalWidth > 0 &&
            rect.top >= bounds.top &&
            rect.bottom <= bounds.bottom
          );
        }).length;
      }),
    )
    .toBeGreaterThan(1);

  const firstVisibleImage = await viewport.evaluate((element) => {
    const top = element.getBoundingClientRect().top;
    return [
      ...element.querySelectorAll<HTMLImageElement>("img.thumbnail.loaded"),
    ]
      .find((image) => image.getBoundingClientRect().top >= top)
      ?.closest(".tile")
      ?.getAttribute("aria-posinset");
  });
  expect(firstVisibleImage).toBeDefined();
  const image = viewport.locator(
    `.tile[aria-posinset="${firstVisibleImage}"] img.thumbnail`,
  );
  const screenshot = await image.screenshot();
  const pixel = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return Array.from(
      context.getImageData(
        Math.floor(image.width / 2),
        Math.floor(image.height / 2),
        1,
        1,
      ).data,
    );
  }, screenshot.toString("base64"));
  expect(pixel).toEqual([85, 102, 119, 255]);
});
