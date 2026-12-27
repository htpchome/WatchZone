import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

test.use({ hasTouch: true });

for (const [platform, railSide] of [
  ["iOS", "left"],
  ["Android", "right"],
  ["Android", "left"],
] as const) {
  test(`Companion video stays expanded through rotation on ${platform} with the rail on the ${railSide}`, async ({
    page,
  }) => {
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant"
            : "Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36 Mobile Home Assistant/2026.9",
      });
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: undefined,
      });
    }, platform);
    const nativePresets = platform === "Android" && railSide === "left";
    if (nativePresets) {
      await page.addInitScript(() => {
        customElements.define("ha-dropdown-item", class extends HTMLElement {});
        customElements.define(
          "ha-dropdown",
          class extends HTMLElement {
            set open(open: boolean) {
              this.toggleAttribute("open", open);
              this.shadowRoot!.querySelector("div")!.hidden = !open;
            }

            constructor() {
              super();
              // The HA dropdown can render without its own layout box.
              this.attachShadow({ mode: "open" }).innerHTML = `
                <style>
                  :host { display: contents; }
                  div { position: absolute; bottom: 100%; line-height: normal; }
                </style>
                <slot name="trigger"></slot>
                <div role="menu" hidden><slot></slot></div>`;
              this.addEventListener("click", this.onClick);
            }

            private readonly onClick = (event: MouseEvent) => {
              const target = event.target as HTMLElement;
              if (target.closest('button[slot="trigger"]')) {
                const open = !this.hasAttribute("open");
                this.dispatchEvent(new Event(open ? "wa-show" : "wa-hide"));
              } else if (target.closest("ha-dropdown-item")) {
                this.dispatchEvent(
                  new CustomEvent("wa-select", { detail: { item: target } }),
                );
                this.dispatchEvent(new Event("wa-hide"));
              }
            };
          },
        );
      });
    }
    await installPreview(page, 390, false, 844, {
      realMedia: true,
      liveMediaFixture: "live-presentation-4x3.mp4",
      ptzDrawerSide: platform === "iOS" ? railSide : undefined,
      ptzOverlaySide: platform === "Android" ? railSide : undefined,
      ptzPresets: platform === "Android" ? ["Entrance", "Porch"] : undefined,
      stageFlow: {
        default: ["default-stage"],
        phone: ["default-mobile-stage"],
      },
    });
    await page.getByRole("button", { name: /later cameras/ }).tap();
    await page.getByRole("tab", { name: "Camera 3", exact: true }).tap();
    const player = page.locator(".swiper-slide-active wzc-camera-live");
    const viewport = player.locator(".viewport");
    const video = player.locator(".fallback-host:not(.candidate) video");
    await expect
      .poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth))
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await viewport.boundingBox())?.x)
      .toBeCloseTo(8, 0);
    const original = await viewport.boundingBox();
    const originalVideo = await video.elementHandle();
    const surface = player.locator(".media-surface");
    const matrix = () =>
      surface.evaluate((el) => {
        const transform = new DOMMatrix(getComputedStyle(el).transform);
        return { scale: transform.a, panX: transform.e };
      });
    const toggle = player.locator(".video-expand");
    const cornerGap = async () => {
      const bounds = (await viewport.boundingBox())!;
      const button = (await toggle.boundingBox())!;
      return railSide === "left"
        ? bounds.x + bounds.width - button.x - button.width
        : button.x - bounds.x;
    };
    await expect(toggle).toBeAttached();
    await expect(toggle).toBeHidden();
    await viewport.tap({ position: { x: 190, y: 120 } });
    await expect(toggle).toBeVisible();
    const camera = page.locator("wzc-camera");
    const ptz = camera.locator("wzc-ptz");
    const light = camera.locator(".light-trigger");
    const ptzToggle = player.locator('[data-control="wzc-ptz"]');
    const dial = ptz.locator(".ptz-control");
    const zoomIn = ptz.getByRole("button", { name: "Zoom in" });
    const zoomOut = ptz.getByRole("button", { name: "Zoom out" });
    const larger = async () => (await dial.boundingBox())!.width;
    const checkSide = async (control: typeof dial, side: "left" | "right") => {
      const bounds = (await viewport.boundingBox())!;
      const button = (await control.boundingBox())!;
      const offset = button.x + button.width / 2 - bounds.x - bounds.width / 2;
      expect(side === "left" ? offset : -offset).toBeLessThan(0);
    };
    await expect(light).toBeVisible();
    await checkSide(light, railSide === "left" ? "right" : "left");
    await expect.poll(cornerGap).toBeCloseTo(8, 0);
    await toggle.tap();
    await expect
      .poll(() => viewport.boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
    await expect.poll(cornerGap).toBeCloseTo(8, 0);
    await expect(toggle.locator("svg")).toHaveCSS("opacity", "1");
    await toggle.tap();
    await expect.poll(() => viewport.boundingBox()).toEqual(original);
    await page.mouse.move(190, 500);
    await page.mouse.move(190, 120);
    await expect(toggle).toBeVisible();
    if (platform === "Android") {
      if (!(await ptzToggle.isVisible()))
        await player.locator("#more-control").tap();
      const beforeLight = await light.boundingBox();
      await ptzToggle.tap();
      await expect(dial).toBeVisible();
      await checkSide(dial, railSide);
      const railButton = (await player
        .locator('[data-control="mute"]')
        .boundingBox())!;
      await expect
        .poll(async () => {
          const pad = (await dial.boundingBox())!;
          return railSide === "left"
            ? pad.x - railButton.x - railButton.width
            : railButton.x - pad.x - pad.width;
        })
        .toBeGreaterThanOrEqual(7);
      expect(await light.boundingBox()).toEqual(beforeLight);
    }
    await toggle.tap();
    await expect
      .poll(() => viewport.boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
    await expect
      .poll(async () => (await matrix()).scale)
      .toBeCloseTo(844 / (390 * 0.75), 2);
    await viewport.tap({ position: { x: 190, y: 120 } });
    if (platform === "iOS") await ptzToggle.tap();
    await expect(ptz.locator(".ptz-layer:popover-open")).toBeVisible();
    await expect(ptz.locator(".ptz-drawer")).toHaveCount(0);
    await expect.poll(larger).toBeCloseTo(160, 0);
    await checkSide(dial, railSide);
    const padPosition = (await dial.boundingBox())!;
    const preset = dial.locator("button.preset-toggle");
    const verifyPresetCenter = async () => {
      const pad = (await dial.boundingBox())!;
      const trigger = (await preset.boundingBox())!;
      expect(trigger.width).toBeCloseTo(pad.width * 0.34, 0);
      expect(trigger.height).toBeCloseTo(trigger.width, 0);
      expect(trigger.x + trigger.width / 2).toBeCloseTo(
        pad.x + pad.width / 2,
        0,
      );
      expect(trigger.y + trigger.height / 2).toBeCloseTo(
        pad.y + pad.height / 2,
        0,
      );
    };
    await verifyPresetCenter();
    const mute = player.locator('[data-control="mute"]');
    expect((await zoomIn.boundingBox())!.width).toBeCloseTo(
      (await mute.boundingBox())!.width * 0.78,
      0,
    );
    const overlayBackground = await mute.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    await expect(zoomIn).toHaveCSS("background-color", overlayBackground);
    await page.mouse.move(150, 330);
    await page.mouse.down();
    await page.mouse.move(235, 330, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await matrix()).panX).toBeGreaterThan(30);
    expect(await dial.boundingBox()).toEqual(padPosition);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect
      .poll(() => viewport.boundingBox())
      .toEqual({ x: 0, y: 0, width: 844, height: 390 });
    await expect.poll(matrix).toEqual({ scale: 1, panX: 0 });
    if (!(await zoomIn.isVisible()))
      await viewport.tap({ position: { x: 422, y: 120 } });
    await expect(zoomIn).toBeVisible();
    await checkSide(dial, railSide);
    await verifyPresetCenter();
    const pad = (await dial.boundingBox())!;
    const zoom = (await zoomIn.boundingBox())!;
    expect(
      railSide === "left"
        ? zoom.x - pad.x - pad.width
        : pad.x - zoom.x - zoom.width,
    ).toBeGreaterThanOrEqual(7);
    await zoomIn.tap();
    await expect.poll(async () => (await matrix()).scale).toBeGreaterThan(1);
    await zoomOut.tap();
    await expect.poll(matrix).toEqual({ scale: 1, panX: 0 });
    if (platform === "iOS") {
      await dial.getByRole("button", { name: "Move camera to Entrance" }).tap();
    } else if (nativePresets) {
      await preset.tap();
      await ptz.getByRole("menu").getByText("Entrance", { exact: true }).tap();
    } else {
      const presets = dial.getByRole("button", { name: "Camera presets" });
      const entrance = ptz.getByRole("menuitem", { name: "Entrance" });
      await presets.tap();
      await entrance.press("Escape");
      await expect(entrance).toBeHidden();
      await expect(viewport).toHaveAttribute("popover", "manual");
      await presets.press("Enter");
      await entrance.tap();
    }
    await expect
      .poll(() =>
        page.evaluate(() => Reflect.get(window, "previewFixture").serviceCalls),
      )
      .toContain("Entrance");
    await viewport.press("0");
    await expect.poll(matrix).toEqual({ scale: 1, panX: 0 });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => viewport.boundingBox())
      .toEqual({ x: 0, y: 0, width: 390, height: 844 });
    const expandIcon = toggle.locator("svg");
    if (
      (await expandIcon.evaluate((icon) => getComputedStyle(icon).opacity)) !==
      "1"
    )
      await viewport.tap({ position: { x: 190, y: 120 } });
    await expect(expandIcon).toHaveCSS("opacity", "1");
    await page.mouse.dblclick(190, 400);
    await expect(toggle.locator("svg")).toHaveCSS("opacity", "0.52", {
      timeout: 6000,
    });
    await expect(toggle).toBeVisible();
    const ptzOverlay = ptz.locator(".ptz-overlay-controls");
    await expect(ptzOverlay).toHaveCSS("opacity", "0.52");
    await expect(zoomIn).toBeVisible();
    const zoomBefore = (await matrix()).scale;
    await zoomIn.tap();
    await expect
      .poll(async () => (await matrix()).scale)
      .toBeGreaterThan(zoomBefore);
    await expect(ptzOverlay).toHaveCSS("opacity", "1");
    await expect(expandIcon).toHaveCSS("opacity", "1");
    await toggle.tap();
    await expect.poll(() => viewport.boundingBox()).toEqual(original);
    await expect(ptz.locator(".ptz-layer:popover-open")).toHaveCount(0);
    await expect(ptz.locator(".ptz-drawer")).toBeHidden();
    expect(
      await video.evaluate((el, before) => el === before, originalVideo),
    ).toBe(true);
  });
}
