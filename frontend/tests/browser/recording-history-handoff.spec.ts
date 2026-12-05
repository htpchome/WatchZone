import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { CameraView } from "../../src/stage/camera-presentation/camera-view";
import type { CameraLivePresentation } from "../../src/stage/camera-presentation/live/presentation";
import type { CameraSessionContext } from "../../src/stage/camera-session-context";
const recording = readFileSync(
  new URL("./fixtures/live-presentation.mp4", import.meta.url),
);

test("main camera retains its attached native live video while timeline footage plays", async ({
  page,
}) => {
  await page.route("**/retained-native.mp4", (route) =>
    route.fulfill({ body: recording, contentType: "video/mp4" }),
  );
  await page.goto("/");
  await page.evaluate(async () => {
    const cameraPath = "/src/stage/camera-presentation/camera-view.ts";
    const contextPath = "/src/stage/camera-session-context.ts";
    const managerPath = "/tests/test-media-session-manager.ts";
    const tokenPath = "/src/styles/theme-tokens.ts";
    const constantsPath = "/src/core/constants.ts";
    const { CAMERA_STAGE_SIZE_CHANGE_EVENT } = await import(constantsPath);
    const [
      { CameraSessionContext },
      { TestMediaSessionManager, installTestMediaSessionManager },
      { themeTokens },
    ] = await Promise.all([
      import(contextPath),
      import(managerPath),
      import(tokenPath),
    ]);
    await import(cameraPath);
    const native = document.createElement("video");
    native.src = "/retained-native.mp4";
    native.loop = true;
    native.muted = true;
    native.playsInline = true;
    installTestMediaSessionManager(
      new TestMediaSessionManager(
        async () => ({ close() {} }),
        async () => ({ video: native, transport: "hls_mse", close() {} }),
      ),
    );
    const style = document.createElement("style");
    style.textContent = themeTokens.cssText;
    const owner = document.createElement("div");
    const root = owner.attachShadow({ mode: "open" });
    root.append(style);
    const context = new CameraSessionContext();
    const camera = document.createElement("wzc-camera-view") as CameraView;
    camera.style.cssText =
      "display:block;position:relative;width:640px;height:360px";
    camera.active = true;
    camera.connect = true;
    camera.available = true;
    camera.entityId = "camera.front";
    camera.cameraSession = context;
    camera.api = {
      identity: { subscribeMessage: async () => () => undefined },
      callWS: async <T>() => undefined as T,
      resolveUrl: (path: string) => path,
      subscribeMessage: async () => () => undefined,
    };
    root.append(camera);
    document.body.replaceChildren(owner);
    camera.addEventListener(CAMERA_STAGE_SIZE_CHANGE_EVENT, (event) => {
      const detail = (
        event as CustomEvent<{ heightRatio: number; resized: boolean }>
      ).detail;
      camera.stageHeightRatio = detail.heightRatio;
      camera.stageResized = detail.resized;
    });
    await camera.updateComplete;
    (window as unknown as { retained: unknown }).retained = {
      camera,
      context,
      native,
      owner: {},
      events: [],
    };
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = (
          window as unknown as { retained: { native: HTMLVideoElement } }
        ).retained;
        return state.native.readyState;
      }),
    )
    .toBeGreaterThanOrEqual(2);
  await page.evaluate(async () => {
    const s = (window as unknown as { retained: NativeState }).retained;
    await s.native.play();
    s.live = s.camera.shadowRoot!.querySelector(
      "wzc-camera-live",
    ) as CameraLivePresentation;
    s.parent = s.live.parentNode;
    for (const event of ["pause", "emptied", "loadstart"])
      s.native.addEventListener(event, () => s.events.push(event));
    const start = 1_000;
    s.context.recordingPlayback!.present("camera.front", s.owner, {
      timestamp: start + 1,
      scrubbing: false,
      request: {
        id: "native-recording",
        kind: "video",
        preferredTransport: "file",
        presentation: "recording",
        title: "Recording",
        sources: [
          {
            url: "/retained-native.mp4",
            transport: "file",
            content_type: "video/mp4",
          },
        ],
        timeline: {
          entityId: "camera.front",
          camera: "front",
          selectionStartTime: start,
          selectionEndTime: start + 12,
          selectionSpans: [{ startTime: start, endTime: start + 12 }],
          startTime: start,
          endTime: start + 12,
          availableStartTime: start,
          availableEndTime: start + 12,
          spans: [{ startTime: start, endTime: start + 12, mediaOffset: 0 }],
          markers: [],
        },
      },
    });
  });
  await expect(page.locator("wzc-recording-stage")).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("wzc-recording-stage video")
        .evaluate((v: HTMLVideoElement) => v.readyState),
    )
    .toBeGreaterThanOrEqual(2);
  const coveredTime = await page.evaluate(
    () =>
      (window as unknown as { retained: NativeState }).retained.native
        .currentTime,
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { retained: NativeState }).retained.native
            .currentTime,
      ),
    )
    .toBeGreaterThan(coveredTime);
  expect(
    await page.evaluate(() => {
      const s = (window as unknown as { retained: NativeState }).retained;
      return {
        same: s.live!.parentNode === s.parent,
        paused: s.native.paused,
        events: s.events,
        popovers: document.querySelectorAll("[popover]").length,
      };
    }),
  ).toEqual({ same: true, paused: false, events: [], popovers: 0 });
  const grip = page.locator("wzc-camera-view .stage-resize-handle");
  await expect(grip).toBeVisible();
  await grip.hover();
  const gripBounds = await grip.boundingBox();
  const stage = page.locator("wzc-camera-view .camera");
  const initialBounds = await stage.boundingBox();
  expect(gripBounds).not.toBeNull();
  expect(initialBounds).not.toBeNull();
  await page.mouse.move(
    gripBounds!.x + gripBounds!.width / 2,
    gripBounds!.y + gripBounds!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    gripBounds!.x + gripBounds!.width / 2,
    gripBounds!.y + gripBounds!.height / 2 + 80,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await stage.boundingBox())!.height)
    .toBeGreaterThan(initialBounds!.height + 50);
  await expect(grip).toHaveAttribute("aria-valuenow", /^(6[5-9]|[7-9]\d|100)$/);
  await page.evaluate(() => {
    const s = (window as unknown as { retained: NativeState }).retained;
    s.context.recordingPlayback!.present("camera.front", s.owner, {
      timestamp: 0,
      scrubbing: false,
    });
  });
  await expect(
    page
      .locator("wzc-recording-stage")
      .getByText("No recording.", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator("wzc-recording-stage video")
        .evaluate((video) => (video as HTMLVideoElement).paused),
    )
    .toBe(true);
  await page.evaluate(() => {
    const s = (window as unknown as { retained: NativeState }).retained;
    s.context.recordingPlayback!.release(s.owner);
  });
  await expect(page.locator("wzc-recording-stage")).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      const s = (window as unknown as { retained: NativeState }).retained;
      return {
        same: s.live!.parentNode === s.parent,
        paused: s.native.paused,
        events: s.events,
      };
    }),
  ).toEqual({ same: true, paused: false, events: [] });
});
interface NativeState {
  camera: CameraView;
  context: CameraSessionContext;
  native: HTMLVideoElement;
  owner: object;
  events: string[];
  live?: CameraLivePresentation;
  parent?: Node | null;
}
