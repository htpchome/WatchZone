import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

const activeLive = ".swiper-slide-active wzc-camera-live";
const stageFlow = {
  default: ["default-stage"],
  phone: ["default-mobile-stage"],
};

test("4:3 live video updates its blurred fill independently of pan and stage resize", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const drawing = CanvasRenderingContext2D.prototype;
    drawing.drawImage = new Proxy(drawing.drawImage, {
      apply(target, context: CanvasRenderingContext2D, args) {
        const canvas = context.canvas;
        if (canvas.classList.contains("video-backdrop")) {
          canvas.dataset.draws = String(Number(canvas.dataset.draws ?? 0) + 1);
        }
        Reflect.apply(target, context, args);
      },
    });
  });
  await installPreview(page, 1100, false, 900, {
    realMedia: true,
    liveMediaFixture: "live-presentation-4x3.mp4",
    stageFlow,
  });
  await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
  const player = page.locator(activeLive);
  const viewport = player.locator(".viewport");
  const video = player.locator(".fallback-host:not(.candidate) video");
  const foreground = player.locator(".media-surface");
  const backdrop = player.locator(".video-backdrop");
  await expect(backdrop).toBeVisible();
  await expect(backdrop).toHaveCSS("pointer-events", "none");
  await expect(video).toHaveCSS("object-fit", "contain");
  expect(
    await video.evaluate((element) => {
      const { videoWidth, videoHeight } = element as HTMLVideoElement;
      return videoWidth / videoHeight;
    }),
  ).toBe(4 / 3);
  expect(
    await backdrop.evaluate((canvas) => {
      const surface = canvas as HTMLCanvasElement;
      return surface.getContext("2d")?.getImageData(48, 36, 1, 1).data[3];
    }),
  ).toBe(255);
  const before = (await viewport.boundingBox())!;
  expect(before.width / before.height).toBeCloseTo(16 / 9, 2);
  const firstFrame = await backdrop.evaluate((canvas) =>
    (canvas as HTMLCanvasElement).toDataURL(),
  );
  await expect
    .poll(() =>
      backdrop.evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL()),
    )
    .not.toBe(firstFrame);
  const backdropTransform = await backdrop.evaluate(
    (element) => getComputedStyle(element).transform,
  );

  await viewport.press("Enter");
  await expect(foreground).toHaveAttribute("style", /scale\(2\)/);
  const zoomed = await foreground.getAttribute("style");
  await page.mouse.move(
    before.x + before.width / 2,
    before.y + before.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    before.x + before.width / 2 + 45,
    before.y + before.height / 2,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect.poll(() => foreground.getAttribute("style")).not.toBe(zoomed);
  await viewport.press("0");

  const handle = page.locator(
    ".swiper-slide-active .stage-resize-handle:visible",
  );
  const grip = (await handle.boundingBox())!;
  const x = grip.x + grip.width / 2;
  const y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 60, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await viewport.boundingBox())!.height)
    .toBeGreaterThan(before.height + 20);
  const expanded = (await viewport.boundingBox())!;
  const expandedGrip = (await handle.boundingBox())!;
  expect(expandedGrip.y + expandedGrip.height).toBeCloseTo(
    expanded.y + expanded.height,
    0,
  );
  await expect(backdrop).toHaveCSS("transform", backdropTransform);
  await handle.press("Home");
  await expect
    .poll(async () => (await viewport.boundingBox())!.height)
    .toBeCloseTo(before.height, 0);

  await page
    .locator("camera-optics-card")
    .evaluate((card) => card.setAttribute("video-bg", ""));
  await expect(backdrop).toBeHidden();
  // Let the intersection notification settle, then leave the source playing.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const draws = await backdrop.getAttribute("data-draws");
  await video.evaluate(async (element) => {
    const player = element as HTMLVideoElement;
    await new Promise<void>((resolve) => {
      if (player.requestVideoFrameCallback) {
        player.requestVideoFrameCallback(() =>
          player.requestVideoFrameCallback(() => resolve()),
        );
      } else {
        player.addEventListener("timeupdate", () => resolve(), { once: true });
      }
    });
  });
  await expect(backdrop).toHaveAttribute("data-draws", draws!);
});

test("native 16:9 live video leaves the backdrop idle", async ({ page }) => {
  await installPreview(page, 1100, false, 900, { realMedia: true, stageFlow });
  await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
  const player = page.locator(activeLive);
  await expect
    .poll(() =>
      player
        .locator(".fallback-host:not(.candidate) video")
        .evaluate((video) => (video as HTMLVideoElement).videoWidth),
    )
    .toBe(64);
  const backdrop = player.locator(".video-backdrop");
  await expect(backdrop).toBeHidden();
  await expect(backdrop).toHaveAttribute("width", "1");
});
