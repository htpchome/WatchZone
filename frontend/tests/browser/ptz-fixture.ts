import { expect, type Page } from "@playwright/test";

export async function installPtz(
  page: Page,
  presets: string[],
  presentation: "overlay" | "drawer" | "panel" = "overlay",
  lens = { opticalZoom: false, focus: false },
) {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/");
  await page.evaluate(
    async ({ presets, presentation, lens }) => {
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
      host.id = "fixture";
      host.style.cssText =
        "position:fixed;left:20px;top:20px;width:1100px;height:600px;container-type:inline-size;background:#333;overflow:hidden";
      const root = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent =
        themeTokens.cssText +
        "wzc-ptz { position:absolute;right:24px;bottom:10px; }";
      const context = new CameraSessionContext();
      const calls: unknown[] = [];
      const backgroundEvents: string[] = [];
      const directions: string[] = [];
      for (const type of ["pointerdown", "click", "dblclick"])
        host.addEventListener(type, () => backgroundEvents.push(type));
      let holds = 0;
      let reveals = 0;
      Object.assign(window, {
        ptzBackgroundEvents: backgroundEvents,
        ptzCalls: calls,
        ptzDirections: directions,
        ptzHolds: () => holds,
        ptzReveals: () => reveals,
      });
      const ptz = document.createElement("wzc-ptz") as HTMLElement & {
        cameraSession: unknown;
        cameras: unknown;
        api: unknown;
      };
      if (presentation === "drawer") {
        Object.assign(ptz, { presentation, initialState: "closed" });
        host.style.width = "700px";
        const controls = document.createElement("wzc-camera-controls");
        Object.assign(controls, {
          cameraSession: context,
          entityId: "camera.front",
          visible: true,
        });
        controls.style.cssText =
          "position:absolute;right:10px;top:0;width:44px;height:100%";
        root.append(controls);
      }
      if (presentation === "panel") Object.assign(ptz, { presentation });
      ptz.cameraSession = context;
      ptz.cameras = [
        {
          entityId: "camera.front",
          provider: "home_assistant",
          opticalZoom: lens.opticalZoom,
        },
      ];
      ptz.api = {
        identity: {},
        callWS: async (message: { type: string }) => {
          if (message.type.endsWith("/capability"))
            return {
              supported: true,
              pan: true,
              tilt: true,
              focus: lens.focus,
              zoom: false,
              presets,
            };
          calls.push(message);
        },
        resolveUrl: (path: string) => path,
        subscribeMessage: async (
          _callback: unknown,
          message: { direction: string },
        ) => {
          calls.push("motion");
          directions.push(message.direction);
          return () => calls.push("stop");
        },
      };
      root.append(style, ptz);
      document.body.replaceChildren(host);
      context.publish(
        {},
        {
          getViewportRect: () => host.getBoundingClientRect(),
          available: true,
          connection: "home_assistant",
          entityId: "camera.front",
          muted: true,
          overlayVisible: true,
          holdOverlay: () => {
            holds++;
            return () => holds--;
          },
          revealOverlay: () => {
            reveals++;
          },
          setMuted: () => undefined,
          setTalkAudioActive: () => undefined,
        },
      );
    },
    { presets, presentation, lens },
  );
  if (presentation === "overlay")
    await expect(page.locator(".ptz-control")).toBeVisible();
  else if (presentation === "panel")
    await expect(page.locator(".ptz-panel-directional")).toBeVisible();
  else {
    await expect(page.locator('button[data-control="wzc-ptz"]')).toBeVisible();
    await expect
      .poll(() =>
        page.locator("wzc-ptz").evaluate(
          (el) =>
            (
              el as HTMLElement & {
                cameraSession: {
                  overlayActions(entityId: string): unknown[];
                };
              }
            ).cameraSession.overlayActions("camera.front").length,
        ),
      )
      .toBe(1);
  }
}
