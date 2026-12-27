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
      `.stage-grid {position:absolute;inset:0;display:block}.frame{position:relative;width:100%;aspect-ratio:16/9}.wrapper{position:absolute;inset:0;transform:translate3d(0,0,0)}.arrow{position:absolute;z-index:4;right:calc(24px + var(--wzc-camera-control-size));top:calc(50% - var(--wzc-camera-control-size)/2);width:var(--wzc-camera-control-size);height:var(--wzc-camera-control-size)}`;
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
    const wrapper = document.createElement("div");
    wrapper.className = "wrapper";
    wrapper.append(live);
    const arrow = document.createElement("button");
    arrow.className = "arrow";
    arrow.textContent = "Next";
    let arrowActivations = 0;
    arrow.addEventListener("click", () => {
      arrowActivations++;
    });
    frame.append(wrapper, arrow);
    stage.append(frame);
    root.append(style, stage);
    document.body.replaceChildren(host);
    Object.assign(window, {
      overlayFixture: {
        live,
        video,
        audio,
        context,
        get arrowActivations() {
          return arrowActivations;
        },
      },
    });
    update();
  });
  const live = page.locator("#live-overlay-fixture wzc-camera-live");
  await live.evaluate((element: HTMLElement & { revealOverlay?: () => void }) =>
    element.revealOverlay?.(),
  );
  await expect(live.locator(".control-group")).toBeVisible();
  return live;
}

test("rail responds to height at fixed width and More starts with two actions", async ({
  page,
}) => {
  const live = await installOverlay(page, 900);
  const more = live.locator(".more-toggle");
  const rail = live.locator(".action-rail button");
  const overflow = live.locator(".overflow-actions button");
  const setHeight = (height: number) =>
    page.locator("#live-overlay-fixture .frame").evaluate((element, height) => {
      element.style.height = `${height}px`;
    }, height);
  await live.evaluate((element) => {
    Object.assign(element, { recordingSupported: false });
  });

  await setHeight(456);
  await expect(rail).toHaveCount(7);
  await expect(live.locator('[data-control="recording"]')).toBeDisabled();
  await expect(more).toHaveCount(0);

  await setHeight(455);
  await expect(rail).toHaveCount(5);
  await more.click();
  await expect(overflow).toHaveCount(2);
  await expect(overflow.nth(1)).toBeDisabled();

  await setHeight(403);
  await expect(rail).toHaveCount(4);
  await expect(overflow).toHaveCount(3);

  await setHeight(150);
  await expect(rail).toHaveCount(1);
  await expect(rail.first()).toHaveAttribute("data-control", "mute");
  await expect(overflow).toHaveCount(6);
  await expect(
    live.locator(".overflow-actions").locator('[data-control="mute"]'),
  ).toHaveCount(0);
  await expect(
    live.locator(".overflow-actions").locator('button[data-control="wzc-ptz"]'),
  ).toHaveCount(1);

  await setHeight(456);
  await expect(rail).toHaveCount(7);
  await expect(more).toHaveCount(0);
});

for (const width of [320, 360, 390, 480, 481, 600, 601, 768, 1024, 1280]) {
  test(`live actions and volume geometry at ${width}px`, async ({ page }) => {
    const live = await installOverlay(page, width);
    const size = width <= 600 ? 36 : 44;
    const more = live.locator(".more-toggle");
    const power = live.locator('[data-control="suspend"]');
    const pip = live.locator('[data-control="picture_in_picture"]');
    const capacity = Math.floor(
      ((width * 9) / 16 - (size + 12) - 44 + 8) / (size + 8),
    );
    const overflowCount = capacity < 7 ? 8 - capacity : 0;
    if (overflowCount) {
      await expect(power).toBeHidden();
      await expect(live.locator(".action-rail button").first()).toHaveAttribute(
        "data-control",
        "mute",
      );
      await more.click();
      await expect(power).toBeVisible();
      await expect(live.locator(".overflow-actions button")).toHaveCount(
        overflowCount,
      );
      await more.click();
      await expect(power).toBeHidden();
      await more.click();
    } else {
      await expect(more).toHaveCount(0);
      await expect(power).toBeVisible();
    }
    await expect(pip).toBeVisible();
    await expect(live.locator(".action-rail [data-control]")).toHaveCount(
      7 - overflowCount,
    );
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
    const group = (await live.locator(".control-group").boundingBox())!;
    expect(group.y).toBeCloseTo(frame.y + rows[0], 1);
    expect(group.y + group.height).toBeCloseTo(frame.y + frame.height - 44, 1);
    const rail = live.locator(".action-rail");
    const railBox = (await rail.boundingBox())!;
    const first = overflowCount ? (await more.boundingBox())! : railBox;
    const stackBottom = railBox.y + railBox.height;
    expect((first.y + stackBottom) / 2).toBeCloseTo(
      group.y + group.height / 2,
      1,
    );
    expect(first.y).toBeGreaterThanOrEqual(group.y);
    expect(stackBottom).toBeLessThanOrEqual(group.y + group.height + 1);
    expect(
      await rail.evaluate(
        (element) => element.scrollHeight - element.clientHeight,
      ),
    ).toBeLessThanOrEqual(1);
    const slider = (await panel.boundingBox())!;
    expect(slider.width).toBeCloseTo(width <= 600 ? 36 : 42, 1);
    expect(slider.height).toBeCloseTo(width <= 600 ? 127 : 148, 1);
    expect(box.x - (slider.x + slider.width)).toBeCloseTo(8, 1);
    expect(slider.y).toBeGreaterThanOrEqual(frame.y);
    expect(slider.y + slider.height).toBeLessThanOrEqual(
      frame.y + frame.height + 1,
    );
    await page.mouse.move(0, 899);
    await expect(panel).toBeHidden();
    await live.evaluate(
      (element: HTMLElement & { revealOverlay?: () => void }) =>
        element.revealOverlay?.(),
    );
    if (overflowCount) {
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

test("long press reveals volume without toggling mute, and removing PTZ releases its slot", async ({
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
  await live.evaluate((element) => {
    (element as HTMLElement & { cameraSession: undefined }).cameraSession =
      undefined;
  });
  await expect(live.locator('[data-control="wzc-ptz"]')).toHaveCount(0);
  expect((await mute.boundingBox())!.y).toBeGreaterThan(before.y);
  const power = live.locator('[data-control="suspend"]');
  const powerBefore = (await power.boundingBox())!;
  await live.evaluate((element) => {
    (element as HTMLElement & { runtime: { suspended: boolean } }).runtime = {
      suspended: true,
    };
  });
  await expect(power).toHaveAttribute("aria-pressed", "true");
  await expect(live.locator(".volume-panel")).toBeHidden();
  expect((await power.boundingBox())!.y).toBeCloseTo(powerBefore.y, 1);
});

test("platforms without browser volume control retain mute without an unusable slider", async ({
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
  await expect(live.locator(".volume-panel")).toHaveCount(0);
  await expect(mute).not.toHaveAttribute("aria-expanded");
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
});

test("touching the slider or its padding cannot activate the covered carousel arrow", async ({
  browser,
}) => {
  const context = await browser.newContext({ hasTouch: true });
  const page = await context.newPage();
  try {
    const live = await installOverlay(page, 481);
    await live.locator('[data-control="mute"]').tap();
    const panel = live.locator(".volume-panel");
    await expect(panel).toBeVisible();
    const panelBox = (await panel.boundingBox())!;
    const arrow = page.locator("#live-overlay-fixture .arrow");
    const arrowBox = (await arrow.boundingBox())!;
    const arrowCenterY = arrowBox.y + arrowBox.height / 2;
    expect(arrowCenterY).toBeGreaterThan(panelBox.y);
    expect(arrowCenterY).toBeLessThan(panelBox.y + panelBox.height);
    await page.touchscreen.tap(panelBox.x + panelBox.width - 2, arrowCenterY);
    expect(
      await page.evaluate(
        () =>
          (
            window as unknown as {
              overlayFixture: { arrowActivations: number };
            }
          ).overlayFixture.arrowActivations,
      ),
    ).toBe(0);
    const inputBox = (await live.locator(".volume-slider").boundingBox())!;
    await page.touchscreen.tap(
      inputBox.x + inputBox.width / 2,
      inputBox.y + inputBox.height / 4,
    );
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                overlayFixture: { video: HTMLVideoElement };
              }
            ).overlayFixture.video.volume,
        ),
      )
      .toBeGreaterThan(0.5);
    expect(
      await page.evaluate(
        () =>
          (
            window as unknown as {
              overlayFixture: { arrowActivations: number };
            }
          ).overlayFixture.arrowActivations,
      ),
    ).toBe(0);
    await expect(live.locator(".media-surface")).not.toHaveClass(/pannable/);
    await page.mouse.move(0, 899);
    await expect(panel).toBeHidden({ timeout: 4000 });
    expect(
      await panel.evaluate((element) => element.matches(":popover-open")),
    ).toBe(false);
    await arrow.tap();
    expect(
      await page.evaluate(
        () =>
          (
            window as unknown as {
              overlayFixture: { arrowActivations: number };
            }
          ).overlayFixture.arrowActivations,
      ),
    ).toBe(1);
  } finally {
    await context.close();
  }
});

test("volume hover dismissal allows crossing the gap and resets over either control", async ({
  page,
}) => {
  const live = await installOverlay(page, 600);
  const mute = live.locator('[data-control="mute"]');
  const panel = live.locator(".volume-panel");
  await mute.hover();
  const box = (await panel.boundingBox())!;
  const button = (await mute.boundingBox())!;
  await page.mouse.move(box.x + box.width + 4, button.y + button.height / 2);
  await page.waitForTimeout(600);
  await expect(panel).toBeVisible();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(1200);
  await expect(panel).toBeVisible();
  await page.mouse.move(20, 80);
  await page.waitForTimeout(600);
  await mute.hover();
  await page.waitForTimeout(1200);
  await expect(panel).toBeVisible();
  await page.mouse.move(20, 80);
  await expect(panel).toBeHidden({ timeout: 1400 });
  await expect(mute).toBeVisible();
});

test("touching video dismisses volume and the live controls", async ({
  browser,
}) => {
  const context = await browser.newContext({ hasTouch: true });
  try {
    const page = await context.newPage();
    const live = await installOverlay(page, 600);
    await live.locator('[data-control="mute"]').tap();
    const panel = live.locator(".volume-panel");
    await expect(panel).toBeVisible();
    await page.touchscreen.tap(100, 100);
    await expect(panel).toBeHidden();
    await expect(live.locator('[data-control="mute"]')).toBeHidden();
  } finally {
    await context.close();
  }
});

test("an open volume panel follows viewport scrolling and closes on removal", async ({
  page,
}) => {
  const live = await installOverlay(page, 768);
  await live.locator('[data-control="mute"]').hover();
  const panel = live.locator(".volume-panel");
  await expect(panel).toBeVisible();
  await page.locator("#live-overlay-fixture").evaluate((element) => {
    element.style.position = "absolute";
    document.body.style.height = "1800px";
  });
  await page.evaluate(() => window.scrollTo(0, 20));
  await expect
    .poll(async () => {
      const mute = (await live.locator('[data-control="mute"]').boundingBox())!;
      const box = (await panel.boundingBox())!;
      return mute.x - box.x - box.width;
    })
    .toBeCloseTo(8, 1);
  await live.evaluate((element) => element.remove());
  await expect(page.locator(":popover-open")).toHaveCount(0);
});

test("single video click dismisses hovered controls until a new hover or activation", async ({
  page,
}) => {
  const live = await installOverlay(page, 600);
  const mute = live.locator('[data-control="mute"]');
  await page.mouse.move(100, 100);
  await expect(mute).toBeVisible();
  await page.mouse.click(100, 100);
  await expect(mute).toBeHidden();
  await page.mouse.move(130, 110);
  await page.waitForTimeout(300);
  await expect(mute).toBeHidden();
  await page.waitForTimeout(200);
  await page.mouse.click(130, 110);
  await expect(mute).toBeVisible();
  await page.waitForTimeout(500);
  await page.mouse.click(130, 110);
  await expect(mute).toBeHidden();
  await page.mouse.move(10, 850);
  await page.mouse.move(150, 100);
  await expect(mute).toBeVisible();
  await live.locator('[data-control="mute"]').click();
  await expect(mute).toBeVisible();
});

test.describe("live surface touch toggle", () => {
  test.use({ hasTouch: true });
  test("completed touch toggles once, while double tap zoom hides without a single-tap reveal", async ({
    page,
  }) => {
    const live = await installOverlay(page, 600);
    const mute = live.locator('[data-control="mute"]');
    await page.touchscreen.tap(100, 100);
    await expect(mute).toBeHidden();
    await page.waitForTimeout(500);
    await page.touchscreen.tap(100, 100);
    await expect(mute).toBeVisible();
    await page.waitForTimeout(500);
    await page.touchscreen.tap(100, 100);
    await page.touchscreen.tap(100, 100);
    await expect(live.locator(".media-surface")).toHaveAttribute(
      "style",
      /scale\(2\)/,
    );
    await expect(mute).toBeHidden();
    await page.waitForTimeout(600);
    await expect(mute).toBeHidden();
  });
});

test("desktop double-click zoom hides controls and consumes the pending single click", async ({
  page,
}) => {
  const live = await installOverlay(page, 600);
  const mute = live.locator('[data-control="mute"]');
  await live
    .locator(".media-surface")
    .dblclick({ position: { x: 100, y: 100 } });
  await expect(live.locator(".media-surface")).toHaveAttribute(
    "style",
    /scale\(2\)/,
  );
  await expect(mute).toBeHidden();
  await page.waitForTimeout(600);
  await expect(mute).toBeHidden();
  await page.mouse.move(110, 110);
  await expect(mute).toBeHidden();
  await page.mouse.click(110, 110);
  await expect(mute).toBeVisible();
});

for (const width of [320, 480, 1024]) {
  test(`source and connecting pills stay inside the video at ${width}px`, async ({
    page,
  }) => {
    const live = await installOverlay(page, width);
    for (const connecting of [false, true]) {
      await live.evaluate((el, connecting) => {
        const presentation = el as HTMLElement & {
          selected?: string;
          lowLatencyHls: boolean;
          requestUpdate(): void;
        };
        presentation.selected = connecting ? undefined : "fallback";
        presentation.lowLatencyHls = true;
        presentation.requestUpdate();
      }, connecting);
      const badge = live.locator(".source-indicator");
      await expect(badge).toBeVisible();
      await expect(badge).toContainText(connecting ? "Connecting" : "HLS");
      const bounds = (await live.locator(".viewport").boundingBox())!;
      const pill = (await badge.boundingBox())!;
      expect(pill.x).toBeGreaterThanOrEqual(bounds.x);
      expect(pill.x + pill.width).toBeLessThanOrEqual(
        bounds.x + bounds.width - 7,
      );
      expect(pill.y).toBeGreaterThanOrEqual(bounds.y);
      expect(pill.y + pill.height).toBeLessThanOrEqual(
        bounds.y + bounds.height,
      );
      expect(
        await badge
          .locator(".badge")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
    }
  });
}
