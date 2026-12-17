import { expect, test, type Locator, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(({ page }) => expect(pageErrors.get(page)).toEqual([]));

async function settled(drawer: Locator) {
  await expect(drawer.locator("dialog")).toBeVisible();
  await expect
    .poll(() =>
      drawer.locator("dialog").evaluate((element) => {
        const transform = getComputedStyle(element).transform;
        return transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
      }),
    )
    .toBe(0);
}

for (const playerType of ["draggable", "bottom_drawer"] as const) {
  test(`Hourly, Events and Details share video geometry and resize in ${playerType}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    const recordings = await installRecordings(page, {
      dark: false,
      playerType,
    });
    const nav = recordings;
    const shell = page.locator(
      playerType === "draggable"
        ? "wzc-recording-media-dialog"
        : "wzc-recorded-media-bottom-drawer",
    );
    for (const view of ["Hourly", "Events", "Details"]) {
      await nav.getByRole("tab", { name: view, exact: true }).click();
      if (view === "Hourly")
        await recordings
          .getByRole("button", { name: /^Play / })
          .first()
          .click();
      else
        await recordings
          .locator(".event-tile, .detail-heading")
          .first()
          .click();
      await settled(shell);
      const player = shell.locator("wzc-recorded-video-player");
      expect(
        await player.evaluate((element) => {
          const request = (
            element as HTMLElement & {
              request?: { networkIsolation?: true };
            }
          ).request;
          return Boolean(request && request.networkIsolation === undefined);
        }),
      ).toBe(true);
      const viewport = player.locator(".viewport");
      await expect(
        player.locator("wzc-recorded-video-transport"),
      ).toBeVisible();
      await expect
        .poll(async () => {
          const box = (await viewport.boundingBox())!;
          return Math.abs(box.width / box.height - 16 / 9);
        })
        .toBeLessThan(0.01);
      const original = (await viewport.boundingBox())!;
      const handle = shell.locator(
        playerType === "draggable" ? ".resize-handle" : ".media-resize-handle",
      );
      await handle.focus();
      await page.keyboard.press(
        playerType === "draggable" ? "Shift+ArrowLeft" : "ArrowDown",
      );
      await expect
        .poll(async () =>
          Math.abs((await viewport.boundingBox())!.height - original.height),
        )
        .toBeGreaterThan(4);
      const beforeDrag = (await viewport.boundingBox())!;
      await handle.scrollIntoViewIfNeeded();
      const grip = (await handle.boundingBox())!;
      const gripX = grip.x + grip.width / 2;
      const gripY = grip.y + grip.height / 2;
      await page.mouse.move(gripX, gripY);
      await page.mouse.down();
      await page.mouse.move(
        gripX + (playerType === "draggable" ? -24 : 0),
        gripY + (playerType === "draggable" ? -24 : -20),
        { steps: 5 },
      );
      await page.mouse.up();
      await expect
        .poll(async () =>
          Math.abs((await viewport.boundingBox())!.height - beforeDrag.height),
        )
        .toBeGreaterThan(4);
      if (playerType === "draggable") {
        const resized = (await viewport.boundingBox())!;
        expect(resized.width / resized.height).toBeCloseTo(16 / 9, 2);
      } else {
        // The same display-resize controller must expand history video too.
        await handle.dblclick();
        await expect
          .poll(async () =>
            Math.abs(
              (await viewport.boundingBox())!.width /
                (await viewport.boundingBox())!.height -
                16 / 9,
            ),
          )
          .toBeLessThan(0.01);
      }
      await shell.locator(".close").click();
      await expect(shell).toHaveCount(0);
    }
  });
}

for (const platform of ["iOS", "Android"] as const) {
  test(`open phone drawer retains portrait width, playback and hit testing through ${platform} Companion rotation`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari"
            : "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant/2026.9",
      });
    }, platform);
    const recordings = await installRecordings(page, {
      dark: true,
      phone: true,
      phonePlatform: platform,
    });
    const nav = recordings;
    await nav.getByRole("tab", { name: "Events", exact: true }).click();
    await recordings.locator(".event-tile").first().click();
    const shell = page.locator("wzc-recorded-media-bottom-drawer");
    await settled(shell);
    const video = shell.locator("video");
    await expect
      .poll(() =>
        video.evaluate((element: HTMLVideoElement) => element.readyState),
      )
      .toBeGreaterThanOrEqual(2);
    await video.evaluate((element: HTMLVideoElement) => {
      element.pause();
      element.currentTime = 1;
      element.dataset.loads = "0";
      element.addEventListener(
        "loadstart",
        () =>
          (element.dataset.loads = String(Number(element.dataset.loads) + 1)),
      );
    });
    const originalVideo = await video.elementHandle();
    const portraitWidth = (await shell.locator("dialog").boundingBox())!.width;
    const header = shell.locator(".header");
    const headerBox = (await header.boundingBox())!;
    expect(headerBox.height).toBeLessThanOrEqual(60);
    expect(headerBox.width).toBeCloseTo(portraitWidth - 2, 0);
    const gripBox = (await shell.locator(".drawer-handle").boundingBox())!;
    const titleBox = (await shell.locator(".title").boundingBox())!;
    expect(gripBox.y + gripBox.height).toBeLessThanOrEqual(titleBox.y + 1);
    expect(gripBox.x + gripBox.width / 2).toBeCloseTo(
      headerBox.x + headerBox.width / 2,
      0,
    );
    const card = page.locator("camera-optics-card");
    for (const size of [
      { width: 844, height: 390 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(size);
      await expect(card).not.toHaveClass(/companion-rotation-settling/);
      await expect(card.locator(".stage-grid")).toHaveAttribute(
        "data-stage-variant",
        size.width > size.height ? "default" : "phone",
      );
      await expect
        .poll(async () =>
          Math.abs(
            (await shell.locator("dialog").boundingBox())!.width -
              portraitWidth,
          ),
        )
        .toBeLessThanOrEqual(1);
      await expect(shell.locator("dialog")).toBeVisible();
      expect(
        await video.evaluate(
          (element, original) => element === original,
          originalVideo,
        ),
      ).toBe(true);
      expect(
        await video.evaluate(
          (element: HTMLVideoElement) => element.currentTime,
        ),
      ).toBeCloseTo(1, 1);
      await expect(video).toHaveAttribute("data-loads", "0");
      // An open popover behind the newly promoted Stage is visible to CSS but cannot receive this click.
      await shell.locator(".title").click();
      const landscape = size.width > size.height;
      await expect(shell.locator(".media-resize-handle")).toHaveCount(
        landscape ? 0 : 1,
      );
      await expect(shell.locator(".drawer-scroll-controls")).toHaveCount(
        landscape ? 1 : 0,
      );
      if (landscape) {
        const down = shell.getByRole("button", {
          name: "Show details",
          exact: true,
        });
        const up = shell.getByRole("button", {
          name: "Show video",
          exact: true,
        });
        const footer = (await shell.locator(".footer-actions").boundingBox())!;
        expect(footer.y + footer.height).toBeLessThanOrEqual(size.height + 1);
        expect((await down.boundingBox())!.y).toBeGreaterThanOrEqual(0);
        await expect(up).toBeDisabled();
        await expect(down).toBeEnabled();
        await down.click();
        await expect
          .poll(() => shell.locator(".body").evaluate((body) => body.scrollTop))
          .toBeGreaterThan(0);
        await expect(up).toBeEnabled();
        await up.click();
        await expect
          .poll(() => shell.locator(".body").evaluate((body) => body.scrollTop))
          .toBe(0);
        await expect(up).toBeDisabled();
        await expect(video).toHaveAttribute("data-loads", "0");
      }
      const bounds = await shell.evaluate((element) => {
        const root = element.shadowRoot!;
        const body = root.querySelector(".body")!.getBoundingClientRect();
        const player = root.querySelector("wzc-recorded-video-player")!;
        const viewport = player
          .shadowRoot!.querySelector(".viewport")!
          .getBoundingClientRect();
        const transport = player
          .shadowRoot!.querySelector(".transport-row")!
          .getBoundingClientRect();
        return {
          body: { top: body.top, bottom: body.bottom },
          viewport: {
            top: viewport.top,
            width: viewport.width,
            height: viewport.height,
          },
          transportBottom: transport.bottom,
        };
      });
      expect(bounds.viewport.width / bounds.viewport.height).toBeCloseTo(
        16 / 9,
        2,
      );
      expect(bounds.viewport.top).toBeGreaterThanOrEqual(bounds.body.top - 1);
      expect(bounds.transportBottom).toBeLessThanOrEqual(
        bounds.body.bottom + 1,
      );
      await page.screenshot({
        path: `/tmp/dev166-${platform}-${size.width}.png`,
      });
    }
    await shell.locator("wzc-recorded-video-player").evaluate((element) => {
      (element as HTMLElement & { play(): void }).play();
    });
    await expect
      .poll(() => video.evaluate((element: HTMLVideoElement) => element.paused))
      .toBe(false);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(card.locator(".stage-grid")).toHaveAttribute(
      "data-stage-variant",
      "phone",
    );
    await expect
      .poll(() =>
        video.evaluate((element: HTMLVideoElement) => element.currentTime),
      )
      .toBeGreaterThan(1.2);
    await expect
      .poll(() => video.evaluate((element: HTMLVideoElement) => element.paused))
      .toBe(false);
    const resumedAt = await video.evaluate(
      (element: HTMLVideoElement) => element.currentTime,
    );
    await expect
      .poll(() =>
        video.evaluate((element: HTMLVideoElement) => element.currentTime),
      )
      .toBeGreaterThan(resumedAt + 0.1);
    await expect(video).toHaveAttribute("data-loads", "0");
    const title = (await shell.locator(".title").boundingBox())!;
    const dialogBefore = (await shell.locator("dialog").boundingBox())!;
    await page.mouse.move(title.x + 10, title.y + title.height / 2);
    await page.mouse.down();
    await page.mouse.move(title.x + 10, title.y + title.height / 2 + 35, {
      steps: 4,
    });
    await expect
      .poll(
        async () =>
          (await shell.locator("dialog").boundingBox())!.y - dialogBefore.y,
      )
      .toBeGreaterThan(25);
    await page.mouse.up();
    await settled(shell);
    await shell.locator(".close").click();
    await expect(shell).toHaveCount(0);
  });
}

for (const dark of [false, true]) {
  test(`drawer resize handle keeps the drawer surface outside the dark video canvas (${dark ? "dark" : "light"})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installRecordings(page, { dark, phone: true });
    await page
      .getByRole("navigation", { name: "Activity modules", exact: true })
      .getByRole("button", { name: "Reviews", exact: true })
      .click();
    await page.locator("wzc-reviews .tile-player").first().click();
    const drawer = page.locator("wzc-recorded-media-bottom-drawer");
    await settled(drawer);
    const player = drawer.locator("wzc-recorded-video-player");
    await expect(player).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(player.locator('slot[name="media-resize-handle"]')).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await expect(player.locator(".viewport")).not.toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    const handle = drawer.locator(".media-resize-handle");
    const before = (await player.locator(".viewport").boundingBox())!;
    await handle.focus();
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(
        async () => (await player.locator(".viewport").boundingBox())!.height,
      )
      .toBeGreaterThan(before.height + 4);
    await page.screenshot({
      path: `/tmp/dev168-drawer-${dark ? "dark" : "light"}.png`,
    });
  });
}
