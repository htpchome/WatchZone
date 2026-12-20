import { expect, test } from "@playwright/test";

import type { HomeAssistantApi } from "../../src/core/home-assistant";
import type { MediaSessionRequest } from "../../src/core/media-session-manager";
import type { CameraView } from "../../src/stage/camera-presentation/camera-view";

test.use({ hasTouch: true });

test("opens the live stream picker on demand and switches only the selected camera feed", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const setup = async () => {
      const viewPath = "/src/stage/camera-presentation/camera-view.ts";
      const managerPath = "/src/core/media-session-manager.ts";
      await import(viewPath);
      const { getMediaSessionManager } = await import(managerPath);
      const manager = getMediaSessionManager();
      const acquire = manager.acquire.bind(manager);
      manager.acquire = (request: MediaSessionRequest) =>
        acquire({
          ...request,
          factory: async () => {
            const video = document.createElement("video");
            video.dataset.stream = request.key;
            video.play = async () => undefined;
            video.pause = () => undefined;
            return {
              close: () => video.remove(),
              video,
              transport: request.key.includes(":mse") ? "mse" : "hls_native",
            };
          },
        });

      const view = document.createElement("wzc-camera-view") as CameraView;
      view.style.inlineSize = "400px";
      view.style.blockSize = "240px";
      view.active = true;
      view.connect = true;
      view.interactionActive = true;
      view.available = true;
      view.entityId = "camera.front";
      view.connection = "frigate_go2rtc";
      view.api = {
        identity: {},
        connection: {},
        callWS: async (message: {
          type: string;
          entity_id?: string;
          source_key?: string;
        }) => {
          if (message.type.endsWith("/live/sources")) {
            view.dataset.discoveries = String(
              Number(view.dataset.discoveries ?? 0) + 1,
            );
            return message.entity_id === "camera.front"
              ? [{ key: "front_sub", label: "Low bandwidth" }]
              : [];
          }
          if (message.type.endsWith("/live/source")) {
            const stream =
              message.source_key ?? message.entity_id!.split(".")[1]!;
            return {
              id: `frigate_go2rtc:entry:${stream}`,
              type: "frigate_go2rtc",
              frigate_instance_id: "entry",
              stream_name: stream,
              source_key: message.source_key,
            };
          }
        },
        subscribeMessage: async () => () => undefined,
      } as unknown as HomeAssistantApi;
      document.body.replaceChildren(view);
      return true;
    };
    Object.assign(window, { streamPickerSetup: setup() });
  });
  await page.waitForFunction(
    () =>
      (window as typeof window & { streamPickerSetup?: Promise<boolean> })
        .streamPickerSetup,
  );

  const view = page.locator("wzc-camera-view");
  const video = view.locator(".fallback-host video");
  await expect(video).toHaveAttribute("data-stream", /:front:mse$/);
  await expect(view).not.toHaveAttribute("data-discoveries", /.+/);
  const trigger = view.getByRole("button", { name: "Live source: MSE" });
  await view.hover();
  await trigger.tap();
  const picker = view.getByRole("group", { name: "Live stream" });
  await expect(
    picker.getByRole("button", { name: "Main stream" }),
  ).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: "Low bandwidth" }).tap();
  await expect(video).toHaveAttribute("data-stream", /:front_sub:mse$/);
  await expect(view).toHaveJSProperty("frigateStream", undefined);

  await view.hover();
  await trigger.click();
  await expect(
    picker.getByRole("button", { name: "Low bandwidth" }),
  ).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: "Main stream" }).click();
  await expect(video).toHaveAttribute("data-stream", /:front:mse$/);

  await view.evaluate((element) => {
    (element as CameraView).entityId = "camera.side";
  });
  await expect(video).toHaveAttribute("data-stream", /:side:mse$/);
  await view.hover();
  await trigger.click();
  await expect(picker.getByRole("button")).toHaveText(["Main stream"]);
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
});
