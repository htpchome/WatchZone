import { readFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";

const initFile = readFileSync(
  new URL("./fixtures/recording-init.mp4", import.meta.url),
);
const segmentFile = readFileSync(
  new URL("./fixtures/recording-segment.m4s", import.meta.url),
);
const exportFile = readFileSync(
  new URL("./fixtures/recording.mp4", import.meta.url),
);
const networkBase = "/camera_optics/frontend/media-network/";
const mediaBase = "/api/frigate/test/vod/network/";
const playlist = `#EXTM3U
#EXT-X-VERSION:7
#EXT-X-TARGETDURATION:1
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-MAP:URI="init.mp4"
${Array.from({ length: 24 }, (_, index) => `#EXTINF:1.000000,\nsegment-${index}.m4s`).join("\n")}
#EXT-X-ENDLIST
`;

// Reuse the real one-second sample, shifting its decode timestamp. This
// creates a seekable 24-second fixture without new binary assets or encoding.
function segmentAt(second: number): Buffer {
  const segment = Buffer.from(segmentFile);
  const type = segment.indexOf("tfdt");
  if (type < 0) throw new Error("Recording fixture has no decode timestamp");
  if (segment[type + 4] === 1) {
    segment.writeBigUInt64BE(BigInt(second * 12_800), type + 8);
  } else {
    segment.writeUInt32BE(second * 12_800, type + 8);
  }
  // A legal ignored MP4 box makes this tiny sample exercise progressive
  // delivery across multiple network chunks without adding encoded media.
  const padding = Buffer.alloc(512 * 1024);
  padding.writeUInt32BE(padding.length, 0);
  padding.write("free", 4);
  return Buffer.concat([segment, padding]);
}

const rootWorker = `
const requests = [];
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  requests.push(new URL(event.request.url).pathname);
  event.respondWith(fetch(event.request).catch(() => Response.error()));
});
self.addEventListener("message", event => event.ports[0].postMessage(requests));
`;

type NetworkTestWindow = Window & {
  networkPlayback: {
    video: HTMLVideoElement;
    failed: boolean;
    ready: boolean;
    load(mode?: "timeline" | "recording" | "export"): void;
    seek(time: number): void;
    stop(): void;
  };
};

test("isolates timeline HLS while recording dialogs and native exports use ordinary playback", async ({
  page,
}) => {
  const transfers: {
    path: string;
    bytes: number;
    closed: boolean;
    phase: number;
  }[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  let slowSegments = false;
  let phase = 0;
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === "/") {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end(
        "<!doctype html><title>Recorded HLS network lifecycle</title>",
      );
      return;
    }
    if (path === "/network-test-root-worker.js") {
      response.writeHead(200, {
        "Content-Type": "application/javascript",
        "Service-Worker-Allowed": "/",
      });
      response.end(rootWorker);
      return;
    }
    if (path.startsWith(mediaBase)) {
      if (
        new URL(request.url ?? "/", "http://localhost").searchParams.get(
          "authSig",
        ) !== path
      ) {
        response.writeHead(403);
        response.end();
        return;
      }
      const transfer = { path, bytes: 0, closed: false, phase };
      transfers.push(transfer);
      if (path.endsWith("index.m3u8")) {
        response.writeHead(200, {
          "Content-Type": "application/vnd.apple.mpegurl",
        });
        response.end(playlist);
        return;
      }
      const segmentIndex = path.match(/segment-(\d+)\.m4s$/u)?.[1];
      if (!path.endsWith("init.mp4") && segmentIndex === undefined) {
        response.writeHead(404);
        response.end();
        return;
      }
      const index = Number(segmentIndex);
      const body = path.endsWith("init.mp4") ? initFile : segmentAt(index);
      response.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Length": body.length,
      });
      let offset = 0;
      const slow = slowSegments;
      const timer = setInterval(() => {
        const chunk = body.subarray(offset, offset + (slow ? 8 : 16_384));
        offset += chunk.length;
        transfer.bytes += chunk.length;
        response.write(chunk);
        if (offset === body.length) {
          clearInterval(timer);
          response.end();
        }
      }, 10);
      response.on("close", () => {
        transfer.closed = true;
        clearInterval(timer);
      });
      return;
    }
    if (path === "/api/camera_optics/exports/media/test/video") {
      response.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Length": exportFile.length,
      });
      response.end(exportFile);
      return;
    }
    // Real HTTP is necessary: Playwright routes do not model fetches owned by a
    // service worker. Vite only supplies transformed production source modules.
    const workerSource = path.startsWith(networkBase)
      ? `/src/features/media-viewer/hls-network/${path.slice(networkBase.length).replace(/-worker\.js$/u, ".worker.ts")}`
      : (request.url ?? "/");
    const upstream = httpRequest(
      new URL(workerSource, "http://127.0.0.1:5173"),
      (proxied) => {
        response.writeHead(proxied.statusCode ?? 502, proxied.headers);
        proxied.pipe(response);
      },
    );
    upstream.on("error", () => {
      response.writeHead(502);
      response.end();
    });
    upstream.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await page.goto(origin);
    await page.evaluate(async () => {
      const environmentPath = "/@vite/env";
      await import(environmentPath);
      await navigator.serviceWorker.register("/network-test-root-worker.js", {
        scope: "/",
      });
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) =>
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            () => resolve(),
            { once: true },
          ),
        );
      }
      const modulePath =
        "/src/features/media-viewer/recorded-media-playback.controller.ts";
      const { RecordedMediaPlaybackController } = (await import(
        modulePath
      )) as typeof import("../../src/features/media-viewer/recorded-media-playback.controller");
      const video = document.createElement("video");
      video.muted = true;
      video.autoplay = true;
      video.playsInline = true;
      document.body.append(video);
      const state: NetworkTestWindow["networkPlayback"] = {
        video,
        failed: false,
        ready: false,
        load: () => undefined,
        seek: () => undefined,
        stop: () => undefined,
      };
      (window as unknown as NetworkTestWindow).networkPlayback = state;
      const api = {
        resolveUrl: (path: string) => new URL(path, location.origin).href,
        callWS: async ({ path }: { path: string }) => ({
          path: `${path}?authSig=${encodeURIComponent(path)}`,
        }),
      };
      const controller = new RecordedMediaPlaybackController(
        () => api as never,
        () => {
          state.failed = true;
        },
        () => {
          state.ready = true;
        },
      );
      state.load = (mode = "timeline") => {
        const native = mode === "export";
        state.ready = false;
        void controller.load(video, {
          id: "network-regression",
          kind: "video",
          presentation: native ? "export" : "recording",
          ...(mode === "timeline" ? { networkIsolation: true as const } : {}),
          title: "Network regression",
          preferredTransport: native ? "file" : "hls",
          sources: [
            {
              content_type: native
                ? "video/mp4"
                : "application/vnd.apple.mpegurl",
              transport: native ? "file" : "hls",
              url: native
                ? "/api/camera_optics/exports/media/test/video"
                : "/api/frigate/test/vod/network/index.m3u8",
            },
          ],
        });
      };
      state.seek = (time) => {
        video.currentTime = time;
        controller.resumeAfterSeek();
      };
      state.stop = () => controller.stop(video);
      state.load();
    });
    await page.waitForFunction(() => {
      const { video, ready, failed } = (window as unknown as NetworkTestWindow)
        .networkPlayback;
      if (failed) throw new Error("Recorded HLS failed before its first frame");
      return ready && video.videoWidth > 0;
    });
    expect(
      transfers.filter(({ path }) => path.endsWith(".m4s")).length,
    ).toBeLessThan(24);
    await page.evaluate(() =>
      (window as unknown as NetworkTestWindow).networkPlayback.seek(17),
    );
    await page.waitForFunction(() => {
      const { video } = (window as unknown as NetworkTestWindow)
        .networkPlayback;
      return video.currentTime >= 17 && video.readyState >= 2 && !video.seeking;
    });
    expect(transfers.some(({ path }) => path.endsWith("segment-17.m4s"))).toBe(
      true,
    );
    slowSegments = true;
    phase = 1;
    await page.evaluate(() =>
      (window as unknown as NetworkTestWindow).networkPlayback.load(),
    );
    await expect
      .poll(() =>
        transfers.some(
          ({ path, bytes, closed, phase }) =>
            phase === 1 && path.endsWith(".m4s") && bytes > 0 && !closed,
        ),
      )
      .toBe(true);
    await page.evaluate(() =>
      (window as unknown as NetworkTestWindow).networkPlayback.stop(),
    );
    await expect
      .poll(() =>
        transfers
          .filter(({ path, phase }) => phase === 1 && path.endsWith(".m4s"))
          .every(({ closed }) => closed),
      )
      .toBe(true);
    const closedBytes = transfers.reduce(
      (sum, transfer) => sum + transfer.bytes,
      0,
    );
    await page.waitForTimeout(200);
    expect(transfers.reduce((sum, transfer) => sum + transfer.bytes, 0)).toBe(
      closedBytes,
    );
    await page.evaluate(() =>
      (window as unknown as NetworkTestWindow).networkPlayback.load("export"),
    );
    await page.waitForFunction(
      () => (window as unknown as NetworkTestWindow).networkPlayback.ready,
    );
    const seen = await page.evaluate(async () => {
      const channel = new MessageChannel();
      const result = new Promise<string[]>((resolve) => {
        channel.port1.onmessage = (event: MessageEvent<string[]>) =>
          resolve(event.data);
      });
      navigator.serviceWorker.controller!.postMessage("requests", [
        channel.port2,
      ]);
      return result;
    });
    expect(seen.filter((path) => path.startsWith(mediaBase))).toEqual([]);
    expect(seen).toContain("/api/camera_optics/exports/media/test/video");
    expect(await page.locator("iframe").count()).toBe(0);
    expect(
      await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL),
    ).toBe(`${origin}/network-test-root-worker.js`);
    expect(
      await page.evaluate(
        () => (window as unknown as NetworkTestWindow).networkPlayback.failed,
      ),
    ).toBe(false);
    expect(errors).toEqual([]);

    slowSegments = false;
    phase = 2;
    await page.evaluate(() =>
      (window as unknown as NetworkTestWindow).networkPlayback.load(
        "recording",
      ),
    );
    await page.waitForFunction(() => {
      const { video, ready, failed } = (window as unknown as NetworkTestWindow)
        .networkPlayback;
      if (failed)
        throw new Error("Recording dialog HLS failed before its first frame");
      return ready && video.videoWidth > 0;
    });
    expect(
      transfers.some(({ path, phase }) => phase === 2 && path.endsWith(".m4s")),
    ).toBe(true);
    expect(
      await page.evaluate(async (mediaBase) => {
        const channel = new MessageChannel();
        const result = new Promise<string[]>((resolve) => {
          channel.port1.onmessage = ({ data }: MessageEvent<string[]>) => {
            channel.port1.close();
            resolve(data);
          };
        });
        navigator.serviceWorker.controller!.postMessage("requests", [
          channel.port2,
        ]);
        return (await result).some((path) => path.startsWith(mediaBase));
      }, mediaBase),
    ).toBe(true);
  } finally {
    await page.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
