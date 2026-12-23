import { expect, test } from "@playwright/test";
import type { MediaSessionRequest } from "../../src/core/media-session-manager";

for (const transport of ["hls_mse", "mse"] as const) {
  test(`two camera cards play the same ${transport} feed`, async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.evaluate(async (transport) => {
      interface CameraCard extends HTMLElement {
        hass: unknown;
        setConfig(config: unknown): void;
      }
      const managerPath = "/src/core/media-session-manager.ts";
      const { getMediaSessionManager } = await import(managerPath);
      const manager = getMediaSessionManager();
      const acquire = manager.acquire.bind(manager);
      const players: HTMLVideoElement[] = [];
      const closed: HTMLVideoElement[] = [];
      Object.assign(window, { fallbackFixture: { players, closed } });
      manager.acquire = (request: MediaSessionRequest) =>
        acquire({
          ...request,
          retryInitialFailure: false,
          factory: async () => {
            if (request.retention === "preferred")
              throw new Error("WebRTC unavailable");
            const video = document.createElement("video");
            if (transport === "mse") {
              // Also exercise the independent output path on capture-capable browsers.
              Object.assign(video, {
                captureStream: undefined,
                mozCaptureStream: undefined,
              });
            }
            players.push(video);
            video.muted = true;
            video.playsInline = true;
            video.loop = true;
            video.src = "/tests/browser/fixtures/live-presentation.mp4";
            await new Promise<void>((resolve, reject) => {
              video.addEventListener("loadeddata", () => resolve(), {
                once: true,
              });
              video.addEventListener(
                "error",
                () => reject(new Error("Fixture failed to load")),
                { once: true },
              );
              video.load();
            });
            void video.play();
            return {
              video,
              transport,
              close() {
                closed.push(video);
                video.pause();
                video.remove();
              },
            };
          },
        });
      const hass = {
        config: { time_zone: "UTC", components: ["camera_optics"] },
        states: {
          "camera.front": {
            entity_id: "camera.front",
            state: "streaming",
            attributes: { friendly_name: "Front" },
          },
        },
        hassUrl: (path: string) => path,
        connection: {
          subscribeMessage: async () => () => undefined,
        },
        callService: async () => undefined,
        callWS: async (message: { type: string }) =>
          message.type === "camera_optics/live/source"
            ? {
                type: "frigate_go2rtc",
                id: "frigate_go2rtc:fixture:front",
                frigate_instance_id: "frigate",
                stream_name: "front",
              }
            : undefined,
      };
      const first = document.querySelector("camera-optics-card") as CameraCard;
      const second = document.createElement("camera-optics-card") as CameraCard;
      first.id = "primary-camera";
      second.id = "additional-camera";
      second.style.cssText = "position:fixed;top:0;right:0;width:400px";
      for (const card of [first, second]) {
        card.setConfig({
          type: "custom:camera-optics-card",
          stage_type: "camera_only",
          cameras: [
            {
              entity_id: "camera.front",
              connection:
                transport === "mse" ? "frigate_go2rtc" : "home_assistant",
            },
          ],
        });
        card.hass = hass;
      }
      first.after(second);
    }, transport);

    const inlineVideo = ".fallback-host:not(.candidate) video";
    const primary = page.locator(`#primary-camera ${inlineVideo}`);
    const additional = page.locator(`#additional-camera ${inlineVideo}`);
    for (const view of [primary, additional]) {
      await expect(view).toBeVisible();
      await expect
        .poll(() =>
          view.evaluate((video) => (video as HTMLVideoElement).currentTime),
        )
        .toBeGreaterThan(0);
    }
    const inspectOutput = (element: Element) => {
      const video = element as HTMLVideoElement;
      const { players } = (
        window as Window & {
          fallbackFixture?: { players: HTMLVideoElement[] };
        }
      ).fallbackFixture!;
      return {
        attempts: players.length,
        supplemental: players.indexOf(video) !== 0,
        mirrored: video.srcObject instanceof MediaStream,
      };
    };
    const primaryOutput = await primary.evaluate(inspectOutput);
    const output = primaryOutput.supplemental ? primary : additional;
    const remaining = primaryOutput.supplemental ? additional : primary;
    const outputs = await output.evaluate(inspectOutput);
    expect(outputs.supplemental).toBe(true);
    expect(outputs.attempts).toBe(outputs.mirrored ? 1 : 2);
    if (transport === "mse") expect(outputs.mirrored).toBe(false);
    await output.evaluate((element) => {
      const root = element.getRootNode() as ShadowRoot;
      let host = root.host;
      while (host.localName !== "camera-optics-card") {
        host = (host.getRootNode() as ShadowRoot).host;
      }
      host.remove();
      return new Promise<void>((resolve) => queueMicrotask(resolve)).then(
        () => {
          if ((element as HTMLVideoElement).srcObject)
            throw new Error("Removed view still holds the captured stream");
        },
      );
    });
    await expect(remaining).toBeVisible();
    await expect
      .poll(() =>
        remaining.evaluate(() => {
          const { closed } = (
            window as Window & {
              fallbackFixture?: { closed: HTMLVideoElement[] };
            }
          ).fallbackFixture!;
          return closed.length;
        }),
      )
      .toBe(outputs.mirrored ? 0 : 1);
  });
}
