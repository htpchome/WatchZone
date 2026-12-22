import { expect, test, type Page, type Locator } from "@playwright/test";
import type { MediaSessionRequest } from "../../src/core/media-session-manager";

interface RecordingFixture {
  finish(): void;
  external(recording: boolean, entityId?: string, endsAt?: string): void;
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
  await expect(toggle).toBeVisible();
  await expect(toggle).toBeDisabled();
  const suspend = rail.locator('button[data-control="suspend"]');
  await expect(suspend).toBeVisible();
  await expect(suspend).toBeDisabled();
  await rail.evaluate((element) => {
    element.style.width = "400px";
    element.style.height = "200px";
  });
  const more = rail.locator(".more-toggle");
  await expect(more).toBeVisible();
  await more.click();
  await expect(toggle).toBeVisible();
  await expect(toggle).toBeDisabled();
  await expect(suspend).toBeVisible();
  await expect(suspend).toBeDisabled();
  await expect(snapshot).toBeEnabled();
  await toggle.evaluate((button: HTMLButtonElement) => button.click());
  expect(
    await page.evaluate(() => window.recordingFixture.requests.length),
  ).toBe(2);
  expect(errors).toEqual([]);
});

async function installLiveRecording(
  page: Page,
  grouped = false,
  module = false,
) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(
    async ({ grouped, module }) => {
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
      const selectionPath = "/src/stage/camera-selection-context.ts";
      const { CameraSelectionContext } = await import(selectionPath);
      if (module) {
        const modulePath = "/src/stage/modules/camera/camera.ts";
        const slideshowPath = "/src/stage/components/slideshow/slideshow.ts";
        const switcherPath =
          "/src/stage/components/camera-switcher/camera-switcher.ts";
        await Promise.all([
          import(modulePath),
          import(slideshowPath),
          import(switcherPath),
        ]);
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
          "wzc-camera, wzc-camera-view, wzc-camera-group-view { display:block;width:var(--fixture-width,640px);height:360px }";
        const view = document.createElement(
          module
            ? "wzc-camera"
            : grouped
              ? "wzc-camera-group-view"
              : "wzc-camera-view",
        );
        const cameraSession = new CameraSessionContext();
        const cameraSelection = new CameraSelectionContext();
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
        const state = {
          entity_id: "camera.front",
          available: true,
          provider: "example",
          supported: grouped,
          suspended: false,
          resume_at: null,
          recording_supported: true,
          recording: false,
          recording_available: true,
          recording_ends_at: null as string | null,
        };
        const states = new Map<string, typeof state>();
        const callbacks = new Map<
          string,
          Set<(snapshot: typeof state) => void>
        >();
        const publish = (snapshot: typeof state) => {
          states.set(snapshot.entity_id, snapshot);
          for (const callback of callbacks.get(snapshot.entity_id) ?? [])
            callback(snapshot);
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
          cameraSelection,
          selectionId: "fixture-camera",
          transition: "none",
          ...(grouped || module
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
              message: { entity_id: string; type: string },
            ) => {
              if (message.type !== "camera_optics/camera/runtime/subscribe")
                return () => undefined;
              const snapshot = states.get(message.entity_id) ?? {
                ...state,
                entity_id: message.entity_id,
              };
              states.set(message.entity_id, snapshot);
              const subscribers = callbacks.get(message.entity_id) ?? new Set();
              callbacks.set(message.entity_id, subscribers);
              subscribers.add(callback);
              callback(snapshot);
              return () => {
                subscribers.delete(callback);
              };
            },
            callWS: async (message: {
              type: string;
              recording: boolean;
              entity_id: string;
              duration_seconds?: number;
            }) => {
              if (message.type !== "camera_optics/camera/recording/set")
                throw new Error("Unexpected live command");
              requests.push(message);
              const snapshot = {
                ...state,
                entity_id: message.entity_id,
                recording: message.recording,
                recording_ends_at:
                  message.recording && message.duration_seconds
                    ? new Date(
                        Date.now() + message.duration_seconds * 1000,
                      ).toISOString()
                    : null,
              };
              publish(snapshot);
              return snapshot;
            },
            resolveUrl: (path: string) => path,
          },
        });
        if (module) {
          for (const [tag, type] of [
            ["wzc-slideshow", "slideshow"],
            ["wzc-camera-switcher", "camera_switcher"],
          ]) {
            const component = document.createElement(tag);
            component.slot = "overlay-top";
            component.setAttribute("data-component-type", type);
            Object.assign(component, {
              cameraSession,
              cameraSelection,
              targetModuleId: "fixture-camera",
            });
            view.append(component);
          }
        }
        if (grouped)
          view.addEventListener("camera-group-mode", (event) => {
            Object.assign(view, {
              mode: (event as CustomEvent<{ mode: string }>).detail.mode,
            });
          });
        root.append(style, view);
        const card = document.querySelector(
          "camera-optics-card",
        ) as HTMLElement;
        card.style.display = "none";
        document.body.append(host);
        window.recordingFixture = {
          requests,
          finish: () => finishLoading(),
          external: (recording, entityId = "camera.front", endsAt) => {
            const snapshot = {
              ...state,
              entity_id: entityId,
              recording,
              recording_ends_at: recording ? (endsAt ?? null) : null,
            };
            publish(snapshot);
          },
          visibility: () => undefined,
          support: () => undefined,
          available: () => undefined,
          unchangedVideo: () => true,
        };
      };
      return true;
    },
    { grouped, module },
  );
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
  const more = view.locator(".more-toggle");
  if (await more.isVisible()) await more.click();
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
  const more = view.locator(".more-toggle");
  if (await more.isVisible()) await more.click();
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
    const more = view.locator(".more-toggle");
    if (await more.isVisible()) await more.click();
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

test("paired views hide Suspend and Record, and solo recording targets only the chosen camera", async ({
  page,
}) => {
  await installLiveRecording(page, true);
  await page.evaluate(() => window.recordingFixture.finish());
  const view = page.locator("#real-recording-view wzc-camera-group-view");
  const rail = view.locator(".group-controls");
  await view.hover();
  const more = rail.locator(".more-toggle");
  if (await more.isVisible()) await more.click();
  await expect(
    rail.locator('[data-control="recording"], [data-control="suspend"]'),
  ).toHaveCount(0);
  await rail.evaluate((element) => {
    for (const action of ["recording", "suspend"])
      element.dispatchEvent(
        new CustomEvent("camera-control", {
          bubbles: true,
          composed: true,
          detail: { action },
        }),
      );
  });
  await expect(view.locator("dialog:visible")).toHaveCount(0);
  expect(await page.evaluate(() => window.recordingFixture.requests)).toEqual(
    [],
  );
  await view.locator(".solo-target").first().click();
  await view.hover();
  if (
    (await more.isVisible()) &&
    (await more.getAttribute("aria-expanded")) !== "true"
  )
    await more.click();
  const record = rail.locator('[data-control="recording"]');
  await expect(rail.locator('[data-control="suspend"]')).toBeVisible();
  await record.click();
  const dialog = view.locator("wzc-camera-recording-dialog dialog:visible");
  await dialog.getByRole("button", { name: "2 Min", exact: true }).click();
  expect(
    await page.evaluate(() => window.recordingFixture.requests),
  ).toMatchObject([
    { entity_id: "camera.front", recording: true, duration_seconds: 120 },
  ]);
  await expect(dialog).toHaveCount(0);
  await view.hover();
  await view.locator(".solo-target").click();
  await expect(
    rail.locator('[data-control="recording"], [data-control="suspend"]'),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => window.recordingFixture.requests.length),
  ).toBe(1);
  await view.locator(".solo-target").nth(1).click();
  await view.hover();
  if (
    (await more.isVisible()) &&
    (await more.getAttribute("aria-expanded")) !== "true"
  )
    await more.click();
  await expect(record).toHaveAttribute("aria-pressed", "false");
  await record.click();
  await dialog.getByRole("button", { name: "5 Min", exact: true }).click();
  expect(
    await page.evaluate(() => window.recordingFixture.requests),
  ).toMatchObject([
    { entity_id: "camera.front", recording: true, duration_seconds: 120 },
    { entity_id: "camera.back", recording: true, duration_seconds: 300 },
  ]);
});

for (const dark of [false, true]) {
  test(`recording preset and Start labels contrast with solid primary buttons in ${dark ? "dark" : "light"} HA themes`, async ({
    page,
  }) => {
    await installLiveRecording(page);
    await page.locator("#real-recording-view").evaluate((host, dark) => {
      // HA's normal foreground belongs on a pale fill and can equal primary.
      // Solid primary actions must use its loud foreground instead.
      (host as HTMLElement).style.cssText = dark
        ? "--primary-color:#78c7e8;--ha-color-on-primary-normal:#78c7e8;--ha-color-on-primary-loud:#10222b;--ha-color-text-primary:#eee;--primary-background-color:#181818;color-scheme:dark"
        : "--primary-color:#008fb7;--ha-color-on-primary-normal:#008fb7;--ha-color-on-primary-loud:#fff;--ha-color-text-primary:#222;--primary-background-color:#fafafa;color-scheme:light";
    }, dark);
    await page.evaluate(() => window.recordingFixture.finish());
    await openRecording(page.locator("#real-recording-view wzc-camera-view"));
    const dialog = page.locator("wzc-camera-recording-dialog dialog:visible");
    const foreground = dark ? "rgb(16, 34, 43)" : "rgb(255, 255, 255)";
    const background = dark ? "rgb(120, 199, 232)" : "rgb(0, 143, 183)";
    for (const name of ["2 Min", "5 Min"]) {
      const button = dialog.getByRole("button", { name, exact: true });
      await expect(button).toHaveCSS("color", foreground);
      await expect(button).toHaveCSS("background-color", background);
    }
    await dialog.getByRole("switch").check();
    const start = dialog.getByRole("button", { name: "Start", exact: true });
    await expect(start).toHaveCSS("color", foreground);
    await expect(start).toHaveCSS("background-color", background);
  });
}

for (const width of [320, 480, 600, 1024]) {
  test(`active recording indicator sits left of Slideshow and dims with controls at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 850 });
    await installLiveRecording(page, false, true);
    await page.locator("#real-recording-view").evaluate((host, width) => {
      const target = host as HTMLElement;
      target.style.setProperty("--fixture-width", `${width}px`);
      target.style.setProperty(
        "--wzc-camera-switcher-inline-size",
        width <= 600 ? "114px" : `${Math.min(224, width * 0.2)}px`,
      );
      target.style.setProperty(
        "--wzc-camera-control-size",
        width <= 480 ? "30px" : width <= 600 ? "36px" : "44px",
      );
    }, width);
    await page.evaluate(() => window.recordingFixture.finish());
    const camera = page.locator("#real-recording-view wzc-camera");
    const indicator = camera.locator(".recording-indicator");
    await expect(indicator).toHaveCount(0);
    await page.evaluate(() => window.recordingFixture.external(true));
    await expect(indicator).toBeVisible();
    await expect(indicator).toHaveClass(/dimmed/);
    await camera.hover();
    await expect(indicator).not.toHaveClass(/dimmed/);
    const slideshow = camera.locator("wzc-slideshow button");
    for (const active of [false, true]) {
      if (active) await slideshow.click();
      const [record, slide, frame] = await Promise.all([
        indicator.boundingBox(),
        slideshow.boundingBox(),
        camera.boundingBox(),
      ]);
      expect(Math.abs(record!.y - slide!.y)).toBeLessThan(1);
      expect(Math.abs(slide!.x - record!.x - record!.width - 8)).toBeLessThan(
        1,
      );
      expect(record!.x).toBeGreaterThanOrEqual(frame!.x + 24);
      const picker = (await camera
        .locator("wzc-camera-switcher")
        .boundingBox())!;
      expect(picker.x + picker.width).toBeLessThanOrEqual(
        frame!.x + frame!.width - 24,
      );
    }
    await indicator.click();
    const dialog = page.locator("wzc-camera-recording-dialog dialog:visible");
    await expect(
      dialog.getByRole("button", {
        name: "Stop on-demand recording",
        exact: true,
      }),
    ).toBeVisible();
    await expect(dialog.getByRole("timer")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.evaluate(() => window.recordingFixture.external(false));
    await expect(indicator).toHaveCount(0);
  });
}

test("the Stop dialog counts down the backend deadline and scopes the indicator to the selected camera", async ({
  page,
}) => {
  await installLiveRecording(page, false, true);
  await page.evaluate(() => window.recordingFixture.finish());
  const camera = page.locator("#real-recording-view wzc-camera");
  const indicator = camera.locator(".recording-indicator");
  await page.evaluate(() =>
    window.recordingFixture.external(
      true,
      "camera.front",
      new Date(Date.now() + 65000).toISOString(),
    ),
  );
  await indicator.click();
  const dialog = page.locator("wzc-camera-recording-dialog dialog:visible");
  await expect(dialog.getByRole("timer")).toBeVisible();
  const first = await dialog.getByRole("timer").textContent();
  await expect
    .poll(() => dialog.getByRole("timer").textContent())
    .not.toBe(first);
  expect(await page.evaluate(() => window.recordingFixture.requests)).toEqual(
    [],
  );
  await expect(dialog.locator(".dialog-icon")).toHaveCSS(
    "color",
    "rgb(219, 68, 55)",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.mouse.move(1190, 840);
  await camera.hover();
  await camera
    .getByRole("button", { name: "Next camera", exact: true })
    .click();
  await expect(indicator).toHaveCount(0);
  await page.evaluate(() =>
    window.recordingFixture.external(true, "camera.back"),
  );
  await expect(indicator).toBeVisible();
  await indicator.click();
  await expect(dialog.getByRole("timer")).toHaveCount(0);
  await page.evaluate(() =>
    window.recordingFixture.external(false, "camera.back"),
  );
  await expect(dialog).toHaveCount(0);
  await expect(indicator).toHaveCount(0);
});

test("grouped video double-click hides shared controls without a pending single reveal", async ({
  page,
}) => {
  await installLiveRecording(page, true);
  await page.evaluate(() => window.recordingFixture.finish());
  const group = page.locator("#real-recording-view wzc-camera-group-view");
  const surface = group.locator("wzc-camera-view .media-surface").first();
  const mute = group.locator('.group-controls [data-control="mute"]');
  await surface.dblclick({ position: { x: 70, y: 100 } });
  await expect(surface).toHaveAttribute("style", /scale\(2\)/);
  await expect(mute).toBeHidden();
  await page.waitForTimeout(600);
  await expect(mute).toBeHidden();
  await group
    .locator("wzc-camera-live .viewport")
    .first()
    .click({ position: { x: 70, y: 100 } });
  await expect(mute).toBeVisible();
});

test.describe("grouped touch zoom", () => {
  test.use({ hasTouch: true });
  test("double touch zoom hides the shared controls once", async ({ page }) => {
    await installLiveRecording(page, true);
    await page.evaluate(() => window.recordingFixture.finish());
    const group = page.locator("#real-recording-view wzc-camera-group-view");
    const surface = group.locator("wzc-camera-view .media-surface").first();
    const box = (await surface.boundingBox())!;
    await page.touchscreen.tap(box.x + 70, box.y + 100);
    await page.touchscreen.tap(box.x + 70, box.y + 100);
    await expect(surface).toHaveAttribute("style", /scale\(2\)/);
    const mute = group.locator('.group-controls [data-control="mute"]');
    await expect(mute).toBeHidden();
    await page.waitForTimeout(600);
    await expect(mute).toBeHidden();
  });
});

for (const layout of ["side_by_side", "stacked"] as const) {
  for (const width of [480, 1024]) {
    test(`${layout} A/B actions and source badges follow their feeds at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1200, height: 900 });
      await installLiveRecording(page, true);
      await page.locator("#real-recording-view").evaluate((host, width) => {
        (host as HTMLElement).style.setProperty(
          "--fixture-width",
          `${width}px`,
        );
        (host as HTMLElement).style.setProperty(
          "--wzc-camera-control-size",
          width <= 480 ? "30px" : "44px",
        );
      }, width);
      const group = page.locator("#real-recording-view wzc-camera-group-view");
      await group.evaluate(
        (element, layout) => Object.assign(element, { layout }),
        layout,
      );
      await group.hover();
      const sets = group.locator(".feed-action-set");
      await expect(sets).toHaveCount(2);
      await expect(sets.locator(".source-indicator")).toHaveCount(2);
      for (const set of await sets.all()) {
        const badge = set.locator(".source-indicator");
        await expect(badge).toContainText("Connecting");
        const pill = (await badge.locator(".badge").boundingBox())!;
        const audio = (await set.locator(".audio-target").boundingBox())!;
        expect(pill.x).toBeCloseTo(audio.x, 0);
        const spinner = (await badge
          .locator(".connection-spinner")
          .boundingBox())!;
        expect(spinner.x).toBeGreaterThanOrEqual(pill.x);
        expect(spinner.x + spinner.width).toBeLessThanOrEqual(
          pill.x + pill.width,
        );
      }
      await page.evaluate(() => window.recordingFixture.finish());
      await expect(
        group.locator("wzc-camera-live .source-indicator"),
      ).toHaveCount(0);
      const feeds = await group.locator(".feed").evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
        }),
      );
      if (layout === "side_by_side") {
        expect(feeds[1].x - feeds[0].x).toBeCloseTo(width / 2, 0);
        expect(feeds[1].y).toBeCloseTo(feeds[0].y, 0);
      } else {
        expect(feeds[1].x).toBeCloseTo(feeds[0].x, 0);
        expect(feeds[1].y).toBeGreaterThan(feeds[0].y + 100);
      }
      const buttons = await sets.locator(".audio-target").all();
      const a = (await buttons[0].boundingBox())!;
      const b = (await buttons[1].boundingBox())!;
      if (layout === "side_by_side") {
        expect(a.y).toBeCloseTo(b.y, 0);
        const frame = (await group.boundingBox())!;
        expect(a.y).toBeGreaterThan(frame.y + frame.height / 2);
      } else expect(b.y).toBeGreaterThan(a.y + 80);
      expect(b.x - a.x).toBeCloseTo(
        layout === "side_by_side" ? width / 2 : 0,
        0,
      );
      for (const set of await sets.all()) {
        const badge = set.locator(".source-indicator");
        await expect(badge).toContainText("HLS");
        const source = (await badge.boundingBox())!;
        const audio = (await set.locator(".audio-target").boundingBox())!;
        expect(source.x).toBeCloseTo(audio.x, 0);
        expect(source.y + source.height).toBeLessThanOrEqual(audio.y);
        const frame = (await group.boundingBox())!;
        expect(source.x).toBeGreaterThanOrEqual(frame.x);
        expect(source.x + source.width).toBeLessThanOrEqual(
          frame.x + frame.width,
        );
      }
      await expect(
        group.locator('[data-control="suspend"], [data-control="recording"]'),
      ).toHaveCount(0);
      if (width === 1024) {
        for (const set of await sets.all()) {
          await set.getByRole("button", { name: /Live source: HLS/ }).click();
          const picker = set.getByRole("group", { name: "Live stream" });
          await expect(picker.getByRole("button")).toHaveText(["Main stream"]);
          await page.keyboard.press("Escape");
          await expect(picker).toHaveCount(0);
        }
      }
      await sets.nth(1).locator(".solo-target").click();
      await expect(group.locator(".feed:not(.hidden)")).toHaveCount(1);
      await expect(
        group.locator(".feed-actions .source-indicator"),
      ).toHaveCount(0);
      await expect(
        group.locator("wzc-camera-live .source-indicator:visible"),
      ).toHaveCount(1);
      await expect(group.locator('[data-control="suspend"]')).toHaveCount(1);
      await expect(group.locator('[data-control="recording"]')).toHaveCount(1);
      await group.locator(".solo-target").click();
      await expect(
        group.locator(".feed-actions .source-indicator"),
      ).toHaveCount(2);
      await expect(
        group.locator("wzc-camera-live .source-indicator"),
      ).toHaveCount(0);
    });
  }
}
