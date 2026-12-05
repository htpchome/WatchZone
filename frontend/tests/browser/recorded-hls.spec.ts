import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

const initFile = readFileSync(
  new URL("./fixtures/recording-init.mp4", import.meta.url),
);
const segmentFile = readFileSync(
  new URL("./fixtures/recording-segment.m4s", import.meta.url),
);
// Remuxed without re-encoding from recording.mp4; these are lifecycle fixtures,
// not a bandwidth benchmark.
const playlist = `#EXTM3U
#EXT-X-VERSION:7
#EXT-X-TARGETDURATION:1
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:VOD
#EXT-X-MAP:URI="init.mp4?authSig=parent"
#EXTINF:1.000000,
segment.m4s?authSig=parent
#EXT-X-ENDLIST
`;

type PlaybackTestWindow = Window & {
  recordedHlsTest: {
    aborted: boolean;
    failed: boolean;
    ready: boolean;
    video: HTMLVideoElement;
    load(): void;
    stop(): void;
  };
};

for (const mode of ["disabled", "enabled", "unavailable"] as const) {
  test(`selects opt-in recorded packaging and falls back safely: ${mode}`, async ({
    page,
  }) => {
    const prefix = "/api/camera_optics/recorded-media/camera.front/100/110/";
    const requested: string[] = [];
    await page.route("**/api/{frigate,camera_optics}/**", async (route) => {
      const url = new URL(route.request().url());
      requested.push(url.pathname);
      const experimental = url.pathname.startsWith(prefix);
      if (
        experimental &&
        url.pathname.endsWith("repackaged.m3u8") &&
        mode === "unavailable"
      ) {
        await route.fulfill({ status: 503, body: "Unavailable" });
        return;
      }
      if (url.pathname.endsWith(".m3u8")) {
        expect(url.searchParams.get("authSig")).toBe(url.pathname);
        const body = experimental
          ? playlist
              .replace(
                "init.mp4?authSig=parent",
                `${prefix}init.mp4?authSig=backend`,
              )
              .replace(
                "segment.m4s?authSig=parent",
                `${prefix}segment.m4s?authSig=backend`,
              )
          : playlist;
        await route.fulfill({
          body,
          contentType: "application/vnd.apple.mpegurl",
        });
      } else {
        expect(url.searchParams.get("authSig")).toBe(
          experimental ? "backend" : url.pathname,
        );
        await route.fulfill({
          body: url.pathname.endsWith("init.mp4") ? initFile : segmentFile,
          contentType: "video/mp4",
        });
      }
    });
    await page.goto("/");
    await page.evaluate(
      async ({ mode, prefix }) => {
        const modulePath =
          "/src/features/media-viewer/recorded-media-playback.controller.ts";
        const { RecordedMediaPlaybackController } = (await import(
          modulePath
        )) as typeof import("../../src/features/media-viewer/recorded-media-playback.controller");
        const video = document.createElement("video");
        video.autoplay = true;
        video.playsInline = true;
        document.body.append(video);
        const state = {
          ready: false,
          failed: false,
          warnings: 0,
          stop: () => undefined as void,
        };
        (window as unknown as { packagingTest: typeof state }).packagingTest =
          state;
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
          () => undefined,
          () => {
            state.warnings += 1;
          },
        );
        state.stop = () => controller.stop(video);
        void controller.load(video, {
          id: "packaging-browser",
          kind: "video",
          presentation: "review",
          preferredTransport: "hls",
          title: "Review",
          repackagingEnabled: mode !== "disabled",
          sources: [
            {
              content_type: "application/vnd.apple.mpegurl",
              transport: "hls",
              url: "/api/frigate/test/vod/front/index.m3u8",
            },
            {
              content_type: "application/vnd.apple.mpegurl",
              transport: "hls",
              url: `${prefix}repackaged.m3u8`,
              repackaging_only: true,
            },
          ],
        });
      },
      { mode, prefix },
    );
    try {
      await page.waitForFunction(
        () =>
          (window as unknown as { packagingTest: { ready: boolean } })
            .packagingTest.ready,
      );
      const result = await page.evaluate(() => {
        const { ready, failed, warnings } = (
          window as unknown as {
            packagingTest: {
              ready: boolean;
              failed: boolean;
              warnings: number;
            };
          }
        ).packagingTest;
        return { ready, failed, warnings };
      });
      expect(result).toEqual({
        ready: true,
        failed: false,
        warnings: mode === "unavailable" ? 1 : 0,
      });
      if (mode === "disabled")
        expect(requested.every((path) => !path.startsWith(prefix))).toBe(true);
      else expect(requested[0]).toBe(`${prefix}repackaged.m3u8`);
      if (mode === "enabled")
        expect(requested.every((path) => path.startsWith(prefix))).toBe(true);
      if (mode === "unavailable")
        expect(requested).toContain("/api/frigate/test/vod/front/index.m3u8");
    } finally {
      await page.evaluate(() =>
        (
          window as unknown as { packagingTest: { stop(): void } }
        ).packagingTest.stop(),
      );
    }
  });
}

test("plays authenticated progressive HLS and aborts its fetch on close", async ({
  page,
}) => {
  let holdSegment = false;
  let segmentPending = false;
  let releaseSegment = (): void => undefined;
  const segmentHeld = new Promise<void>((resolve) => {
    releaseSegment = resolve;
  });
  const requests: { path: string; type: string }[] = [];
  await page.route("**/api/frigate/test/vod/front/**", async (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get("authSig")).toBe(url.pathname);
    requests.push({ path: url.pathname, type: route.request().resourceType() });
    if (url.pathname.endsWith("index.m3u8")) {
      await route.fulfill({
        body: playlist,
        contentType: "application/vnd.apple.mpegurl",
      });
    } else if (url.pathname.endsWith("init.mp4")) {
      await route.fulfill({ body: initFile, contentType: "video/mp4" });
    } else {
      if (holdSegment) {
        segmentPending = true;
        await segmentHeld;
      }
      await route.fulfill({ body: segmentFile, contentType: "video/mp4" });
    }
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const modulePath =
      "/src/features/media-viewer/recorded-media-playback.controller.ts";
    const { RecordedMediaPlaybackController } = (await import(
      modulePath
    )) as typeof import("../../src/features/media-viewer/recorded-media-playback.controller");
    const video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;
    document.body.append(video);
    const state: PlaybackTestWindow["recordedHlsTest"] = {
      aborted: false,
      failed: false,
      ready: false,
      video,
      load: () => undefined,
      stop: () => undefined,
    };
    (window as unknown as PlaybackTestWindow).recordedHlsTest = state;
    const originalFetch = window.fetch;
    window.fetch = (input, init) => {
      if (input instanceof Request && input.url.includes("segment.m4s")) {
        input.signal.addEventListener("abort", () => {
          state.aborted = true;
        });
      }
      return originalFetch.call(window, input, init);
    };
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
    state.load = () => {
      state.ready = false;
      void controller.load(video, {
        id: "recorded-hls-regression",
        kind: "video",
        presentation: "review",
        preferredTransport: "hls",
        sources: [
          {
            content_type: "application/vnd.apple.mpegurl",
            transport: "hls",
            url: "/api/frigate/test/vod/front/index.m3u8",
          },
        ],
        title: "Recorded HLS regression",
      });
    };
    state.stop = () => controller.stop(video);
    state.load();
  });
  try {
    await page.waitForFunction(() => {
      const state = (window as unknown as PlaybackTestWindow).recordedHlsTest;
      return state.ready && state.video.videoWidth > 0;
    });
    expect(requests.map(({ path }) => path)).toEqual([
      "/api/frigate/test/vod/front/index.m3u8",
      "/api/frigate/test/vod/front/init.mp4",
      "/api/frigate/test/vod/front/segment.m4s",
    ]);
    expect(requests.every(({ type }) => type === "fetch")).toBe(true);
    holdSegment = true;
    await page.evaluate(() =>
      (window as unknown as PlaybackTestWindow).recordedHlsTest.load(),
    );
    await expect.poll(() => segmentPending).toBe(true);
    await page.evaluate(() =>
      (window as unknown as PlaybackTestWindow).recordedHlsTest.stop(),
    );
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as PlaybackTestWindow).recordedHlsTest.aborted,
        ),
      )
      .toBe(true);
    expect(
      await page.evaluate(() => {
        const { ready, failed } = (window as unknown as PlaybackTestWindow)
          .recordedHlsTest;
        return { ready, failed };
      }),
    ).toEqual({ ready: false, failed: false });
  } finally {
    releaseSegment();
  }
});
