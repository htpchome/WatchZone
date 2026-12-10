import { expect, test, type Page, type Locator } from "@playwright/test";
import type { MediaSessionRequest } from "../../src/core/media-session-manager";

interface RecordingFixture {
  finish(): void;
  external(recording: boolean): void;
  visibility(visible: boolean): void;
  support(supported: boolean): void;
  available(available: boolean): void;
  unchangedVideo(): boolean;
  requests: { recording: boolean; duration_seconds?: number }[];
}
declare global {
  interface Window {
    recordingFixture: RecordingFixture;
    installRecordingFixture(): void;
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
      "wzc-camera-controls{position:absolute;right:0;top:0;width:100%;height:100%}";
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

async function installLiveRecording(page: Page, grouped = false) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async (grouped) => {
    const viewPath = "/src/stage/camera-presentation/camera-view.ts";
    const contextPath = "/src/stage/camera-session-context.ts";
    const tokensPath = "/src/styles/theme-tokens.ts";
    const managerPath = "/src/core/media-session-manager.ts";
    const constantsPath = "/src/core/constants.ts";
    const [
      { CameraSessionContext },
      { themeTokens },
      { getMediaSessionManager },
      { PTZ_TAG },
    ] = await Promise.all([
      import(contextPath),
      import(tokensPath),
      import(managerPath),
      import(constantsPath),
      import(viewPath),
    ]);
    if (grouped) {
      const groupPath = "/src/stage/modules/camera/camera-group-view.ts";
      await import(groupPath);
    }
    window.installRecordingFixture = () => {
      let finishLoading: () => void = () => undefined;
      const loading = new Promise<void>((resolve) => {
        finishLoading = resolve;
      });
      const manager = getMediaSessionManager();
      const acquire = manager.acquire.bind(manager);
      manager.acquire = (request: MediaSessionRequest) =>
        acquire({
          ...request,
          factory: async () => {
            await loading;
            const video = document.createElement("video");
            video.play = async () => undefined;
            video.pause = () => undefined;
            return {
              video,
              transport: "hls_native",
              close: () => video.remove(),
            };
          },
        });
      const host = document.createElement("div");
      host.id = "real-recording-view";
      const root = host;
      const style = document.createElement("style");
      style.textContent =
        themeTokens.cssText.replaceAll(":host", "#real-recording-view") +
        "wzc-camera-view, wzc-camera-group-view { display:block;width:640px;height:360px }";
      const view = document.createElement(
        grouped ? "wzc-camera-group-view" : "wzc-camera-view",
      );
      const cameraSession = new CameraSessionContext();
      cameraSession.setOverlayAction(
        {},
        {
          action: PTZ_TAG,
          active: false,
          entityId: "camera.front",
          icon: "ptz",
          label: "Expand PTZ controls",
          activate: () => undefined,
        },
      );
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
        available: true,
        overlayVisible: true,
        entityId: "camera.front",
        cameraSession,
        ...(grouped
          ? {
              cameras: ["front", "back"].map((name) => ({
                available: true,
                connection: "hls",
                entityId: `camera.${name}`,
                label: name,
                lowLatencyHls: false,
                startUnmutedPcTablet: false,
                startUnmutedPhone: false,
              })),
            }
          : {}),
        api: {
          identity: {},
          subscribeMessage: async (
            callback: (snapshot: typeof state) => void,
            message: { entity_id: string },
          ) => {
            callback({ ...state, entity_id: message.entity_id });
            return () => undefined;
          },
          callWS: async (message: {
            type: string;
            recording: boolean;
            entity_id: string;
          }) => {
            if (message.type !== "camera_optics/camera/recording/set")
              throw new Error("Unexpected live command");
            requests.push(message);
            state = { ...state, recording: message.recording };
            return { ...state, entity_id: message.entity_id };
          },
          resolveUrl: (path: string) => path,
        },
      });
      root.append(style, view);
      const card = document.querySelector("camera-optics-card") as HTMLElement;
      card.style.display = "none";
      document.body.append(host);
      window.recordingFixture = {
        requests,
        finish: () => finishLoading(),
        external: () => undefined,
        visibility: () => undefined,
        support: () => undefined,
        available: () => undefined,
        unchangedVideo: () => true,
      };
    };
    return true;
  }, grouped);
  await page.evaluate(() => {
    window.installRecordingFixture();
    return true;
  });
}

async function openRecording(view: Locator) {
  await view.hover();
  const more = view.locator(".more-toggle");
  if (
    (await more.isVisible()) &&
    (await more.getAttribute("aria-expanded")) !== "true"
  )
    await more.click();
  await view.locator('button[data-control="recording"]').click();
}

test("the actual live camera waits for media before showing the complete control rail", async ({
  page,
}) => {
  await installLiveRecording(page);
  const view = page.locator("#real-recording-view wzc-camera-view");
  const presentation = await view.locator("wzc-camera-live").elementHandle();
  await expect(view.locator("wzc-camera-controls")).toBeAttached();
  await expect(view.locator("wzc-camera-controls")).toHaveJSProperty(
    "recordingSupported",
    true,
  );
  await expect(view.locator("wzc-camera-controls")).toHaveJSProperty(
    "mediaAvailable",
    false,
  );
  await expect(view.locator("wzc-camera-controls button")).toHaveCount(0);
  await page.evaluate(() => window.recordingFixture.finish());
  await view.hover();
  await view.locator(".more-toggle").click();
  const toggle = view.locator('button[data-control="recording"]');
  await expect(toggle).toBeVisible();
  await expect(view.locator('button[data-control="wzc-ptz"]')).toBeVisible();
  await expect(view.locator('button[data-control="snapshot"]')).toBeVisible();
  await toggle.click();
  const dialog = page.locator("wzc-camera-recording-dialog dialog:visible");
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => window.recordingFixture.requests)).toEqual(
    [],
  );
  await dialog.getByRole("button", { name: "2 Min", exact: true }).click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(() => window.recordingFixture.requests[0]),
  ).toMatchObject({ recording: true, duration_seconds: 120 });
  await openRecording(view);
  await expect(dialog.getByRole("switch")).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "Stop on-demand recording", exact: true })
    .click();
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

test("custom recording duration resets and dismissal never starts recording", async ({
  page,
}) => {
  await installLiveRecording(page);
  await page.evaluate(() => window.recordingFixture.finish());
  const view = page.locator("#real-recording-view wzc-camera-view");
  await view.hover();
  await view.locator(".more-toggle").click();
  const toggle = view.locator('button[data-control="recording"]');
  const dialog = page.locator("wzc-camera-recording-dialog dialog:visible");
  await toggle.click();
  await dialog.getByRole("switch").check();
  const minutes = dialog.getByRole("spinbutton", {
    name: "Minutes",
    exact: true,
  });
  await minutes.fill("7");
  await minutes.press("Enter");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await openRecording(view);
  await expect(dialog.getByRole("switch")).not.toBeChecked();
  await dialog.getByRole("switch").check();
  await expect(minutes).toHaveValue("01");
  await minutes.fill("7");
  await minutes.press("Tab");
  await dialog.getByRole("button", { name: "Start", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(
    await page.evaluate(() => window.recordingFixture.requests),
  ).toMatchObject([{ recording: true, duration_seconds: 420 }]);
});

for (const platform of ["iOS", "Android"] as const) {
  test(`${platform} recording sheet swipe stays dismissed and presets remain usable`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant"
            : "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant",
      });
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform },
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
      Object.assign(window, { externalApp: {} });
    }, platform);
    await installLiveRecording(page);
    await page.locator("#real-recording-view").evaluate((element) => {
      const style = document.createElement("style");
      style.textContent =
        "wzc-camera-view {width:360px!important;height:240px!important}";
      element.append(style);
    });
    await page.evaluate(() => window.recordingFixture.finish());
    const view = page.locator("#real-recording-view wzc-camera-view");
    await view.hover();
    await view.locator(".more-toggle").click();
    const toggle = view.locator('button[data-control="recording"]');
    const dialog = page.locator("wzc-camera-recording-dialog dialog:visible");
    await toggle.click();
    await expect(dialog).toHaveClass(/wzc-phone-bottom-sheet/);
    await dialog.locator(".wzc-bottom-sheet-handle").evaluate((handle) => {
      const box = handle.getBoundingClientRect();
      const options = {
        bubbles: true,
        composed: true,
        pointerId: 7,
        pointerType: "touch",
        button: 0,
        clientX: box.x + box.width / 2,
      };
      for (const [type, dy] of [
        ["pointerdown", 10],
        ["pointermove", 240],
        ["pointerup", 240],
      ] as const)
        handle.dispatchEvent(
          new PointerEvent(type, { ...options, clientY: box.y + dy }),
        );
    });
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(350);
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.recordingFixture.requests)).toEqual(
      [],
    );
    await openRecording(view);
    await dialog.getByRole("button", { name: "5 Min", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => window.recordingFixture.requests))
      .toMatchObject([{ recording: true, duration_seconds: 300 }]);
  });
}

test("one grouped dialog applies the chosen duration to both visible cameras", async ({
  page,
}) => {
  await installLiveRecording(page, true);
  await page.evaluate(() => window.recordingFixture.finish());
  const view = page.locator("#real-recording-view wzc-camera-group-view");
  const rail = view.locator(".group-controls");
  await view.hover();
  const more = rail.locator(".more-toggle");
  if (await more.isVisible()) await more.click();
  const toggle = rail.locator('button[data-control="recording"]');
  await toggle.click();
  const dialog = page.locator("wzc-camera-recording-dialog dialog:visible");
  await expect(dialog).toHaveCount(1);
  await dialog.getByRole("button", { name: "2 Min", exact: true }).click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(() => window.recordingFixture.requests),
  ).toMatchObject([
    { entity_id: "camera.front", recording: true, duration_seconds: 120 },
    { entity_id: "camera.back", recording: true, duration_seconds: 120 },
  ]);
  await view.hover();
  if (
    (await more.isVisible()) &&
    (await more.getAttribute("aria-expanded")) !== "true"
  )
    await more.click();
  await toggle.click();
  await dialog
    .getByRole("button", { name: "Stop on-demand recording", exact: true })
    .click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(
    await page.evaluate(() =>
      window.recordingFixture.requests.map((r) => r.recording),
    ),
  ).toEqual([true, true, false, false]);
});
