import { expect, test, type Page } from "@playwright/test";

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
  await page.waitForTimeout(2000);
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
  test(`Camera Only modal scrim follows card bounds, phone=${phone}`, async ({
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
    if (phone)
      await card.evaluate((element) => {
        element.style.width = "300px";
        element.style.marginLeft = "40px";
      });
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
    const check = async () => {
      await expect
        .poll(async () => {
          const actual = await dialog.evaluate((element) => {
            const mask = getComputedStyle(element, "::backdrop").maskImage;
            const encoded = mask.match(/data:image\/svg\+xml,([^"\s)]+)/)?.[1];
            if (!encoded) return [];
            const rect = new DOMParser()
              .parseFromString(decodeURIComponent(encoded), "image/svg+xml")
              .querySelector("rect");
            return ["x", "y", "width", "height"].map((attribute) =>
              Number(rect?.getAttribute(attribute)),
            );
          });
          // Read current bounds inside the poll: responsive layout may settle
          // after the first post-resize measurement, even by a subpixel.
          const bounds = (await card.boundingBox())!;
          const expected = [bounds.x, bounds.y, bounds.width, bounds.height];
          return actual.length === expected.length
            ? actual.map((value, index) => value - expected[index]!)
            : actual;
        })
        .toEqual([0, 0, 0, 0]);
    };
    await check();
    await card.evaluate((element) => {
      element.style.width = "280px";
    });
    await check();
    if (phone) await page.touchscreen.tap(5, 5);
    else await page.mouse.click(5, 5);
    await expect(dialog).toHaveCount(0);
    if (!phone) {
      await switchStage(page, "full");
      await open();
      await expect(dialog).toBeVisible();
      expect(
        await dialog.evaluate(
          (element) => getComputedStyle(element, "::backdrop").maskImage,
        ),
      ).toBe("none");
    }
  });
}
