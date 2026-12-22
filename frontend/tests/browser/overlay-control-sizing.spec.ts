import { expect, test } from "@playwright/test";

for (const width of [320, 480, 481, 600, 601, 768, 1280]) {
  test(`video overlay targets follow the 30/36/44 CSS pixel policy at ${width}px with a 14px root font`, async ({
    page,
  }) => {
    const targetSize = width <= 480 ? 30 : width <= 600 ? 36 : 44;
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.evaluate(async () => {
      const contextPath = "/src/stage/camera-session-context.ts";
      const selectionPath = "/src/stage/camera-selection-context.ts";
      const tokensPath = "/src/styles/theme-tokens.ts";
      const cameraStylesPath = "/src/stage/modules/camera/camera.styles.ts";
      const cardStylesPath = "/src/card/camera-optics-card.styles.ts";
      const paths = [
        "/src/stage/camera-presentation/controls-overlay.ts",
        "/src/stage/components/camera-switcher/camera-switcher.ts",
        "/src/stage/components/slideshow/slideshow.ts",
        "/src/stage/activity/activity-takeover-toggle.ts",
        "/src/stage/components/ptz/ptz.ts",
        "/src/stage/components/two-way-talk/two-way-talk.ts",
        "/src/ui/light-controls/light-controls.ts",
      ];
      const [
        { CameraSessionContext },
        { CameraSelectionContext },
        { themeTokens },
        { cameraStyles },
        { cardStyles },
      ] = await Promise.all([
        import(contextPath),
        import(selectionPath),
        import(tokensPath),
        import(cameraStylesPath),
        import(cardStylesPath),
        ...paths.map((path) => import(path)),
      ]);
      // Separate asynchronous module loading from replacing the development
      // card, which can invalidate Chromium's pending evaluation promise.
      Object.assign(window, {
        installOverlaySizeFixture: () => {
          document.documentElement.style.fontSize = "14px";
          const host = document.createElement("div");
          host.id = "overlay-size-fixture";
          host.style.cssText = "position:fixed;inset:0;container-type:size";
          const root = host.attachShadow({ mode: "open" });
          const style = document.createElement("style");
          style.textContent =
            themeTokens.cssText +
            [cameraStyles]
              .flat(5)
              .map((style) => style.cssText)
              .join("") +
            cardStyles.cssText +
            `
        .stage-grid {position:absolute;inset:0}
        .top {position:absolute;top:0;left:0;display:flex;align-items:start;gap:var(--wzc-control-dock-gap)}
        .camera-overlay-lower {position:absolute;inset:0;display:block}
        wzc-camera-switcher {--wzc-camera-switcher-inline-size:150px}
        wzc-slideshow {width:var(--wzc-camera-control-size)}
        wzc-camera-controls {position:absolute;right:0;top:100px;width:100%;height:160px}
        wzc-ptz {position:absolute;right:70px;top:300px}
        wzc-light-controls {position:absolute;left:30px;top:200px}
        wzc-two-way-talk {position:absolute;left:100px;top:200px}
      `;
          const context = new CameraSessionContext();
          const selection = new CameraSelectionContext();
          const create = (tag: string, properties: Record<string, unknown>) => {
            const element = document.createElement(tag);
            Object.assign(element, properties);
            return element;
          };
          const shared = {
            cameraSession: context,
            cameraSelection: selection,
            targetModuleId: "camera",
          };
          const top = document.createElement("div");
          top.className = "top";
          top.append(
            create("wzc-slideshow", shared),
            create("wzc-camera-switcher", shared),
            create("wzc-activity-takeover-toggle", {
              ...shared,
              presentation: "overlay",
            }),
          );
          const api = {
            identity: {},
            callWS: async () => ({
              supported: true,
              pan: true,
              tilt: true,
              zoom: false,
              focus: false,
              presets: [],
            }),
            resolveUrl: (path: string) => path,
            subscribeMessage: async () => () => undefined,
          };
          const overlay = document.createElement("div");
          overlay.className = "camera-overlay-grid";
          const lower = document.createElement("div");
          lower.className = "camera-overlay-lower";
          overlay.append(
            top,
            create("wzc-camera-controls", {
              cameraSession: context,
              entityId: "camera.front",
              visible: true,
              suspendSupported: true,
            }),
          );
          lower.append(
            create("wzc-ptz", {
              cameraSession: context,
              api,
              initialState: "closed",
              cameras: [
                { entityId: "camera.front", provider: "home_assistant" },
              ],
            }),
            create("wzc-two-way-talk", {
              cameraSession: context,
              api,
              presentation: "overlay",
              cameras: [
                { entityId: "camera.front", connection: "home_assistant" },
              ],
            }),
            create("wzc-light-controls", {
              presentation: "overlay",
              lights: [{ entityId: "light.porch" }],
              hass: {
                states: {
                  "light.porch": {
                    state: "on",
                    attributes: { friendly_name: "Porch", brightness: 128 },
                  },
                },
              },
            }),
          );
          overlay.append(lower);
          const stage = document.createElement("div");
          stage.className = "stage-grid";
          stage.append(overlay);
          root.append(style, stage);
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
          selection.publish(
            "camera",
            {},
            {
              activeEntityId: "camera.front",
              slideshowAvailable: true,
              takeoverAvailable: true,
              items: [
                { entityId: "camera.front", label: "Front" },
                { entityId: "camera.back", label: "Back" },
              ],
            },
            () => undefined,
          );
        },
      });
    });
    await page.evaluate(() => {
      (
        window as unknown as { installOverlaySizeFixture: () => void }
      ).installOverlaySizeFixture();
    });
    const fixture = page.locator("#overlay-size-fixture");
    const picker = fixture.locator("wzc-camera-switcher .trigger");
    const slideshow = fixture.locator("wzc-slideshow button");
    const takeover = fixture.locator("wzc-activity-takeover-toggle button");
    const light = fixture.locator("wzc-light-controls .light-trigger");
    const talk = fixture.locator("wzc-two-way-talk button.inactive");
    const ptz = fixture.locator(
      'wzc-camera-controls button[data-control="wzc-ptz"]',
    );
    const rail = fixture.locator(
      "wzc-camera-controls .control-button[data-control]",
    );
    await expect(ptz).toBeVisible();
    await expect(picker).toBeVisible();
    await expect(talk).toBeVisible();
    const showDisabledRecording = width < 768 || width >= 1024;
    await expect(rail).toHaveCount(showDisabledRecording ? 7 : 6);
    if (width < 768) await fixture.locator(".more-toggle").click();
    else await expect(fixture.locator(".more-toggle")).toHaveCount(0);
    if (showDisabledRecording)
      await expect(
        fixture.locator('[data-control="recording"]'),
      ).toBeDisabled();
    for (const button of [slideshow, takeover, ptz, ...(await rail.all())]) {
      await expect(button).toBeVisible();
      const box = (await button.boundingBox())!;
      expect(box.width).toBeCloseTo(targetSize, 2);
      expect(box.height).toBeCloseTo(targetSize, 2);
    }
    expect((await picker.boundingBox())!.height).toBeCloseTo(targetSize, 2);
    for (const button of [talk]) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBeCloseTo(38, 2);
      expect(box.height).toBeCloseTo(38, 2);
    }
    expect((await light.boundingBox())!.width).toBeCloseTo(30, 2);
    expect((await light.boundingBox())!.height).toBeCloseTo(30, 2);
    const iconBoxes = await Promise.all([
      slideshow.locator("svg").boundingBox(),
      takeover.locator("svg").boundingBox(),
      ptz.locator("svg").boundingBox(),
    ]);
    for (const box of iconBoxes) {
      expect(box!.width).toBeCloseTo(iconBoxes[0]!.width, 2);
      expect(box!.height).toBeCloseTo(iconBoxes[0]!.height, 2);
    }
    const chevron = (await picker.locator("svg").boundingBox())!;
    const chevronSize = Math.min(1.125 * 14, iconBoxes[0]!.width);
    expect(chevron.width).toBeCloseTo(chevronSize, 2);
    expect(chevron.height).toBeCloseTo(chevronSize, 2);
    const [pickerBox, slideshowBox] = await Promise.all([
      picker.boundingBox(),
      slideshow.boundingBox(),
    ]);
    expect(pickerBox!.x - (slideshowBox!.x + slideshowBox!.width)).toBeCloseTo(
      8,
      2,
    );
    const railGroup = fixture.locator("wzc-camera-controls .action-rail");
    await expect(railGroup).toHaveCSS("gap", "8px");
    expect(
      await railGroup.evaluate((element) => element.scrollHeight),
    ).toBeGreaterThan(
      await railGroup.evaluate((element) => element.clientHeight),
    );
    await railGroup.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect
      .poll(() => railGroup.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0);
    const [groupBox, ptzBox] = await Promise.all([
      railGroup.boundingBox(),
      ptz.boundingBox(),
    ]);
    expect(ptzBox!.y + ptzBox!.height).toBeLessThanOrEqual(
      groupBox!.y + groupBox!.height + 1,
    );
    await ptz.click();
    await expect(ptz).toHaveAttribute("aria-pressed", "true");
    await expect(fixture.locator(".ptz-control")).toBeVisible();
  });
}
