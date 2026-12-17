import { expect, test, type Page } from "@playwright/test";
import type { PtzComponent } from "../../src/stage/components/ptz/ptz";

async function openPanelCard(page: Page, heightMode: "fit_viewport" | "auto") {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element, heightMode) => {
    const card = element as HTMLElement & {
      setConfig(config: unknown): void;
      hass: unknown;
    };
    card.setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: heightMode,
      cameras: [
        {
          entity_id: "camera.front",
          ptz_enabled: true,
          ptz_optical_zoom: true,
        },
      ],
    });
    const zoomCommands: string[] = [];
    Object.assign(window, { zoomCommands });
    card.hass = {
      states: {
        "camera.front": {
          entity_id: "camera.front",
          state: "streaming",
          attributes: { friendly_name: "Front" },
        },
      },
      connection: {
        subscribeMessage: async (
          _callback: unknown,
          message: { type: string; direction: string },
        ) => {
          if (message.type !== "camera_optics/ptz/move") return () => undefined;
          zoomCommands.push(message.direction);
          return () => zoomCommands.push("stop");
        },
      },
      hassUrl: (path: string) => path,
      callWS: async (message: { type: string; preset?: string }) => {
        if (message.type === "camera_optics/live/camera/ready")
          return { ready: false };
        if (message.type === "camera_optics/ptz/capability")
          return {
            supported: true,
            pan: true,
            tilt: true,
            zoom: true,
            focus: false,
            presets: Array.from(
              { length: 255 },
              (_, index) => `Preset ${index + 1}`,
            ),
          };
        if (message.type === "camera_optics/ptz/preset")
          Object.assign(window, { recalledPreset: message.preset });
        if (message.type.endsWith("/list")) return { items: [] };
        return undefined;
      },
    };
  }, heightMode);
}

test("stacked PTZ keeps its full preset list scrollable in desktop auto height", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1120, height: 900 });
  await openPanelCard(page, "auto");
  await page.locator("wzc-ptz-panel-toggle button").click();

  const panel = page.locator("wzc-ptz-panel");
  const viewport = panel.locator(".ptz-panel-presentation");
  const presets = viewport.locator(".ptz-preset");
  await expect(presets).toHaveCount(255);
  await expect
    .poll(() =>
      viewport.evaluate(
        (element) => element.scrollHeight > element.clientHeight,
      ),
    )
    .toBe(true);
  const before = await panel.boundingBox();
  await presets.last().click();
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "recalledPreset")))
    .toBe("Preset 255");
  expect((await panel.boundingBox())?.height).toBe(before?.height);
});

for (const platform of ["iOS", "Android"]) {
  test(`PTZ fits and scrolls through ${platform} Companion rotation`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform },
      });
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari"
            : "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant/2026.9",
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
    }, platform);
    await openPanelCard(page, "fit_viewport");
    await page.locator("wzc-ptz-panel-toggle button").click();
    const module = page.locator("wzc-ptz-panel");
    const component = module.locator("wzc-ptz[presentation='panel']");
    const pad = component.locator(".ptz-panel-directional");
    const viewport = component.locator(".ptz-panel-presentation");
    const presets = component.locator(".ptz-preset");
    await expect(presets).toHaveCount(255);
    await expect(presets.first()).toBeVisible();
    await component
      .getByRole("button", { name: "Zoom in", exact: true })
      .press("Enter");
    await expect
      .poll(() => page.evaluate(() => Reflect.get(window, "zoomCommands")))
      .toEqual(["zoom_in", "stop"]);
    const original = await component.elementHandle();
    const portrait = (await pad.boundingBox())!;
    expect((await presets.first().boundingBox())!.height).toBe(44);

    for (const size of [
      { width: 844, height: 390 },
      { width: 740, height: 360 },
    ]) {
      await page.setViewportSize(size);
      await expect(module).toHaveAttribute("short", "");
      await expect(page.locator(".stage-grid")).toHaveAttribute(
        "data-stage-presentation",
        "wide-short",
      );
      await expect(page.locator("camera-optics-card")).not.toHaveClass(
        /companion-rotation-settling/,
      );
      await expect
        .poll(async () => {
          const [dial, first, view] = await Promise.all([
            pad.boundingBox(),
            presets.first().boundingBox(),
            viewport.boundingBox(),
          ]);
          return (
            !!dial &&
            !!first &&
            !!view &&
            view.x + view.width <= size.width &&
            dial.x >= view.x &&
            dial.x + dial.width <= view.x + view.width &&
            dial.y >= view.y &&
            first.y + first.height <= view.y + view.height
          );
        })
        .toBe(true);
      const dial = (await pad.boundingBox())!;
      expect(dial.width).toBeLessThanOrEqual(272);
      expect(dial.width).toBeCloseTo(dial.height, 1);
      expect((await presets.first().boundingBox())!.height).toBe(32);
      await page.screenshot({
        path: test.info().outputPath(`ptz-${size.width}.png`),
      });
      await expect
        .poll(() =>
          viewport.evaluate(
            (element) => element.scrollHeight > element.clientHeight,
          ),
        )
        .toBe(true);
      await viewport.hover();
      await page.mouse.wheel(0, 600);
      await expect
        .poll(() => viewport.evaluate((element) => element.scrollTop))
        .toBeGreaterThan(0);
      await presets.last().click();
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { recalledPreset?: string }).recalledPreset,
          ),
        )
        .toBe("Preset 255");
      await viewport.evaluate((element) => {
        element.scrollTop = 0;
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(module).not.toHaveAttribute("short", "");
      await expect(page.locator("camera-optics-card")).not.toHaveClass(
        /companion-rotation-settling/,
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(module).not.toHaveAttribute("short", "");
    await expect
      .poll(async () => (await pad.boundingBox())!.width)
      .toBeCloseTo(portrait.width, 1);
    expect(
      await component.evaluate(
        (element, original) => element === original,
        original,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("PTZ shares toggle styling and overlay hiding without collapsed artifacts", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.evaluate(async () => {
    const contextPath = "/src/stage/camera-session-context.ts";
    const ptzPath = "/src/stage/components/ptz/ptz.ts";
    const controlsPath = "/src/stage/camera-presentation/controls-overlay.ts";
    const tokensPath = "/src/styles/theme-tokens.ts";
    const [{ CameraSessionContext }, { themeTokens }] = await Promise.all([
      import(contextPath),
      import(tokensPath),
      import(ptzPath),
      import(controlsPath),
    ]);
    const host = document.createElement("div");
    host.id = "ptz-rail-fixture";
    host.style.cssText =
      "position:fixed;inset:40px;container-type:inline-size;--wzc-color-primary:rgb(0,154,199);--wzc-color-on-primary:rgb(0,154,199);--wzc-media-overlay-color:rgb(255,255,255)";
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent =
      themeTokens.cssText +
      "wzc-camera-controls {position:absolute;right:0;top:0;width:44px;height:100%} wzc-ptz {position:absolute;right:70px;bottom:0}";
    const context = new CameraSessionContext();
    const controls = document.createElement(
      "wzc-camera-controls",
    ) as HTMLElement & {
      cameraSession: unknown;
      entityId: string;
      visible: boolean;
    };
    controls.cameraSession = context;
    controls.entityId = "camera.front";
    controls.visible = true;
    const ptz = document.createElement("wzc-ptz") as HTMLElement & {
      cameraSession: unknown;
      initialState: string;
      cameras: unknown;
      api: unknown;
    };
    ptz.cameraSession = context;
    ptz.initialState = "closed";
    ptz.cameras = [{ entityId: "camera.front", provider: "home_assistant" }];
    ptz.api = {
      identity: {},
      callWS: async () => ({
        supported: true,
        pan: true,
        tilt: true,
        focus: false,
        zoom: false,
        presets: [],
      }),
      resolveUrl: (path: string) => path,
      subscribeMessage: async () => () => undefined,
    };
    root.append(style, controls, ptz);
    document.body.replaceChildren(host);
    context.publish(
      {},
      {
        available: true,
        connection: "home_assistant",
        entityId: "camera.front",
        muted: true,
        overlayVisible: true,
        holdOverlay: () => () => undefined,
        revealOverlay: () => undefined,
        setMuted: () => undefined,
        setTalkAudioActive: () => undefined,
      },
    );
  });
  const fixture = page.locator("#ptz-rail-fixture");
  const controls = fixture.locator("wzc-camera-controls");
  const toggle = controls.locator('button[data-control="wzc-ptz"]');
  const mute = controls.locator('button[data-control="mute"]');
  const dial = fixture.locator(".ptz-control");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const [toggleBox, muteBox] = await Promise.all([
    toggle.boundingBox(),
    mute.boundingBox(),
  ]);
  expect(toggleBox!.width).toBe(muteBox!.width);
  expect(toggleBox!.height).toBe(muteBox!.height);
  expect(toggleBox!.x).toBe(muteBox!.x);
  expect(toggleBox!.y).toBeGreaterThan(muteBox!.y);
  await expect(toggle).toHaveCSS("border-radius", "4px");
  await toggle.click();
  await page.mouse.move(0, 0);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  const activeBackground = await toggle.evaluate((element) => {
    const probe = document.createElement("span");
    probe.style.background = "var(--wzc-media-overlay-hover-background)";
    element.append(probe);
    const background = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return background;
  });
  await expect(toggle).toHaveCSS("background-color", activeBackground);
  await expect(toggle.locator("svg")).toHaveCSS("color", "rgb(255, 255, 255)");
  await toggle.hover();
  await expect(toggle).toHaveCSS("background-color", activeBackground);
  await expect(toggle.locator("svg")).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.mouse.move(0, 0);
  await expect(dial).toBeVisible();
  await expect(dial).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const up = dial.locator(".wedge.up");
  await expect(up).toHaveCSS(
    "background-color",
    await mute.evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  const upBox = (await up.boundingBox())!;
  await up.hover({ position: { x: upBox.width / 2, y: 8 } });
  await expect(up).toHaveCSS("background-color", activeBackground);
  await page.mouse.move(0, 0);
  await expect(
    fixture.locator(".pad-center, .center-toggle, .center-hub"),
  ).toHaveCount(0);
  await expect(fixture.locator("button.pad-center")).toHaveCount(0);
  const setVisibility = async (visible: boolean) =>
    controls.evaluate((element, visible) => {
      (element as HTMLElement & { visible: boolean }).visible = visible;
      const ptz = (element.getRootNode() as ShadowRoot).querySelector(
        "wzc-ptz",
      ) as PtzComponent;
      const context = ptz.cameraSession!;
      context.publish({}, { ...context.session!, overlayVisible: visible });
    }, visible);
  await setVisibility(false);
  await expect(mute).toBeHidden();
  await expect(toggle).toBeHidden();
  await expect(dial).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await setVisibility(true);
  await expect(toggle).toBeVisible();
  await expect(dial).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(dial).toBeHidden();
  await expect(dial).toHaveAttribute("hidden", "");
  for (const visible of [false, true, false, true]) {
    await setVisibility(visible);
    await expect(dial).toHaveCSS("display", "none");
    await expect(dial).toBeHidden();
  }
  expect(errors).toEqual([]);
});
