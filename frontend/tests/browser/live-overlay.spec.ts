import { expect, test, type Page } from "@playwright/test";
import { recording } from "./recording-history-fixture";

async function installOverlay(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/overlay-live.mp4", (route) =>
    route.fulfill({ body: recording, contentType: "video/mp4" }),
  );
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const presentationPath =
      "/src/stage/camera-presentation/live/presentation.ts";
    const audioPath = "/src/stage/camera-presentation/live/audio.controller.ts";
    const tokensPath = "/src/styles/theme-tokens.ts";
    const cardStylesPath = "/src/card/camera-optics-card.styles.ts";
    const contextPath = "/src/stage/camera-session-context.ts";
    const [
      { CameraLivePresentation },
      { CameraAudioController },
      { themeTokens },
      { cardStyles },
      { CameraSessionContext },
    ] = await Promise.all([
      import(presentationPath),
      import(audioPath),
      import(tokensPath),
      import(cardStylesPath),
      import(contextPath),
    ]);
    document.body.style.margin = "0";
    const host = document.createElement("div");
    host.id = "live-overlay-fixture";
    host.style.cssText = "position:fixed;inset:0;container-type:size";
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent =
      themeTokens.cssText +
      cardStyles.cssText +
      `.stage-grid {position:absolute;inset:0;display:block}.frame{position:relative;width:100%;aspect-ratio:16/9}`;
    const stage = document.createElement("div");
    stage.className = "stage-grid";
    const frame = document.createElement("div");
    frame.className = "frame";
    const live = new CameraLivePresentation();
    const video = document.createElement("video");
    video.src = "/overlay-live.mp4";
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    const context = new CameraSessionContext();
    const update = () => {
      live.muted = audio.muted;
      live.volume = audio.volume;
      live.volumeControllable = audio.volumeControllable;
    };
    const audioHost = Object.assign(document.createElement("div"), {
      addController() {},
      requestUpdate: () => queueMicrotask(update),
    });
    const audio = new CameraAudioController(audioHost, {
      dismissToast() {},
      getAutoplayWarning: () => "Audio blocked",
      showWarning() {},
      getMediaState: () => ({ selected: "fallback", fallback: video }),
    });
    audio.configure("camera.overlay-test", false, false, true);
    audio.hostConnected();
    audio.handleActiveVideoChanged(video);
    Object.assign(live, {
      available: true,
      active: true,
      fallbackVideo: video,
      selected: "fallback",
      transport: "hls",
      zoomKey: "camera.overlay-test",
      cameraSession: context,
      suspendSupported: true,
      recordingSupported: true,
      recordingAvailable: true,
    });
    context.setOverlayAction(
      {},
      {
        action: "wzc-ptz",
        icon: "ptz",
        active: false,
        label: "Expand PTZ controls",
        entityId: "camera.overlay-test",
        activate() {},
      },
    );
    live.addEventListener("camera-mute-toggle", () => audio.toggleUserMute());
    live.addEventListener("wzc-media-volume-change", (event: Event) =>
      audio.setUserVolume((event as CustomEvent<number>).detail),
    );
    frame.append(live);
    stage.append(frame);
    root.append(style, stage);
    document.body.replaceChildren(host);
    Object.assign(window, { overlayFixture: { live, video, audio, context } });
    update();
  });
  const live = page.locator("#live-overlay-fixture wzc-camera-live");
  await live.evaluate((element: HTMLElement & { revealOverlay?: () => void }) =>
    element.revealOverlay?.(),
  );
  await expect(live.locator('[data-control="mute"]')).toBeVisible();
  return live;
}

for (const width of [320, 480, 481, 600, 601, 768, 1024, 1280]) {
  test(`live actions and volume geometry at ${width}px`, async ({ page }) => {
    const live = await installOverlay(page, width);
    const size = width <= 480 ? 30 : width <= 600 ? 36 : 44;
    const more = live.locator(".more-toggle");
    const power = live.locator('[data-control="suspend"]');
    if (width >= 1024) {
      await expect(more).toHaveCount(0);
      await expect(power).toBeVisible();
    } else {
      await expect(power).toBeHidden();
      await more.click();
      await expect(power).toBeVisible();
      await more.click();
      await expect(power).toBeHidden();
      await more.click();
    }
    const mute = live.locator('[data-control="mute"]');
    const box = (await mute.boundingBox())!;
    expect(box.width).toBeCloseTo(size, 1);
    expect(box.height).toBeCloseTo(size, 1);
    await mute.hover();
    const panel = live.locator(".volume-panel");
    await expect(panel).toBeVisible();
    const frame = (await live.boundingBox())!;
    const rows = await live
      .locator(".viewport")
      .evaluate((element) =>
        getComputedStyle(element)
          .gridTemplateRows.split(" ")
          .map(Number.parseFloat),
      );
    expect(rows[0]).toBeCloseTo(size + 12, 1);
    const slider = (await panel.boundingBox())!;
    expect(slider.width).toBeCloseTo(42, 1);
    if (width < 1024) {
      const extraActions = (await live
        .locator(".overflow-actions")
        .boundingBox())!;
      expect(
        slider.x + slider.width <= extraActions.x ||
          slider.x >= extraActions.x + extraActions.width ||
          slider.y + slider.height <= extraActions.y ||
          slider.y >= extraActions.y + extraActions.height,
      ).toBe(true);
    }
    expect(slider.y).toBeGreaterThanOrEqual(frame.y);
    expect(slider.y + slider.height).toBeLessThanOrEqual(
      frame.y + frame.height + 1,
    );
    const arrow = {
      x: frame.x + frame.width - 24 - 2 * size,
      y: frame.y + (frame.height - size) / 2,
      width: size,
      height: size,
    };
    expect(
      slider.x + slider.width <= arrow.x ||
        slider.x >= arrow.x + arrow.width ||
        slider.y + slider.height <= arrow.y ||
        slider.y >= arrow.y + arrow.height,
    ).toBe(true);
    await page.mouse.move(0, 899);
    await expect(panel).toBeHidden();
    await live.evaluate(
      (element: HTMLElement & { revealOverlay?: () => void }) =>
        element.revealOverlay?.(),
    );
    if (width < 1024) {
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await expect(power).toBeHidden();
    }
  });
}

test("volume reflects the live player and restores the previous level after mute", async ({
  page,
}) => {
  const live = await installOverlay(page, 1024);
  const mute = live.locator('[data-control="mute"]');
  await mute.click();
  const slider = live.locator(".volume-slider");
  await expect(slider).toBeEnabled();
  await expect(slider).toHaveValue("1");
  await slider.fill("0.37");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { overlayFixture: { video: HTMLVideoElement } })
            .overlayFixture.video.volume,
      ),
    )
    .toBeCloseTo(0.37);
  await mute.click();
  await expect(slider).toHaveValue("0");
  await mute.click();
  await expect(slider).toHaveValue("0.37");
  await page.evaluate(() => {
    (
      window as unknown as { overlayFixture: { video: HTMLVideoElement } }
    ).overlayFixture.video.volume = 0.62;
  });
  await expect(slider).toHaveValue("0.62");
  await slider.fill("0");
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await mute.click();
  await expect(slider).toHaveValue("0.62");
});

test("long press reveals volume without toggling mute, and missing PTZ preserves every action's height", async ({
  page,
}) => {
  const live = await installOverlay(page, 1024);
  const mute = live.locator('[data-control="mute"]');
  await mute.hover();
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(live.locator(".volume-panel")).toBeVisible();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  const before = (await mute.boundingBox())!;
  await live.locator("wzc-camera-controls").evaluate((element) => {
    (element as HTMLElement & { cameraSession: undefined }).cameraSession =
      undefined;
  });
  await expect(live.locator('[data-control="wzc-ptz"]')).toHaveCount(0);
  expect((await mute.boundingBox())!.y).toBeCloseTo(before.y, 1);
  const power = live.locator('[data-control="suspend"]');
  const powerBefore = (await power.boundingBox())!;
  await live.evaluate((element) => {
    (element as HTMLElement & { suspended: boolean }).suspended = true;
  });
  await expect(power).toHaveAttribute("aria-pressed", "true");
  await expect(live.locator(".volume-panel")).toBeHidden();
  expect((await power.boundingBox())!.y).toBeCloseTo(powerBefore.y, 1);
});

test("platforms without browser volume control retain mute and explain the disabled slider", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile",
    });
    Object.defineProperty(navigator, "userAgentData", {
      configurable: true,
      value: { mobile: true, platform: "iOS" },
    });
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 5,
    });
  });
  const live = await installOverlay(page, 600);
  const mute = live.locator('[data-control="mute"]');
  await mute.click();
  const slider = live.locator(".volume-slider");
  await expect(slider).toBeVisible();
  await expect(slider).toBeDisabled();
  await expect(slider).toHaveAttribute(
    "aria-label",
    "Use your device volume controls",
  );
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect(slider).toHaveValue("0");
});
