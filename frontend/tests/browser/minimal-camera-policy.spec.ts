import { expect, test } from "@playwright/test";

test("Minimal Camera separates live activity from highlights, refreshes stills and parks its lease", async ({
  page,
}) => {
  await page.route("**/minimal-still.svg*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#234"/></svg>',
    }),
  );
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const modulePath = "/src/stage/modules/camera-minimal/camera-minimal.ts";
    const managerPath = "/tests/test-media-session-manager.ts";
    const { TestMediaSessionManager, installTestMediaSessionManager } =
      await import(managerPath);
    await import(modulePath);
    const state = {
      connections: 0,
      snapshots: 0,
      parks: 0,
      notify: (() => {}) as (message: object) => void,
    };
    Object.assign(window, { minimalPolicy: state });
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (String(input).includes("minimal-still")) state.snapshots++;
      return nativeFetch(input, init);
    };
    installTestMediaSessionManager(
      new TestMediaSessionManager(
        async () => {
          state.connections++;
          const video = document.createElement("video");
          Object.defineProperties(video, {
            readyState: { value: 2 },
            videoWidth: { value: 320 },
            videoHeight: { value: 180 },
          });
          video.play = async () => {};
          const stream = new MediaStream();
          video.srcObject = stream;
          return {
            video,
            stream,
            transport: "webrtc",
            close() {},
            park() {
              state.parks++;
            },
          };
        },
        async () => new Promise(() => {}),
      ),
    );
    const camera = document.createElement("wzc-camera-minimal");
    Object.assign(camera, {
      available: true,
      liveMode: "alert",
      activityHighlightMode: "off",
      snapshotInterval: 5,
      camera: {
        entityId: "camera.front",
        connection: "home_assistant",
        frigateFallback: "mse",
        lowLatencyHls: true,
        title: "Front",
        posterUrl: "/minimal-still.svg",
        startUnmutedPcTablet: false,
        startUnmutedPhone: false,
      },
      api: {
        identity: {},
        callWS: async () => undefined,
        resolveUrl: (path: string) => path,
        subscribeMessage: async (
          callback: (message: object) => void,
          message: { type: string },
        ) => {
          if (message.type.endsWith("/camera/runtime/subscribe"))
            callback({
              available: true,
              suspended: false,
              entity_id: "camera.front",
              supported: true,
            });
          if (message.type === "camera_optics/activity/subscribe")
            state.notify = callback;
          return () => {};
        },
      },
    });
    camera.id = "minimal-policy";
    camera.style.cssText =
      "width:400px;height:225px;--wzc-camera-stage-aspect-ratio:16/9";
    const themePath = "/src/styles/theme-tokens.ts";
    const { themeTokens } = await import(themePath);
    const theme = document.createElement("style");
    theme.textContent = themeTokens.cssText.replaceAll(":host", "body");
    document.body.replaceChildren(theme, camera);
  });
  const camera = page.locator("#minimal-policy");
  const state = () =>
    page.evaluate(() => {
      const s = (
        window as unknown as {
          minimalPolicy: {
            connections: number;
            snapshots: number;
            parks: number;
          };
        }
      ).minimalPolicy;
      return {
        connections: s.connections,
        snapshots: s.snapshots,
        parks: s.parks,
      };
    });
  await expect(camera.locator(".media img")).toHaveAttribute("src", /^blob:/);
  expect(await state()).toMatchObject({ connections: 0, snapshots: 1 });
  await expect
    .poll(async () => (await state()).snapshots, { timeout: 7000 })
    .toBeGreaterThanOrEqual(2);
  const notify = (classification: string, phase = "new") =>
    page.evaluate(
      ({ classification, phase }) =>
        (
          window as unknown as {
            minimalPolicy: { notify(message: object): void };
          }
        ).minimalPolicy.notify({
          cameraName: "front",
          classification,
          id: classification,
          phase,
          topic: "reviews",
        }),
      { classification, phase },
    );
  await notify("detection");
  expect((await state()).connections).toBe(0);
  await notify("alert");
  await expect.poll(async () => (await state()).connections).toBe(1);
  await expect(camera.locator(".viewport")).not.toHaveClass(/activity-/);
  await camera
    .locator("video")
    .first()
    .evaluate((video) => video.dispatchEvent(new Event("canplay")));
  await notify("alert", "end");
  await expect(camera.locator(".media img")).toHaveAttribute("src", /^blob:/);
  await expect.poll(async () => (await state()).parks).toBeGreaterThan(0);
  await camera.evaluate((node) => Object.assign(node, { liveMode: "both" }));
  await expect
    .poll(async () => camera.locator("video").count())
    .toBeGreaterThan(0);
  expect((await state()).connections).toBe(1);
  await notify("detection", "end");
  await expect(camera.locator(".media img")).toBeVisible();
  await camera.locator(".interaction-surface").click();
  await expect(camera.locator("dialog")).toBeVisible();
  await camera.locator(".dialog-close").click();
  await expect(camera.locator(".media img")).toBeVisible();
});

test("Minimal Camera editor groups selectors, describes them and shares divided switch sizing", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(() => {
    const ctor = customElements.get(
      "camera-optics-card",
    ) as CustomElementConstructor & {
      getConfigElement(): Promise<HTMLElement>;
    };
    Object.assign(window, { minimalEditorLoading: ctor.getConfigElement() });
  });
  await page.evaluate(async () => {
    const editor = await (
      window as unknown as {
        minimalEditorLoading: Promise<
          HTMLElement & { setConfig(value: unknown): void }
        >;
      }
    ).minimalEditorLoading;
    editor.id = "minimal-editor";
    editor.setConfig({
      stage_type: "minimal_camera_only",
      cameras: [{ entity_id: "camera.front" }],
    });
    document.body.append(editor);
  });
  const editor = page.locator("#minimal-editor");
  const section = editor.locator('[item-key="minimal-camera-configuration"]');
  await section.locator("summary").click();
  await expect(
    section.locator(".minimal-camera-selectors wzc-segmented-control"),
  ).toHaveCount(4);
  await expect(
    section.locator(".minimal-camera-selectors .segmented-setting-description"),
  ).toHaveCount(4);
  await expect(
    section.locator(".divided-settings-list .boolean-row"),
  ).toHaveCount(7);
  await expect(
    section.locator('[data-config-key="minimal_camera_show_snapshot_button"]'),
  ).toHaveAccessibleName("Show Take Snapshot Button");
  await section
    .locator('[data-setting="minimal-camera-live"]')
    .getByRole("radio", { name: "With Detection", exact: true })
    .click();
  await expect(
    section
      .locator('[data-setting="minimal-camera-live"]')
      .getByRole("radio", { name: "With Detection", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    section.locator('[data-setting="minimal-camera-snapshot-interval"] button'),
  ).toHaveText(["5 sec", "10 sec", "30 sec", "1 minute"]);
  const list = section.locator(".divided-settings-list");
  await list.evaluate((node) =>
    (node as HTMLElement).style.setProperty(
      "--wzc-editor-switch-row-height",
      "60px",
    ),
  );
  for (const row of await list.locator(".boolean-row").all())
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(59.99);
});

test("Motion replacement cancels safely after its target is hidden", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.evaluate(async () => {
    const path = "/src/ui/motion/index.ts";
    const { OwnedMotion } = await import(path);
    const owner = new OwnedMotion();
    const parent = document.createElement("div");
    const target = document.createElement("span");
    target.textContent = "animated";
    parent.append(target);
    document.body.append(parent);
    owner.start(target, { opacity: 0 }, { duration: 1 });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    parent.style.display = "none";
    owner.stop();
    parent.style.display = "block";
    owner.start(target, { opacity: 1 }, { duration: 1 });
    target.remove();
    owner.stop();
  });
  expect(errors).toEqual([]);
});
