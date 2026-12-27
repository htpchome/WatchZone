import { expect, test, type Page } from "@playwright/test";
import { MEDIA_OVERLAY_HIDE_DELAY_MS } from "../../src/ui/media-overlay/visibility.controller";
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

test("Full Stage plays reviews over Camera and restores its content", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 1100 });
  await installRecordings(page, { dark: false, playerType: "video_overlay" });
  const camera = await page.locator("wzc-camera").elementHandle();
  await page.getByRole("button", { name: "Reviews", exact: true }).click();
  await page.locator("wzc-reviews .tile-player").first().click();
  const shell = page.locator(shellSelector);
  await expect(shell.locator("dialog")).toBeVisible();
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
  await expect
    .poll(() =>
      shell.locator("video").evaluate((el) => (el as HTMLVideoElement).paused),
    )
    .toBe(false);
  await shell.locator(".close").click();
  await expect(shell).toHaveCount(0);
  await expect(page.locator("wzc-reviews .tile-player").first()).toBeVisible();
  expect(await camera!.evaluate((el) => el.isConnected)).toBe(true);
});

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
    await expect(shell.locator(".details-viewport")).toHaveAttribute(
      "inert",
      "",
    );
    await expect(shell.locator("wzc-recording-scrubber")).not.toBeVisible();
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
  await page.waitForTimeout(MEDIA_OVERLAY_HIDE_DELAY_MS + 300);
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
  await expect(transport).toHaveAttribute("inert", "", {
    timeout: MEDIA_OVERLAY_HIDE_DELAY_MS + 1_000,
  });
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
    await expect(transport).toHaveAttribute("inert", "", {
      timeout: MEDIA_OVERLAY_HIDE_DELAY_MS + 1_000,
    });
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
  await page.waitForTimeout(MEDIA_OVERLAY_HIDE_DELAY_MS + 300);
  await expect(transport).not.toHaveAttribute("inert", "");
  await page.mouse.up();
  await page.mouse.move(0, 1000);
  await expect(transport).toHaveAttribute("inert", "");
});

test("details drawer overlays surrounding content and reuses recording tools without resizing Camera", async ({
  page,
}) => {
  const frame = await open(page);
  const shell = page.locator(shellSelector);
  await shell.locator(".close").click();
  await frame.getByRole("tab", { name: "Recordings", exact: true }).click();
  await page.locator("wzc-recording-hourly .tile-player").first().click();
  const player = shell.locator("wzc-recorded-video-player");
  const transport = player.locator("wzc-recorded-video-transport");
  const toggle = transport.locator('[data-control="toggle_details"]');
  const before = await stageHeight(page);
  const video = await player.locator("video").elementHandle();
  await toggle.click();
  const drawer = player.locator(".details-viewport");
  await expect(drawer).toHaveAttribute("aria-hidden", "false");
  await expect
    .poll(() =>
      player
        .locator(".details-panel")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
        ),
    )
    .toBe(0);
  const cameraBounds = (await shell.locator("dialog").boundingBox())!;
  const drawerBounds = (await drawer.boundingBox())!;
  const radius = await shell
    .locator("dialog")
    .evaluate((el) => parseFloat(getComputedStyle(el).borderBottomLeftRadius));
  expect(drawerBounds.y).toBeCloseTo(
    cameraBounds.y + cameraBounds.height - radius,
    0,
  );
  expect(drawerBounds.width).toBeCloseTo(cameraBounds.width, 0);
  expect(await stageHeight(page)).toBe(before);
  await expect(player.locator("wzc-recording-scrubber")).toBeVisible();
  const scrubber = (await player
    .locator("wzc-recording-scrubber")
    .boundingBox())!;
  const information = (await player
    .locator("wzc-recorded-media-information")
    .boundingBox())!;
  const footer = (await player.locator(".details-footer").boundingBox())!;
  expect(scrubber.y).toBeGreaterThanOrEqual(
    cameraBounds.y + cameraBounds.height,
  );
  expect(scrubber.y).toBeLessThan(information.y);
  expect(footer.y).toBeGreaterThan(information.y);
  await expect(player.locator(".details-footer .details-close")).toBeVisible();
  await expect(
    player.locator(".details-footer .wzc-bottom-sheet-handle"),
  ).toBeVisible();
  await expect(
    player.locator("wzc-recorded-media-information .information"),
  ).toBeVisible();
  await drawer
    .getByRole("button", { name: "Select recording segment", exact: true })
    .click();
  await expect(player.locator("wzc-recording-segment-manager")).toBeVisible();
  expect(await video!.evaluate((el) => el.isConnected)).toBe(true);
  await expect(player.locator("video")).toHaveCount(1);
  await drawer.press("Escape");
  await expect(drawer).toHaveAttribute("inert", "");
  await expect(toggle).toBeFocused();
  expect(await stageHeight(page)).toBe(before);
});

for (const width of [480, 481]) {
  test(`shared transport places time ${width === 480 ? "below" : "beside"} seek at ${width}px`, async ({
    page,
  }, testInfo) => {
    await open(page);
    await expect
      .poll(() =>
        page
          .locator(`${shellSelector} .surface`)
          .evaluate(
            (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
          ),
      )
      .toBe(0);
    const transport = page.locator(
      `${shellSelector} wzc-recorded-video-transport`,
    );
    await page.setViewportSize({ width, height: 1100 });
    await expect
      .poll(async () => (await transport.boundingBox())?.width)
      .toBe(width);
    const time = (await transport.locator(".time").boundingBox())!;
    const seek = (await transport.locator(".timeline").boundingBox())!;
    if (width === 480)
      expect(time.y).toBeGreaterThanOrEqual(seek.y + seek.height / 2 + 7);
    else expect(time.y).toBeLessThan(seek.y + seek.height);
    expect((await transport.boundingBox())!.height).toBeCloseTo(44, 2);
    expect(time.y + time.height).toBeLessThanOrEqual(
      (await transport.boundingBox())!.y + 44,
    );
    await page.screenshot({
      path: testInfo.outputPath(`transport-${width}.png`),
    });
    await expect(
      transport.locator('[data-control="toggle_details"]'),
    ).toBeVisible();
  });
}

test("details drawer closes from its close button and upward swipe without replacing playback", async ({
  page,
}) => {
  await open(page);
  const player = page.locator(`${shellSelector} wzc-recorded-video-player`);
  const toggle = player.locator('[data-control="toggle_details"]');
  const drawer = player.locator(".details-viewport");
  const video = await player.locator("video").elementHandle();
  await toggle.click();
  await expect(drawer).not.toHaveAttribute("inert", "");
  await player.locator(".details-close").click();
  await expect(drawer).toHaveAttribute("inert", "");
  await toggle.click();
  await expect
    .poll(() =>
      player
        .locator(".details-panel")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
        ),
    )
    .toBe(0);
  const handle = player.locator(".wzc-bottom-sheet-handle");
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 20, { steps: 3 });
  await page.mouse.up();
  await expect
    .poll(() =>
      player
        .locator(".details-panel")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
        ),
    )
    .toBe(0);
  await expect(drawer).not.toHaveAttribute("inert", "");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 220, { steps: 8 });
  await page.mouse.up();
  await expect(drawer).toHaveAttribute("inert", "");
  await expect(toggle).toBeFocused();
  expect(await video!.evaluate((el) => el.isConnected)).toBe(true);
});

test("drawer joins behind Camera's corners and retains its configured settled shadow and borders", async ({
  page,
}) => {
  await open(page);
  const shell = page.locator(shellSelector);
  const player = shell.locator("wzc-recorded-video-player");
  await player.locator('[data-control="toggle_details"]').click();
  const panel = player.locator(".details-panel");
  await expect
    .poll(() =>
      panel.evaluate(
        (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
      ),
    )
    .toBe(0);
  for (const [rounded, shadow] of [
    [true, "medium"],
    [true, "small"],
    [false, "none"],
  ] as const) {
    await page.locator("wzc-camera").evaluate(
      async (el, appearance) => {
        const camera = el as HTMLElement & {
          roundedCorners: boolean;
          shadowStyle: string;
          updateComplete: Promise<unknown>;
        };
        camera.roundedCorners = appearance.rounded;
        camera.shadowStyle = appearance.shadow;
        await camera.updateComplete;
        window.dispatchEvent(new Event("resize"));
      },
      { rounded, shadow },
    );
    const camera = page.locator("wzc-camera .camera-carousel");
    await expect
      .poll(() => panel.evaluate((el) => getComputedStyle(el).boxShadow))
      .toBe(await camera.evaluate((el) => getComputedStyle(el).boxShadow));
    await expect(panel).toHaveCSS("border-top-left-radius", "0px");
    await expect(panel).toHaveCSS("border-top-right-radius", "0px");
    await expect(panel).toHaveCSS(
      "border-bottom-left-radius",
      await camera.evaluate(
        (el) => getComputedStyle(el).borderBottomLeftRadius,
      ),
    );
    for (const side of ["left", "right", "bottom"])
      await expect(panel).toHaveCSS(`border-${side}-width`, "1px");
    await expect(panel).toHaveCSS("border-top-width", "0px");
    const seam = (await shell.locator("dialog").boundingBox())!;
    const bounds = (await panel.boundingBox())!;
    expect(bounds.y).toBeLessThanOrEqual(seam.y + seam.height);
    expect(bounds.y + bounds.height).toBeGreaterThan(seam.y + seam.height);
  }
  await page.setViewportSize({ width: 360, height: 1000 });
  await expect
    .poll(() => panel.evaluate((el) => el.clientWidth))
    .toBeLessThanOrEqual(360);
  const targets = await Promise.all(
    [".details-close", ".wzc-bottom-sheet-handle", ".details-actions"].map(
      (selector) => player.locator(selector).boundingBox(),
    ),
  );
  for (let i = 0; i < targets.length; i++)
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i]!;
      const b = targets[j]!;
      expect(
        a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y,
      ).toBe(true);
    }
});

test("recording activity preview floats above video and its scrolling drawer", async ({
  page,
}, testInfo) => {
  const frame = await open(page);
  const shell = page.locator(shellSelector);
  await shell.locator(".close").click();
  await frame.getByRole("tab", { name: "Recordings", exact: true }).click();
  await page.locator("wzc-recording-hourly .tile-player").first().click();
  const player = shell.locator("wzc-recorded-video-player");
  await player.locator('[data-control="toggle_details"]').click();
  const scrubber = player.locator("wzc-recording-scrubber");
  await scrubber.locator(".marker").first().hover();
  const preview = scrubber.locator(".preview");
  await expect
    .poll(() => preview.evaluate((el) => el.matches(":popover-open")))
    .toBe(true);
  await expect(preview.locator("img")).toBeVisible();
  await expect(preview.locator(".preview-label")).toContainText("Alert");
  await expect(preview).toHaveAttribute("data-placement", "above");
  const marker = (await scrubber.locator(".marker").first().boundingBox())!;
  const caption = (await preview.locator(".preview-label").boundingBox())!;
  expect(caption.y + caption.height).toBeLessThan(marker.y);
  await page.screenshot({ path: testInfo.outputPath("activity-preview.png") });
  await page.mouse.move(999, 1099);
  await scrubber.locator(".marker").first().focus();
  await expect(preview).toHaveAttribute("data-placement", "above");
  await player.locator(".details-panel").evaluate((el) => {
    (el as HTMLElement).style.maxHeight = "180px";
  });
  const beforeScroll = (await preview.boundingBox())!.y;
  await player.locator(".details-content").evaluate((el) => {
    el.scrollTop = 8;
  });
  await expect
    .poll(async () => (await preview.boundingBox())!.y)
    .toBeLessThan(beforeScroll - 4);
  await player.locator(".details-close").click();
  await expect(preview).toHaveCount(0);
});

test("sliding transport cannot paint below the video during dismissal", async ({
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
  await page.mouse.move(999, 1099);
  await expect(transport).toHaveAttribute("inert", "");
  // Freeze the visual halfway through its exit, including on fast test hosts
  // where the transition may already have completed before this assertion.
  await transport.evaluate((el) => {
    const animations = el.getAnimations();
    for (const animation of animations) {
      animation.pause();
      const duration = animation.effect?.getComputedTiming().duration;
      if (typeof duration === "number") animation.currentTime = duration / 2;
    }
    (el as HTMLElement).style.visibility = "visible";
    if (!animations.length)
      (el as HTMLElement).style.transform = "translateY(22px)";
  });
  const frame = (await shell.locator("dialog").boundingBox())!;
  const pixel = await page.screenshot({
    clip: {
      x: Math.floor(frame.x + frame.width / 2),
      y: Math.ceil(frame.y + frame.height) + 4,
      width: 1,
      height: 1,
    },
  });
  const rgb = await page.evaluate(async (encoded) => {
    const img = new Image();
    img.src = `data:image/png;base64,${encoded}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.drawImage(img, 0, 0);
    return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
  }, pixel.toString("base64"));
  expect(rgb.every((value) => value > 170)).toBe(true);
});
