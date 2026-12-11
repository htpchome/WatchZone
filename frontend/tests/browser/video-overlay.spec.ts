import { expect, test, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

const shellSelector = "wzc-recorded-media-video-overlay";
async function open(page: Page, phone = false) {
  await page.setViewportSize({ width: 1000, height: 1100 });
  const frame = await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    cameraSwitcher: true,
    playerType: "video_overlay",
    phone,
  });
  await page.locator("wzc-camera .viewport").first().hover({ force: true });
  await frame.locator(".handle").click();
  await page.locator("wzc-reviews .tile-player").first().click();
  return frame;
}
const stageHeight = (page: Page) =>
  page
    .locator("camera-optics-card")
    .evaluate(
      (el) =>
        (
          el as HTMLElement & { getActiveCameraStageRect(): DOMRect }
        ).getActiveCameraStageRect().height,
    );

for (const tab of ["Reviews", "Recordings", "Exports"]) {
  test(`Video Overlay covers Camera and restores the ${tab} carousel`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const frame = await open(page);
    const shell = page.locator(shellSelector);
    await expect(shell.locator("dialog")).toBeVisible();
    await shell.locator(".close").click();
    await expect(shell).toHaveCount(0);
    await frame.getByRole("tab", { name: tab, exact: true }).first().click();
    const selector =
      tab === "Reviews"
        ? "wzc-reviews"
        : tab === "Recordings"
          ? "wzc-recording-hourly"
          : "wzc-exports";
    const camera = await page.locator("wzc-camera").elementHandle();
    await page.locator(`${selector} .tile-player`).first().click();
    await expect(shell.locator("dialog")).toBeVisible();
    await expect
      .poll(() =>
        shell
          .locator(".surface")
          .evaluate(
            (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
          ),
      )
      .toBe(0);
    const bounds = await page
      .locator("camera-optics-card")
      .evaluate((el) =>
        (el as HTMLElement & { getActiveCameraStageRect(): DOMRect })
          .getActiveCameraStageRect()
          .toJSON(),
      );
    const box = (await shell.locator("dialog").boundingBox())!;
    expect(box.x).toBeCloseTo(bounds.x, 0);
    expect(box.y).toBeCloseTo(bounds.y, 0);
    expect(box.width).toBeCloseTo(bounds.width, 0);
    expect(box.height).toBeCloseTo(bounds.height, 0);
    const transport = shell.locator("wzc-recorded-video-transport");
    await expect(transport).toBeVisible();
    expect((await transport.locator(".transport").boundingBox())!.height).toBe(
      44,
    );
    const dock = (await transport.boundingBox())!;
    expect(dock.height).toBe(44);
    expect(dock.y + dock.height).toBeCloseTo(box.y + box.height, 0);
    const handle = (await shell.locator(".stage-resize-handle").boundingBox())!;
    expect(handle.y + handle.height).toBeCloseTo(dock.y + dock.height, 0);
    expect(handle.x + handle.width / 2).toBeCloseTo(dock.x + dock.width / 2, 0);
    const seek = (await transport.locator("input.timeline").boundingBox())!;
    expect(handle.y).toBeGreaterThan(seek.y + seek.height / 2);
    await expect(
      shell.locator("wzc-recording-scrubber, .playback-options"),
    ).toHaveCount(0);
    await expect
      .poll(() =>
        shell
          .locator("video")
          .evaluate((el) => (el as HTMLVideoElement).paused),
      )
      .toBe(false);
    await transport
      .locator('[data-control="toggle_play"]')
      .click({ position: { x: 4, y: 42 }, timeout: 1000 });
    await expect
      .poll(() =>
        shell
          .locator("video")
          .evaluate((el) => (el as HTMLVideoElement).paused),
      )
      .toBe(true);
    await shell.locator(".close").click();
    await expect(shell).toHaveCount(0);
    await expect(frame).toHaveAttribute("open", "");
    await expect(
      frame.getByRole("tab", { name: tab, exact: true }).first(),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      await page
        .locator("wzc-camera")
        .evaluate((el, old) => el === old, camera),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("Video Overlay and live Camera share the pull-down height in both directions", async ({
  page,
}) => {
  await open(page);
  const shell = page.locator(shellSelector);
  await expect(shell.locator("dialog")).toBeVisible();
  const original = (await shell.locator("dialog").boundingBox())!.height;
  await shell.locator(".stage-resize-handle").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(async () => (await shell.locator("dialog").boundingBox())!.height)
    .toBeGreaterThan(original + 20);
  const enlarged = (await shell.locator("dialog").boundingBox())!.height;
  await shell.locator(".close").click();
  await expect(shell).toHaveCount(0);
  expect(await stageHeight(page)).toBeCloseTo(enlarged, 0);
  await page.locator("wzc-reviews .tile-player").first().click();
  await expect(shell.locator("dialog")).toBeVisible();
  expect((await shell.locator("dialog").boundingBox())!.height).toBeCloseTo(
    enlarged,
    0,
  );
  await shell.locator(".stage-resize-handle").focus();
  await page.keyboard.press("Home");
  await expect
    .poll(async () => (await shell.locator("dialog").boundingBox())!.height)
    .toBeLessThan(enlarged - 20);
  await page.keyboard.press("Escape");
  await expect(shell).toHaveCount(0);
  expect(await stageHeight(page)).toBeCloseTo(original, 0);
});

test("physical phones keep Bottom Drawer with Video Overlay selected", async ({
  page,
}) => {
  await open(page, true);
  await expect(
    page.locator("wzc-recorded-media-bottom-drawer dialog"),
  ).toBeVisible();
  await expect(page.locator(shellSelector)).toHaveCount(0);
});

test("replacement during exit cancels the old close and playback releases on final close", async ({
  page,
}) => {
  await open(page);
  const shell = page.locator(shellSelector);
  await expect(shell.locator("dialog")).toBeVisible();
  await shell.evaluate((element) => {
    const viewer = element.getRootNode() as ShadowRoot;
    const owner = viewer.host as HTMLElement & {
      request: { id: string; title: string; metadata?: unknown };
    };
    (element as HTMLElement & { close(): void }).close();
    element.dispatchEvent(
      new CustomEvent("wzc-recorded-media-open", {
        bubbles: true,
        composed: true,
        detail: {
          ...owner.request,
          id: "replacement",
          title: "Replacement playback",
          metadata: undefined,
        },
      }),
    );
  });
  await expect(shell.locator(".title")).toContainText("Replacement playback");
  await expect
    .poll(() =>
      shell
        .locator(".surface")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
        ),
    )
    .toBe(0);
  const video = await shell.locator("video").elementHandle();
  await page.screenshot({ path: test.info().outputPath("video-overlay.png") });
  await shell.locator(".close").click();
  await expect(shell).toHaveCount(0);
  expect(await video!.evaluate((el) => el.getAttribute("src"))).toBeNull();
});

test("snapshot requests use the same covering shell without creating a video player", async ({
  page,
}) => {
  await open(page);
  const shell = page.locator(shellSelector);
  await expect(shell.locator("dialog")).toBeVisible();
  await shell.evaluate((element) => {
    element.dispatchEvent(
      new CustomEvent("wzc-recorded-media-open", {
        bubbles: true,
        composed: true,
        detail: {
          id: "snapshot",
          kind: "snapshot",
          presentation: "review",
          title: "Snapshot",
          sources: [
            {
              url: "/history-thumbnail.svg",
              content_type: "image/svg+xml",
              transport: "file",
            },
          ],
        },
      }),
    );
  });
  await expect(shell.locator("wzc-recorded-video-player")).toHaveCount(0);
  await expect(shell.locator("img")).toBeVisible();
  await expect(shell.locator(".title")).toContainText("Snapshot");
  await shell.locator(".close").click();
  await expect(shell).toHaveCount(0);
});

test("unavailable playback leaves the overlay title and close control clear", async ({
  page,
}) => {
  await open(page);
  const shell = page.locator(shellSelector);
  await expect(shell.locator("dialog")).toBeVisible();
  await expect
    .poll(() =>
      shell
        .locator("video")
        .evaluate((video) => (video as HTMLVideoElement).readyState),
    )
    .toBeGreaterThanOrEqual(2);
  await shell
    .locator("video")
    .evaluate((video) => video.dispatchEvent(new Event("error")));
  const notice = shell.locator(".playback-notice");
  await expect(notice).toBeVisible();
  await expect
    .poll(() =>
      shell
        .locator(".surface")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
        ),
    )
    .toBe(0);
  const title = (await shell.locator(".title").boundingBox())!;
  const close = (await shell.locator(".close").boundingBox())!;
  expect((await notice.boundingBox())!.y).toBeGreaterThan(
    Math.max(title.y + title.height, close.y + close.height),
  );
  await shell.locator(".close").click();
  await expect(shell).toHaveCount(0);
});

test("loading keeps the transport visible and the close button above the pending source", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 850 });
  const frame = await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    playerType: "video_overlay",
  });
  let pending: import("@playwright/test").Route | undefined;
  await page.route("**/history-recording.mp4*", (route) => {
    pending = route;
  });
  await page.locator("wzc-camera .viewport").first().hover({ force: true });
  await frame.locator(".handle").click();
  await page.locator("wzc-reviews .tile-player").first().click();
  const shell = page.locator(shellSelector);
  await expect(shell.locator(".loading-presentation")).toBeVisible();
  await page.waitForTimeout(2800);
  await expect(shell.locator("wzc-recorded-video-transport")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("pending-source.png") });
  await shell.locator(".close").click({ timeout: 1000 });
  await expect(shell).toHaveCount(0);
  await pending?.abort();
});

test("Video Overlay uses timed reveal, single activation toggling and double-click zoom dismissal", async ({
  page,
}) => {
  await open(page);
  const shell = page.locator(shellSelector);
  const transport = shell.locator("wzc-recorded-video-transport");
  const viewport = shell.locator("wzc-recorded-video-player .viewport");
  await expect
    .poll(() =>
      shell.locator("video").evaluate((el) => (el as HTMLVideoElement).paused),
    )
    .toBe(false);
  await expect
    .poll(() =>
      shell
        .locator(".surface")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
        ),
    )
    .toBe(0);
  const box = (await viewport.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await expect(transport).toBeVisible();
  await expect(transport).toHaveAttribute("inert", "", { timeout: 3500 });
  await page.waitForTimeout(500);
  await page.mouse.click(x, y);
  await expect(transport).not.toHaveAttribute("inert", "");
  await page.waitForTimeout(500);
  await page.mouse.click(x, y);
  await expect(transport).toHaveAttribute("inert", "");
  await page.waitForTimeout(500);
  await page.mouse.click(x, y);
  await expect(transport).not.toHaveAttribute("inert", "");
  await page.waitForTimeout(500);
  const beforeZoom = await viewport.getAttribute("aria-label");
  await page.mouse.dblclick(x, y);
  await expect(transport).toHaveAttribute("inert", "");
  await expect(viewport).not.toHaveAttribute("aria-label", beforeZoom!);
  await page.mouse.move(x + 30, y);
  await expect(transport).toHaveAttribute("inert", "");
  await page.mouse.move(0, 1000);
  await page.mouse.move(x, y);
  await expect(transport).not.toHaveAttribute("inert", "");
  await page.mouse.move(0, 1000);
  await page.waitForTimeout(650);
  await expect(transport).not.toHaveAttribute("inert", "");
  await expect(transport).toHaveAttribute("inert", "", { timeout: 1500 });
});

test.describe("touch Video Overlay", () => {
  test.use({ hasTouch: true });
  test("tap toggles, inactivity hides, and double tap zooms without revealing controls", async ({
    page,
  }) => {
    await open(page);
    const shell = page.locator(shellSelector);
    const viewport = shell.locator("wzc-recorded-video-player .viewport");
    const transport = shell.locator("wzc-recorded-video-transport");
    await expect
      .poll(() =>
        shell
          .locator(".surface")
          .evaluate(
            (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
          ),
      )
      .toBe(0);
    await expect
      .poll(() =>
        shell
          .locator("video")
          .evaluate((el) => (el as HTMLVideoElement).paused),
      )
      .toBe(false);
    const box = (await viewport.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y);
    await expect(transport).toHaveAttribute("inert", "");
    await page.waitForTimeout(500);
    await page.touchscreen.tap(x, y);
    await expect(transport).not.toHaveAttribute("inert", "");
    await expect(transport).toHaveAttribute("inert", "", { timeout: 3500 });
    const beforeZoom = await viewport.getAttribute("aria-label");
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await expect(viewport).not.toHaveAttribute("aria-label", beforeZoom!);
    await expect(transport).toHaveAttribute("inert", "");
  });
});

test("an active seek drag keeps the dock visible until release", async ({
  page,
}) => {
  await open(page);
  const shell = page.locator(shellSelector);
  const transport = shell.locator("wzc-recorded-video-transport");
  await expect
    .poll(() =>
      shell
        .locator(".surface")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
        ),
    )
    .toBe(0);
  const seek = (await transport.locator("input.timeline").boundingBox())!;
  await page.mouse.move(seek.x + seek.width / 3, seek.y + seek.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2800);
  await expect(transport).not.toHaveAttribute("inert", "");
  await page.mouse.up();
  await page.mouse.move(0, 1000);
  await expect(transport).toHaveAttribute("inert", "");
});
