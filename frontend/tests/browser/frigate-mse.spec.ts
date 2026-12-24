import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

const init = readFileSync(
  new URL("./fixtures/recording-init.mp4", import.meta.url),
);
const segment = readFileSync(
  new URL("./fixtures/recording-segment.m4s", import.meta.url),
);

for (const managedOnly of [false, true]) {
  test(`Frigate MSE decodes the signed socket's first frame${managedOnly ? " with a managed source" : ""}`, async ({
    page,
  }) => {
    await page.routeWebSocket(
      (url) => url.pathname === "/api/frigate/test/go2rtc/ws/api/ws",
      (socket) => {
        socket.onMessage((message) => {
          expect(JSON.parse(String(message)).type).toBe("mse");
          socket.send(
            JSON.stringify({
              type: "mse",
              value: 'video/mp4; codecs="avc1.42c00a"',
            }),
          );
          socket.send(Buffer.concat([init, segment]));
        });
      },
    );

    await page.goto("/");
    if (managedOnly) {
      test.skip(
        !(await page.evaluate(() => "ManagedMediaSource" in window)),
        "Requires a native ManagedMediaSource implementation",
      );
    }

    const result = await page.evaluate(async (managedOnly) => {
      if (managedOnly)
        Object.defineProperty(window, "MediaSource", { value: undefined });
      const adapter = "/src/providers/frigate/live/mse.ts";
      const timing = "/src/core/live-startup-timing.ts";
      const { createFrigateMseConnection } = (await import(
        adapter
      )) as typeof import("../../src/providers/frigate/live/mse");
      const { LiveStartupTiming } = (await import(
        timing
      )) as typeof import("../../src/core/live-startup-timing");
      const connection = await createFrigateMseConnection(
        {
          identity: {} as Parameters<
            typeof createFrigateMseConnection
          >[0]["identity"],
          callWS: async <T>() =>
            ({
              path: "/api/frigate/test/go2rtc/ws/api/ws?src=front&authSig=test",
            }) as T,
          resolveUrl: (path) => path,
          subscribeMessage: async () => () => undefined,
        },
        "camera.front",
        new AbortController().signal,
        () => undefined,
        new LiveStartupTiming("frigate-mse-fixture"),
        { initialMuted: true, onVideo: (video) => document.body.append(video) },
        {
          id: "test:front",
          type: "frigate_go2rtc",
          frigate_instance_id: "test",
          stream_name: "front",
        },
      );
      const result = {
        width: connection.video?.videoWidth,
        transport: connection.transport,
      };
      connection.close();
      return result;
    }, managedOnly);
    expect(result.transport).toBe("mse");
    expect(result.width).toBeGreaterThan(0);
  });
}
