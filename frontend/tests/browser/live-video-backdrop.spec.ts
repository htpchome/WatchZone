import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import { installRecordings } from "./recording-history-fixture";

const activeLive = ".swiper-slide-active wzc-camera-live";
const stageFlow = {
  default: ["default-stage"],
  phone: ["default-mobile-stage"],
};
const snapshot =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="#367a9b"/></svg>';

test("4:3 live video updates its blurred fill independently of pan and stage resize", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const drawing = CanvasRenderingContext2D.prototype;
    drawing.drawImage = new Proxy(drawing.drawImage, {
      apply(target, context: CanvasRenderingContext2D, args) {
        const canvas = context.canvas;
        if (canvas.classList.contains("media-backdrop")) {
          canvas.dataset.draws = String(Number(canvas.dataset.draws ?? 0) + 1);
          canvas.dataset.media = (args[0] as HTMLElement).localName;
        }
        Reflect.apply(target, context, args);
      },
    });
  });
  let releaseLive!: () => void;
  const liveReady = new Promise<void>((resolve) => {
    releaseLive = resolve;
  });
  await installPreview(page, 1100, false, 900, {
    realMedia: true,
    liveMediaFixture: "live-presentation-4x3.mp4",
    stageFlow,
    beforeConfigure: async (page) => {
      await page.route("**/preview-still.svg*", (route) =>
        route.fulfill({ contentType: "image/svg+xml", body: snapshot }),
      );
      await page.route("**/preview-live.mp4", async (route) => {
        await liveReady;
        await route.fallback();
      });
    },
  });
  await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
  const player = page.locator(activeLive);
  const viewport = player.locator(".viewport");
  const video = player.locator(".fallback-host:not(.candidate) video");
  const foreground = player.locator(".media-surface");
  const backdrop = player.locator(".media-backdrop");
  try {
    await expect(backdrop).toBeVisible();
    await expect(backdrop).toHaveAttribute("data-media", "img");
    await expect(backdrop).toHaveAttribute("data-draws", "1");
  } finally {
    releaseLive();
  }
  await expect(backdrop).toHaveAttribute("data-media", "video");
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
  const backdrop = player.locator(".media-backdrop");
  await expect(backdrop).toBeHidden();
  await expect(backdrop).toHaveAttribute("width", "1");
});

test("recorded video and its snapshot share the backdrop in the review drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.route("**/history-snapshot.svg*", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: snapshot }),
  );
  await installRecordings(page, {
    dark: false,
    playerType: "bottom_drawer",
    recordingFixture: "live-presentation-4x3.mp4",
    reviewSnapshot: "/history-snapshot.svg",
  });
  await page.getByRole("button", { name: "Reviews", exact: true }).click();
  await page.locator("wzc-reviews .tile-player").first().click();
  const drawer = page.locator("wzc-recorded-media-bottom-drawer");
  const video = drawer.locator("wzc-recorded-video-player video");
  const backdrop = drawer.locator("wzc-recorded-video-player .media-backdrop");
  await expect(video).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(backdrop).toBeVisible();
  await expect(backdrop).toHaveAttribute("height", "72");
  await drawer.getByRole("button", { name: "View Snapshot" }).click();
  const still = drawer.locator("wzc-recorded-snapshot-player");
  await expect(still.locator(".media-backdrop")).toBeVisible();
  await expect(still.locator(".media-backdrop")).toHaveAttribute(
    "height",
    "72",
  );
  await expect(still.locator("img")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
});
