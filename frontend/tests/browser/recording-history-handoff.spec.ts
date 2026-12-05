import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { CameraLivePresentation } from "../../src/stage/camera-presentation/live/presentation";

const recording = readFileSync(
  new URL("./fixtures/live-presentation.mp4", import.meta.url),
);

test("live history changes presentation bounds without moving or restarting the native video", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/handoff-recording.mp4", (route) =>
    route.fulfill({ contentType: "video/mp4", body: recording }),
  );
  await page.goto("/");
  await page.evaluate(async () => {
    const presentationPath =
      "/src/stage/camera-presentation/live/presentation.ts";
    const handoffPath =
      "/src/stage/camera-presentation/live/presentation-handoff.ts";
    const stylesPath = "/src/stage/camera-presentation/camera-view.styles.ts";
    const tokensPath = "/src/styles/theme-tokens.ts";
    const [
      ,
      { CameraPresentationHandoff },
      { cameraViewStyles },
      { themeTokens },
    ] = await Promise.all([
      import(presentationPath),
      import(handoffPath),
      import(stylesPath),
      import(tokensPath),
    ]);
    document.body.style.cssText = "margin:0;background:white";
    const owner = document.createElement("div");
    owner.style.cssText =
      "position:fixed;left:20px;top:20px;width:640px;height:360px";
    const root = owner.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = themeTokens.cssText + cameraViewStyles.cssText;
    const slot = document.createElement("div");
    slot.className = "camera";
    const live = document.createElement(
      "wzc-camera-live",
    ) as CameraLivePresentation;
    live.className = "live-presentation";
    const video = document.createElement("video");
    video.src = "/handoff-recording.mp4";
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    live.available = true;
    live.selected = "fallback";
    live.fallbackVideo = video;
    live.muted = true;
    live.controlsEnabled = false;
    live.transport = "hls_mse";
    slot.append(live);
    root.append(style, slot);
    document.body.replaceChildren(owner);
    await live.updateComplete;
    await video.play();
    const parent = live.parentNode;
    let removals = 0;
    new MutationObserver((records) => {
      for (const record of records)
        if ([...record.removedNodes].includes(live)) removals++;
    }).observe(slot, { childList: true });
    const mediaEvents: string[] = [];
    for (const event of ["pause", "emptied", "loadstart"])
      video.addEventListener(event, () => mediaEvents.push(event));
    const cover = document.createElement("div");
    cover.popover = "manual";
    cover.style.cssText =
      "position:fixed;inset:0;margin:0;width:100%;height:100%;border:0;padding:0;background:white";
    const target = document.createElement("div");
    target.style.cssText =
      "position:absolute;left:100px;top:100px;width:500px;height:260px";
    cover.append(target);
    document.body.append(cover);
    const state = {
      owner,
      live,
      video,
      cover,
      target,
      parent,
      mediaEvents,
      lease: undefined as
        InstanceType<typeof CameraPresentationHandoff> | undefined,
      removals: () => removals,
      open: async () => {
        cover.showPopover();
        state.lease = new CameraPresentationHandoff(
          live,
          slot,
          target,
          () => undefined,
        );
        await state.lease.ready;
        await state.lease.transition("target");
      },
      close: async () => {
        await state.lease!.transition("source");
        await state.lease!.release();
        cover.hidePopover();
      },
      mountHistory: async () => {
        const historyPath =
          "/src/features/media-viewer/recording-history/index.ts";
        await import(historyPath);
        const contractPath = "/src/core/recording-history.ts";
        const { RECORDING_HISTORY_CLOSE_EVENT } = await import(contractPath);
        cover.remove();
        owner.style.cssText =
          "position:fixed;left:20px;top:20px;width:500px;height:700px";
        const history = document.createElement(
          "wzc-recording-history",
        ) as HTMLElement & {
          api: unknown;
          request: unknown;
          updateComplete: Promise<boolean>;
        };
        const today = new Date().toISOString().slice(0, 10);
        history.api = {
          locale: { language: "en", time_zone: "UTC" },
          callWS: async () => ({ items: [] }),
        };
        history.request = {
          anchor: owner,
          initialView: "timeline",
          binding: {
            snapshot: () => ({
              entityId: "camera.front",
              cameraLabel: "Native camera",
              selectedDate: today,
              availableDates: [],
              hours: [],
              loading: false,
            }),
            subscribe: () => () => undefined,
            selectDate: () => undefined,
          },
          livePort: {
            attach: (host: HTMLElement) =>
              new CameraPresentationHandoff(live, slot, host, () => undefined),
          },
        };
        history.addEventListener(RECORDING_HISTORY_CLOSE_EVENT, () =>
          history.remove(),
        );
        root.append(history);
        await history.updateComplete;
      },
    };
    (window as unknown as { handoffFixture: typeof state }).handoffFixture =
      state;
  });

  const read = () =>
    page.evaluate(() => {
      const state = (
        window as unknown as {
          handoffFixture: {
            live: HTMLElement;
            video: HTMLVideoElement;
            parent: Node;
            removals(): number;
            mediaEvents: string[];
          };
        }
      ).handoffFixture;
      return {
        sameParent: state.live.parentNode === state.parent,
        time: state.video.currentTime,
        frames: state.video.getVideoPlaybackQuality().totalVideoFrames,
        paused: state.video.paused,
        ready: state.video.readyState,
        removals: state.removals(),
        events: state.mediaEvents,
      };
    });
  await expect.poll(async () => (await read()).ready).toBeGreaterThanOrEqual(2);
  for (let index = 0; index < 3; index++) {
    const initial = await read();
    await page.evaluate(() =>
      (
        window as unknown as { handoffFixture: { open(): Promise<void> } }
      ).handoffFixture.open(),
    );
    const promoted = await page.locator("wzc-camera-live").boundingBox();
    expect(promoted?.x).toBeCloseTo(100, 0);
    expect(promoted?.width).toBeCloseTo(500, 0);
    await expect
      .poll(async () => (await read()).frames)
      .toBeGreaterThan(initial.frames);
    expect(await read()).toMatchObject({
      sameParent: true,
      paused: false,
      removals: 0,
      events: [],
    });
    // Simulate the original slot changing columns while history is open.
    await page.evaluate(() => {
      const { owner } = (
        window as unknown as { handoffFixture: { owner: HTMLElement } }
      ).handoffFixture;
      owner.style.left = "40px";
      owner.style.width = "360px";
      owner.style.height = "240px";
    });
    await page.evaluate(() =>
      (
        window as unknown as { handoffFixture: { close(): Promise<void> } }
      ).handoffFixture.close(),
    );
    const restored = await page.locator("wzc-camera-live").boundingBox();
    expect(restored?.x).toBeCloseTo(40, 0);
    expect(restored?.width).toBeCloseTo(360, 0);
    expect(restored?.height).toBeCloseTo(240, 0);
    expect(await read()).toMatchObject({
      sameParent: true,
      paused: false,
      removals: 0,
      events: [],
    });
  }
  await page.evaluate(() =>
    (
      window as unknown as { handoffFixture: { mountHistory(): Promise<void> } }
    ).handoffFixture.mountHistory(),
  );
  const history = page.locator("wzc-recording-history");
  await expect(history.locator("dialog")).toBeVisible();
  await expect
    .poll(async () => {
      const live = (await page.locator("wzc-camera-live").boundingBox())!;
      const target = (await history.locator(".live-host").boundingBox())!;
      return Math.abs(live.height - target.height);
    })
    .toBeLessThan(1);
  const handle = history.getByRole("slider", {
    name: "Camera stage height",
    exact: true,
  });
  const media = history.locator(".media");
  const initialHeight = (await media.boundingBox())!.height;
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    grip.x + grip.width / 2,
    grip.y + grip.height / 2 + 40,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await media.boundingBox())!.height)
    .toBeGreaterThan(initialHeight + 10);
  await history.getByRole("button", { name: "Close", exact: true }).click();
  await expect(history).toHaveCount(0);
  expect(await read()).toMatchObject({
    sameParent: true,
    paused: false,
    removals: 0,
    events: [],
  });
  await page
    .locator("wzc-camera-live")
    .screenshot({ path: testInfo.outputPath("restored-live-video.png") });
});
