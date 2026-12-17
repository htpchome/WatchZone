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
    receiverSigningPending: boolean;
    releaseReceiver(): void;
    video: HTMLVideoElement;
    load(): void;
    stop(): void;
  };
};

test("plays signed HLS before the receiver is ready and aborts its fetch on close", async ({
  browserName,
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
  await page.evaluate(async (browserName) => {
    const modulePath =
      "/src/features/media-viewer/recorded-media-playback.controller.ts";
    const { RecordedMediaPlaybackController } = (await import(
      modulePath
    )) as typeof import("../../src/features/media-viewer/recorded-media-playback.controller");
    const video = document.createElement("video");
    if (browserName === "webkit")
      Object.defineProperty(video, "webkitShowPlaybackTargetPicker", {
        value: () => undefined,
      });
    else
      Object.defineProperty(video, "remote", {
        value: { prompt: () => Promise.resolve() },
      });
    video.autoplay = true;
    video.playsInline = true;
    document.body.append(video);
    const state: PlaybackTestWindow["recordedHlsTest"] = {
      aborted: false,
      failed: false,
      ready: false,
      receiverSigningPending: false,
      releaseReceiver: () => undefined,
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
      callWS: async ({ path }: { path: string }) => {
        if (path.startsWith("/api/camera_optics/recorded-media/")) {
          state.receiverSigningPending = true;
          await new Promise<void>(
            (resolve) => (state.releaseReceiver = resolve),
          );
          state.receiverSigningPending = false;
        }
        return { path: `${path}?authSig=${encodeURIComponent(path)}` };
      },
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
          {
            content_type: "application/vnd.apple.mpegurl",
            remote_playback_only: true,
            transport: "hls",
            url: "/api/camera_optics/recorded-media/camera.front/100/110/master.m3u8",
          },
        ],
        title: "Recorded HLS regression",
      });
    };
    state.stop = () => controller.stop(video);
    state.load();
  }, browserName);
  try {
    await page.waitForFunction(() => {
      const state = (window as unknown as PlaybackTestWindow).recordedHlsTest;
      return state.ready && state.video.videoWidth > 0;
    });
    const localSource = await page.evaluate(() => {
      const state = (window as unknown as PlaybackTestWindow).recordedHlsTest;
      return {
        url: state.video.currentSrc,
        signing: state.receiverSigningPending,
      };
    });
    expect(localSource.signing).toBe(true);
    expect(localSource.url).toMatch(/^blob:/);
    await page.evaluate(() =>
      (
        window as unknown as PlaybackTestWindow
      ).recordedHlsTest.releaseReceiver(),
    );
    await expect(
      page.locator("source[data-wzc-remote-playback-source]"),
    ).toHaveAttribute(
      "src",
      /recorded-media\/camera.front\/100\/110\/master\.m3u8\?authSig=/,
    );
    expect(
      await page.evaluate(
        () =>
          (window as unknown as PlaybackTestWindow).recordedHlsTest.video
            .currentSrc,
      ),
    ).toBe(localSource.url);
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
