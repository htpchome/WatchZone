import { expect, test } from "@playwright/test";

interface RecordingFixture {
  finish(): void;
  external(recording: boolean): void;
  visibility(visible: boolean): void;
  support(supported: boolean): void;
  available(available: boolean): void;
  unchangedVideo(): boolean;
  requests: { recording: boolean }[];
}
declare global {
  interface Window {
    recordingFixture: RecordingFixture;
  }
}

test("recording toggle shares the live rail, confirms commands and hides with controls", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const controlsPath = "/src/stage/camera-presentation/controls-overlay.ts";
    const runtimePath = "/src/stage/camera-presentation/runtime.controller.ts";
    const tokensPath = "/src/styles/theme-tokens.ts";
    const [{ CameraRuntimeController }, { themeTokens }] = await Promise.all([
      import(runtimePath),
      import(tokensPath),
      import(controlsPath),
    ]);
    const host = document.createElement("div");
    host.id = "recording-fixture";
    host.style.cssText =
      "position:fixed;inset:20px;background:black;--wzc-media-overlay-color:white;--wzc-color-primary:rgb(0,154,199)";
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent =
      themeTokens.cssText +
      "wzc-camera-controls{position:absolute;right:0;top:0;width:44px;height:100%}";
    const video = document.createElement("video");
    const controls = document.createElement(
      "wzc-camera-controls",
    ) as unknown as HTMLElement & Record<string, unknown>;
    Object.assign(controls, { visible: true, fullscreenSupported: true });
    let snapshot = {
      entity_id: "camera.front",
      available: true,
      provider: "example",
      supported: true,
      suspended: false,
      resume_at: null,
      recording_supported: true,
      recording: false,
      recording_available: true,
    };
    let publish: (value: typeof snapshot) => void = () => undefined;
    let settle: (() => void) | undefined;
    const requests: { recording: boolean }[] = [];
    const controller = new CameraRuntimeController({
      addController: () => undefined,
      requestUpdate: () => {
        Object.assign(controls, {
          recordingSupported: controller.snapshot?.recording_supported === true,
          recordingActive: controller.snapshot?.recording === true,
          recordingPending: controller.recordingPending,
          recordingAvailable: controller.snapshot?.recording_available === true,
        });
      },
    });
    controls.addEventListener("camera-control", (event) => {
      if ((event as CustomEvent).detail.action === "recording")
        void controller.setRecording(!controller.snapshot?.recording);
    });
    root.append(style, video, controls);
    document.body.replaceChildren(host);
    controller.hostConnected();
    controller.configure(
      {
        identity: {},
        callWS: async (message: { recording: boolean }) => {
          requests.push(message);
          await new Promise<void>((resolve) => {
            settle = resolve;
          });
          snapshot = { ...snapshot, recording: message.recording };
          publish(snapshot);
          return snapshot;
        },
        subscribeMessage: async (callback: typeof publish) => {
          publish = callback;
          callback(snapshot);
          return () => undefined;
        },
        resolveUrl: (path: string) => path,
      },
      "camera.front",
    );
    window.recordingFixture = {
      finish: () => settle?.(),
      external: (recording) => {
        snapshot = { ...snapshot, recording };
        publish(snapshot);
      },
      visibility: (visible) => {
        controls.visible = visible;
      },
      support: (supported) =>
        publish({ ...snapshot, recording_supported: supported }),
      available: (available) =>
        publish({ ...snapshot, recording_available: available }),
      unchangedVideo: () => root.querySelector("video") === video,
      requests,
    };
  });
  const rail = page.locator("#recording-fixture wzc-camera-controls");
  const toggle = rail.locator('button[data-control="recording"]');
  const snapshot = rail.locator('button[data-control="snapshot"]');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute(
    "aria-label",
    "Start on-demand recording",
  );
  const recordBox = (await toggle.boundingBox())!;
  const snapshotBox = (await snapshot.boundingBox())!;
  expect(snapshotBox.y - recordBox.y - recordBox.height).toBe(8);
  expect(recordBox.width).toBe(44);
  await page.evaluate(() => window.recordingFixture.external(true));
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(() => window.recordingFixture.requests.length),
  ).toBe(0);
  await page.evaluate(() => window.recordingFixture.external(false));
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toBeDisabled();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => window.recordingFixture.finish());
  await expect(toggle).toBeEnabled();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveAttribute(
    "aria-label",
    "Stop on-demand recording",
  );
  await toggle.hover();
  await expect(toggle.locator("svg")).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.evaluate(() => window.recordingFixture.visibility(false));
  await expect(toggle).toBeHidden();
  await expect(snapshot).toBeHidden();
  await page.evaluate(() => window.recordingFixture.visibility(true));
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await page.evaluate(() => window.recordingFixture.finish());
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(
    await page.evaluate(() =>
      window.recordingFixture.requests.map((request) => request.recording),
    ),
  ).toEqual([true, false]);
  expect(
    await page.evaluate(() => window.recordingFixture.unchangedVideo()),
  ).toBe(true);
  await page.evaluate(() => window.recordingFixture.available(false));
  await expect(toggle).toBeDisabled();
  await page.evaluate(() => window.recordingFixture.support(false));
  await expect(toggle).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the actual live camera routes recording intent to its runtime without changing presentation", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const viewPath = "/src/stage/camera-presentation/camera-view.ts";
    const contextPath = "/src/stage/camera-session-context.ts";
    const tokensPath = "/src/styles/theme-tokens.ts";
    const [{ CameraSessionContext }, { themeTokens }] = await Promise.all([
      import(contextPath),
      import(tokensPath),
      import(viewPath),
    ]);
    const host = document.createElement("div");
    host.id = "real-recording-view";
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent =
      themeTokens.cssText +
      "wzc-camera-view { display:block;width:640px;height:360px }";
    const view = document.createElement("wzc-camera-view");
    let state = {
      entity_id: "camera.front",
      available: true,
      provider: "example",
      supported: false,
      suspended: false,
      resume_at: null,
      recording_supported: true,
      recording: false,
      recording_available: true,
    };
    const requests: { recording: boolean }[] = [];
    Object.assign(view, {
      active: true,
      interactionActive: true,
      connect: true,
      available: false,
      entityId: "camera.front",
      cameraSession: new CameraSessionContext(),
      api: {
        identity: {},
        subscribeMessage: async (
          callback: (snapshot: typeof state) => void,
        ) => {
          callback(state);
          return () => undefined;
        },
        callWS: async (message: { type: string; recording: boolean }) => {
          if (message.type !== "camera_optics/camera/recording/set")
            throw new Error("Unexpected live command");
          requests.push(message);
          state = { ...state, recording: message.recording };
          return state;
        },
        resolveUrl: (path: string) => path,
      },
    });
    root.append(style, view);
    document.body.replaceChildren(host);
    window.recordingFixture = {
      requests,
      finish: () => undefined,
      external: () => undefined,
      visibility: () => undefined,
      support: () => undefined,
      available: () => undefined,
      unchangedVideo: () => true,
    };
  });
  const view = page.locator("#real-recording-view wzc-camera-view");
  const presentation = await view.locator("wzc-camera-live").elementHandle();
  await view.hover();
  const toggle = view.locator('button[data-control="recording"]');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(
    await page.evaluate(() =>
      window.recordingFixture.requests.map((request) => request.recording),
    ),
  ).toEqual([true, false]);
  expect(await presentation!.evaluate((element) => element.isConnected)).toBe(
    true,
  );
});
