import { expect, test, type Page } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import { installRecordings } from "./recording-history-fixture";

const activeLive = ".swiper-slide-active wzc-camera-live";
const stageFlow = {
  default: ["default-stage"],
  phone: ["default-mobile-stage"],
};
const snapshot =
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="#367a9b"/></svg>';

async function trackBackdropDraws(page: Page) {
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
}

test("4:3 live video updates its blurred fill independently of pan and stage resize", async ({
  page,
}) => {
  await trackBackdropDraws(page);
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

test("combined A/B holds still backdrops and keeps B visible through full zoom", async ({
  page,
}) => {
  await trackBackdropDraws(page);
  await installPreview(page, 1100, false, 900, {
    realMedia: true,
    liveMediaFixture: "live-presentation-4x3.mp4",
    stageFlow,
  });
  const group = page.locator(".swiper-slide-active wzc-camera-group-view");
  const feeds = group.locator(".feed");
  const [a, b] = [feeds.nth(0), feeds.nth(1)];
  const aViewport = a.locator("wzc-camera-live .viewport");
  const aForeground = aViewport.locator(".media-surface");
  const bViewport = b.locator("wzc-camera-live .viewport");
  const bVideo = bViewport.locator(".fallback-host:not(.candidate) video");
  const bBackdrop = bViewport.locator(".media-backdrop");
  const bForeground = bViewport.locator(".media-surface");
  for (const layout of ["side_by_side", "stacked"]) {
    await group.evaluate((element, layout) => {
      (element as HTMLElement & { layout: string }).layout = layout;
    }, layout);
    await expect(bBackdrop).toBeVisible();
    await expect(bBackdrop).toHaveAttribute("data-media", "video");
    await expect(bBackdrop).toHaveCSS("filter", "none");
    await expect(bBackdrop).toHaveCSS("opacity", "1");
    await expect(bForeground).toHaveCSS("will-change", "auto");
    const drawCount = await bBackdrop.getAttribute("data-draws");
    const firstFrameTime = await bVideo.evaluate(
      (element) => (element as HTMLVideoElement).currentTime,
    );
    await bViewport.press("Enter");
    for (let step = 0; step < 4; ++step) await bViewport.press("+");
    await expect(bForeground).toHaveAttribute("style", /scale\(3\)/);
    await expect(aForeground).toHaveAttribute("style", /scale\(1\)/);
    await expect
      .poll(() =>
        bVideo.evaluate((element) => (element as HTMLVideoElement).currentTime),
      )
      .not.toBe(firstFrameTime);
    await expect(bBackdrop).toHaveAttribute("data-draws", drawCount!);

    await aViewport.press("Enter");
    await expect(aForeground).toHaveAttribute("style", /scale\(2\)/);
    await aViewport.press("0");
    await expect(aForeground).toHaveAttribute("style", /scale\(1\)/);
    await expect(bForeground).toHaveAttribute("style", /scale\(3\)/);
    const screenshot = await bViewport.screenshot();
    const colors = await page.evaluate(async (picture) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const middle = context.getImageData(
        Math.floor(image.width / 4),
        Math.floor(image.height / 4),
        Math.floor(image.width / 2),
        Math.floor(image.height / 2),
      ).data;
      const sampledColors = new Set<number>();
      for (let offset = 0; offset < middle.length; offset += 64) {
        sampledColors.add(
          middle[offset] * 65536 +
            middle[offset + 1] * 256 +
            middle[offset + 2],
        );
      }
      return sampledColors.size;
    }, screenshot.toString("base64"));
    expect(colors).toBeGreaterThan(10);
    await bViewport.press("0");
  }

  await bViewport.hover();
  await group
    .locator(".feed-action-set[data-feed-index='1'] .solo-target")
    .click();
  await expect(bBackdrop).not.toHaveAttribute("data-still");
  await expect(bBackdrop).toBeVisible();
  const soloDrawCount = Number(await bBackdrop.getAttribute("data-draws"));
  await expect
    .poll(async () => Number(await bBackdrop.getAttribute("data-draws")))
    .toBeGreaterThan(soloDrawCount);
});

test("double-click enables wheel zoom and reaching 1x restores native scrolling", async ({
  page,
}) => {
  await installPreview(page, 1100, false, 900, { realMedia: true, stageFlow });
  await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
  const player = page.locator(activeLive);
  const viewport = player.locator(".viewport");
  const foreground = player.locator(".media-surface");
  await page.evaluate(() => {
    document.body.style.minHeight = "200vh";
  });
  await viewport.hover({ position: { x: 150, y: 150 } });
  const initialScroll = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 100);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(initialScroll);
  const scrolledDown = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -100);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeLessThan(scrolledDown);
  await page.evaluate((scroll) => window.scrollTo(0, scroll), initialScroll);
  await viewport.dblclick({ position: { x: 150, y: 150 } });
  await expect(foreground).toHaveAttribute("style", /scale\(2\)/);
  await page.mouse.wheel(0, -100);
  await expect(foreground).toHaveAttribute("style", /scale\(2\.25\)/);
  for (let tick = 0; tick < 6; tick++) {
    await page.mouse.wheel(0, 100);
  }
  await expect(foreground).toHaveAttribute("style", /scale\(1\)/);
  // Start the next wheel gesture after the zoom-out idle window.
  await page.waitForTimeout(250);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBe(initialScroll);
  await page.mouse.wheel(0, 100);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(initialScroll);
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

test("snapshot-only cameras paint shared frames at the configured cadence", async ({
  page,
}) => {
  const snapshotCamera = "camera.preview_3";
  let captures = 0;
  let nativeProxyRequests = 0;
  await installPreview(page, 1100, false, 900, {
    stageFlow,
    snapshotCamera,
    authenticatedSnapshots: "with-camera-token",
    liveSnapshotInterval: 1,
    beforeConfigure: async (page) => {
      await page.route(`**/api/camera_proxy/${snapshotCamera}?*`, (route) => {
        nativeProxyRequests++;
        return route.fulfill({ status: 503 });
      });
      await page.route(
        `**/api/camera_optics/camera/snapshot/${snapshotCamera}`,
        (route) => {
          const params = new URL(route.request().url()).searchParams;
          expect(params.has("token")).toBe(false);
          expect(route.request().headers()["x-test-ha-auth"]).toBe("yes");
          captures++;
          const color = captures % 2 === 0 ? "#123456" : "#fedcba";
          return route.fulfill({
            contentType: "image/svg+xml",
            body: snapshot.replace("#367a9b", color),
          });
        },
      );
    },
  });
  await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
  const player = page.locator(activeLive);
  const poster = player.locator("img.poster");
  await expect(poster).toHaveAttribute("src", /^blob:/);
  await player.locator(".viewport").hover();
  await expect(player.getByText("Snapshot", { exact: true })).toBeVisible();
  const readPixel = () =>
    poster.evaluate((image: HTMLImageElement) => {
      if (!image.complete || !image.naturalWidth) return undefined;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].join(",");
    });
  await expect.poll(readPixel).toBeTruthy();
  const initial = await readPixel();
  await expect
    .poll(
      async () => {
        const pixel = await readPixel();
        return Boolean(pixel && pixel !== initial);
      },
      { timeout: 4_000 },
    )
    .toBe(true);
  expect(captures).toBeGreaterThanOrEqual(2);
  expect(nativeProxyRequests).toBe(0);
  const sessions = await page.evaluate(
    () =>
      (window as unknown as { previewFixture: { created: string[] } })
        .previewFixture.created,
  );
  expect(sessions.some((key) => key.includes(snapshotCamera))).toBe(false);
});

test("a snapshot stalled during an alert keeps its last frame and retries at timeout", async ({
  page,
}) => {
  await page.clock.install();
  const snapshotCamera = "camera.preview_3";
  let requests = 0;
  await installPreview(page, 1100, false, 900, {
    stageFlow,
    snapshotCamera,
    authenticatedSnapshots: true,
    liveSnapshotInterval: 10,
    beforeConfigure: async (page) => {
      await page.route(
        `**/api/camera_optics/camera/snapshot/${snapshotCamera}`,
        (route) => {
          expect(route.request().headers()["x-test-ha-auth"]).toBe("yes");
          expect(new URL(route.request().url()).searchParams.has("token")).toBe(
            false,
          );
          requests++;
          return route.fulfill({
            contentType: "image/svg+xml",
            body: snapshot,
          });
        },
      );
    },
  });
  await page.getByRole("tab", { name: "Camera 3", exact: true }).click();
  const poster = page.locator(activeLive).locator("img.poster");
  await expect(poster).toHaveAttribute("src", /^blob:/);
  const alertSubscribed = () =>
    page.evaluate(
      (entityId) =>
        (
          window as unknown as {
            previewFixture: { activity: Map<string, unknown> };
          }
        ).previewFixture.activity.has(`${entityId}:reviews`),
      snapshotCamera,
    );
  await expect.poll(alertSubscribed).toBe(true);
  await page.evaluate((entityId) => {
    (
      window as unknown as {
        previewFixture: { activity: Map<string, (value: unknown) => void> };
      }
    ).previewFixture.activity.get(`${entityId}:reviews`)?.({
      cameraName: "preview_3",
      classification: "alert",
      id: "active-alert",
      phase: "new",
      topic: "reviews",
    });
  }, snapshotCamera);
  await expect(page.locator("wzc-camera .activity-alert")).toBeVisible();
  const firstFrame = await poster.getAttribute("src");
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (!this.src.startsWith("blob:")) return decode.call(this);
      HTMLImageElement.prototype.decode = decode;
      document.documentElement.dataset.snapshotDecodeStalled = "true";
      return new Promise(() => {});
    };
  });
  await page.clock.fastForward(10_000);
  await expect(page.locator("html")).toHaveAttribute(
    "data-snapshot-decode-stalled",
    "true",
  );
  await expect(poster).toHaveAttribute("src", firstFrame!);
  const stalledCount = requests;
  await page.clock.fastForward(10_000);
  expect(requests).toBe(stalledCount);
  await page.clock.fastForward(5_500);
  await expect(poster).not.toHaveAttribute("src", firstFrame!);
  await expect(poster).toHaveAttribute("src", /^blob:/);
});
