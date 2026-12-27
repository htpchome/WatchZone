import { expect, test, type Page } from "@playwright/test";
import { MEDIA_OVERLAY_HIDE_DELAY_MS } from "../../src/ui/media-overlay/visibility.controller";

test.use({ hasTouch: true });
type StageType = "full" | "camera_only" | "minimal_camera_only";

async function switchStage(page: Page, stage: StageType) {
  await page.locator("camera-optics-card").evaluate((element, stage) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      stage_type: stage,
      cameras: [
        {
          entity_id: "camera.front",
          connection: "frigate_go2rtc",
          frigate_fallback: "hls",
          low_latency_hls: false,
        },
      ],
    });
  }, stage);
}

async function install(page: Page, stage: StageType) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const path = "/src/core/media-session-manager.ts";
    const { getMediaSessionManager } = await import(path);
    const manager = getMediaSessionManager();
    const acquire = manager.acquire.bind(manager);
    manager.acquire = (request: Record<string, unknown>) =>
      acquire({
        ...request,
        factory: async () => {
          const video = document.createElement("video");
          Object.defineProperties(video, {
            videoWidth: { value: 640 },
            videoHeight: { value: 360 },
            readyState: { value: 2 },
          });
          video.play = async () => undefined;
          video.pause = () => undefined;
          return {
            video,
            transport: "hls_native",
            close: () => video.remove(),
          };
        },
      });
    const card = document.querySelector("camera-optics-card") as HTMLElement & {
      hass: unknown;
    };
    card.hass = {
      config: { time_zone: "UTC", components: ["camera_optics"] },
      states: {
        "camera.front": {
          entity_id: "camera.front",
          state: "streaming",
          attributes: { friendly_name: "Front" },
        },
      },
      hassUrl: (path: string) => path,
      callService: async () => undefined,
      connection: {
        subscribeMessage: async (
          callback: (value: unknown) => void,
          message: Record<string, unknown>,
        ) => {
          if (message.type === "camera_optics/camera/runtime/subscribe")
            callback({
              entity_id: message.entity_id,
              available: true,
              supported: true,
              suspended: false,
              resume_at: null,
              recording_supported: true,
              recording_available: true,
              recording: false,
            });
          return () => undefined;
        },
      },
      callWS: async (message: Record<string, unknown>) =>
        message.type === "camera_optics/live/source"
          ? {
              type: "frigate_go2rtc",
              id: "frigate_go2rtc:fixture:front",
              frigate_instance_id: "frigate",
              stream_name: "front",
            }
          : undefined,
    };
    card.style.cssText = "display:block;width:640px;margin:100px 0 0 120px";
  });
  await switchStage(page, stage);
}

test("Minimal menu requires a press, closes on pointer exit and times out after touch", async ({
  page,
}) => {
  await install(page, "minimal_camera_only");
  const view = page.locator("wzc-camera-minimal");
  const menu = view.locator(".viewport > .control-menu .menu-toggle");
  const controls = view.locator(".viewport > .control-menu .controls");
  await view.hover();
  await expect(controls).toBeHidden();
  await menu.click();
  await expect(controls).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(controls).toBeHidden();
  await view.hover();
  await expect(controls).toBeHidden();
  const bounds = (await menu.boundingBox())!;
  await page.touchscreen.tap(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await expect(controls).toBeVisible();
  await page.waitForTimeout(MEDIA_OVERLAY_HIDE_DELAY_MS - 500);
  await expect(controls).toBeVisible();
  await expect(controls).toBeHidden({ timeout: 1500 });
});

test("all Stage combinations retain usable volume controls and the chosen volume", async ({
  page,
}) => {
  await install(page, "full");
  for (const stage of [
    "full",
    "camera_only",
    "minimal_camera_only",
    "full",
    "minimal_camera_only",
    "camera_only",
    "full",
  ] as const) {
    await switchStage(page, stage);
    const minimal = stage === "minimal_camera_only";
    const view = page.locator(
      minimal ? "wzc-camera-minimal" : "wzc-camera-live",
    );
    await expect(view).toBeVisible();
    await view.hover();
    if (minimal)
      await view.locator(".viewport > .control-menu .menu-toggle").click();
    else await view.locator('[data-control="mute"]').hover();
    const slider = view.locator(
      minimal ? ".viewport > .control-menu .volume-slider" : ".volume-slider",
    );
    if (minimal && !(await slider.isVisible()))
      await view.locator(".viewport > .control-menu .volume-toggle").click();
    await expect(slider).toBeVisible();
    await slider.evaluate((element) => {
      (element as HTMLInputElement).value = "0.37";
      element.dispatchEvent(
        new Event("input", { bubbles: true, composed: true }),
      );
    });
    await expect(slider).toHaveValue("0.37");
  }
});

for (const stage of ["full", "camera_only"] as const) {
  test(`rapid side-control clicks and taps do not zoom the ${stage} video`, async ({
    page,
  }) => {
    await install(page, stage);
    const view = page.locator("wzc-camera-live");
    await view.hover();
    const viewport = view.locator(".viewport");
    await view.locator(".control-group").dispatchEvent("dblclick", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    await expect(viewport).toHaveAttribute("aria-label", /zoom 100 percent/);
    for (const button of await view
      .locator("wzc-media-controls .control-group button")
      .all()) {
      await button.dispatchEvent("dblclick", {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      await expect(viewport).toHaveAttribute("aria-label", /zoom 100 percent/);
    }
    const mute = view.locator('[data-control="mute"]');
    await mute.dblclick();
    await expect(viewport).toHaveAttribute("aria-label", /zoom 100 percent/);
    const bounds = (await mute.boundingBox())!;
    await page.touchscreen.tap(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    await page.touchscreen.tap(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    await page.waitForTimeout(500);
    await expect(viewport).toHaveAttribute("aria-label", /zoom 100 percent/);
  });
}

for (const phone of [false, true]) {
  test(`Camera Only modal scrim dims the viewport and follows the HA theme, phone=${phone}`, async ({
    page,
  }) => {
    if (phone) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", {
          value:
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant",
          configurable: true,
        });
        Object.defineProperty(navigator, "maxTouchPoints", {
          value: 5,
          configurable: true,
        });
        Object.assign(window, { externalApp: {} });
      });
    }
    await install(page, "camera_only");
    const card = page.locator("camera-optics-card");
    await card.evaluate((element, phone) => {
      document.documentElement.style.background = "white";
      if (phone) {
        element.style.width = "300px";
        element.style.marginLeft = "40px";
      }
    }, phone);
    const open = async () => {
      const view = card.locator("wzc-camera-live");
      await view.hover();
      const more = view.locator(".more-toggle");
      if (await more.isVisible()) await more.click();
      await view.locator('[data-control="suspend"]').click();
    };
    await open();
    const dialog = card.locator("wzc-camera-suspend-dialog dialog:visible");
    await expect(dialog).toBeVisible();
    const scrim = () =>
      dialog.evaluate((element) => {
        const backdrop = getComputedStyle(element, "::backdrop");
        return {
          color: backdrop.backgroundColor,
          filter: backdrop.backdropFilter,
          mask: backdrop.maskImage,
          modal: element.matches(":modal"),
        };
      });
    await expect.poll(scrim).toEqual({
      color: "rgba(0, 0, 0, 0.32)",
      filter: "none",
      mask: "none",
      modal: true,
    });

    // Sample actual composited pixels at a viewport corner outside the card.
    const outsidePixels = await page.screenshot({
      clip: { x: 4, y: 4, width: 2, height: 2 },
    });
    const rgba = await page.evaluate(async (encoded) => {
      const image = new Image();
      image.src = `data:image/png;base64,${encoded}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return Array.from(context.getImageData(0, 0, 1, 1).data);
    }, outsidePixels.toString("base64"));
    for (const value of rgba.slice(0, 3)) expect(value).toBeCloseTo(173, -1);
    expect(rgba[3]).toBe(255);

    await card.evaluate((element) => {
      element.style.width = "280px";
      element.style.setProperty(
        "--mdc-dialog-scrim-color",
        "rgba(12, 24, 36, 0.28)",
      );
      element.style.setProperty("--dialog-backdrop-filter", "blur(2px)");
    });
    await expect.poll(scrim).toEqual({
      color: "rgba(12, 24, 36, 0.28)",
      filter: "blur(2px)",
      mask: "none",
      modal: true,
    });
    await card.evaluate((element) => {
      element.style.setProperty("--mdc-dialog-scrim-color", "transparent");
      element.style.setProperty(
        "--ha-dialog-scrim-backdrop-filter",
        "blur(4px)",
      );
    });
    await expect.poll(scrim).toEqual({
      color: "rgba(0, 0, 0, 0)",
      filter: "blur(4px)",
      mask: "none",
      modal: true,
    });
    if (phone) await page.touchscreen.tap(5, 5);
    else await page.mouse.click(5, 5);
    await expect(dialog).toHaveCount(0);
    if (!phone) {
      await switchStage(page, "full");
      await open();
      await expect(dialog).toBeVisible();
      await expect.poll(scrim).toEqual({
        color: "rgba(0, 0, 0, 0)",
        filter: "blur(4px)",
        mask: "none",
        modal: true,
      });
    }
  });
}
