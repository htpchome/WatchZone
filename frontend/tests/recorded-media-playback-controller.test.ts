import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RecordedMediaPlaybackController,
  resolveUnsignedFrigatePath,
  selectRecordedHlsEngine,
} from "../src/features/media-viewer/recorded-media-playback.controller";

const hlsTestState = vi.hoisted(() => ({
  attachCount: 0,
  openedUrls: [] as string[],
  preferManagedMediaSource: false,
  supported: true,
  loadedSources: [] as string[],
  failedSources: [] as string[],
  fatalErrors: [] as (() => void)[],
  progressive: false,
  useFetch: true,
  fetchSetup: undefined as
    | ((context: { url: string }, init: RequestInit) => Promise<Request>)
    | undefined,
}));

vi.mock("hls.js/dist/hls.light.mjs", () => ({
  default: class FakeHls {
    public static readonly Events = {
      ERROR: "error",
      MEDIA_ATTACHED: "media-attached",
    };

    public static isSupported(): boolean {
      return hlsTestState.supported;
    }

    public media: HTMLVideoElement | null = null;
    private readonly handlers = new Map<
      string,
      Set<(event: string, data: unknown) => void>
    >();

    public constructor(
      private readonly config: {
        readonly progressive: boolean;
        readonly preferManagedMediaSource: boolean;
        readonly fetchSetup: (
          context: { url: string },
          init: RequestInit,
        ) => Promise<Request>;
        readonly xhrSetup: (
          xhr: Pick<XMLHttpRequest, "open">,
          url: string,
        ) => Promise<void>;
      },
    ) {
      hlsTestState.preferManagedMediaSource = config.preferManagedMediaSource;
      hlsTestState.progressive = config.progressive;
      hlsTestState.fetchSetup = config.fetchSetup;
      hlsTestState.fatalErrors.push(() =>
        this.handlers.get("error")?.forEach((handler) =>
          handler("error", {
            fatal: true,
            error: new Error("Late source failure"),
          }),
        ),
      );
    }

    public attachMedia(video: HTMLVideoElement): void {
      this.media = video;
      hlsTestState.attachCount += 1;
      this.handlers.get("media-attached")?.forEach((handler) =>
        handler("media-attached", {
          media: video,
        }),
      );
    }

    public loadSource(url: string): void {
      hlsTestState.loadedSources.push(url);
      if (hlsTestState.failedSources.some((path) => url.includes(path))) {
        queueMicrotask(() =>
          this.handlers.get("error")?.forEach((handler) =>
            handler("error", {
              fatal: true,
              error: new Error("Unavailable experimental source"),
            }),
          ),
        );
        return;
      }
      const xhr = {
        open: (_method: string, openedUrl: string) => {
          hlsTestState.openedUrls.push(openedUrl);
        },
      };
      const setup = async (requestUrl: string): Promise<void> => {
        if (hlsTestState.useFetch) {
          const request = await this.config.fetchSetup(
            { url: requestUrl },
            { method: "GET", credentials: "same-origin" },
          );
          hlsTestState.openedUrls.push(request.url);
        } else await this.config.xhrSetup(xhr, requestUrl);
      };
      void Promise.all([
        setup(url),
        setup(
          "https://ha.example/api/frigate/main/vod/front/init-v1.mp4?authSig=parent",
        ),
      ]).then(() => this.media?.dispatchEvent(new Event("loadeddata")));
    }

    public on(
      event: string,
      handler: (event: string, data: never) => void,
    ): void {
      const handlers = this.handlers.get(event) ?? new Set();
      handlers.add(handler as (event: string, data: unknown) => void);
      this.handlers.set(event, handlers);
    }
    public off(
      event: string,
      handler: (event: string, data: never) => void,
    ): void {
      this.handlers
        .get(event)
        ?.delete(handler as (event: string, data: unknown) => void);
    }
    public destroy(): void {}
    public detachMedia(): void {
      this.media = null;
    }
    public resumeBuffering(): void {}
  },
}));

describe("RecordedMediaPlaybackController", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    hlsTestState.useFetch = true;
    hlsTestState.fetchSetup = undefined;
    hlsTestState.supported = true;
    hlsTestState.failedSources.length = 0;
    hlsTestState.loadedSources.length = 0;
    hlsTestState.fatalErrors.length = 0;
  });

  it.each(["playing", "paused", "closed"] as const)(
    "falls back once after a repackaged stream fails while %s and preserves playback state",
    async (mode) => {
      const originalPath = "/api/frigate/main/vod/front/index.m3u8";
      const experimentalPath =
        "/api/camera_optics/recorded-media/camera.front/100/160/repackaged.m3u8";
      let releaseOriginal = (): void => undefined;
      const originalHeld = new Promise<void>((resolve) => {
        releaseOriginal = resolve;
      });
      const api = {
        callWS: async ({ path }: { path: string }) => {
          if (path === originalPath && mode === "closed") await originalHeld;
          return { path: `${path}?authSig=exact` };
        },
        resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
      };
      const ready = vi.fn();
      const failed = vi.fn();
      const fallback = vi.fn();
      const controller = new RecordedMediaPlaybackController(
        () => api as never,
        failed,
        ready,
        vi.fn(),
        fallback,
      );
      const video = document.createElement("video");
      let paused = true;
      vi.spyOn(video, "paused", "get").mockImplementation(() => paused);
      vi.spyOn(video, "load").mockImplementation(() => undefined);
      vi.spyOn(video, "pause").mockImplementation(() => {
        paused = true;
      });
      vi.spyOn(video, "play").mockImplementation(async () => {
        paused = false;
      });
      await controller.load(video, {
        id: "runtime-repackaging-fallback",
        kind: "video",
        presentation: "recording",
        preferredTransport: "hls",
        title: "Recording",
        repackagingEnabled: true,
        sources: [
          {
            content_type: "application/vnd.apple.mpegurl",
            transport: "hls",
            url: originalPath,
          },
          {
            content_type: "application/vnd.apple.mpegurl",
            transport: "hls",
            url: experimentalPath,
            repackaging_only: true,
          },
        ],
      });
      video.currentTime = 42;
      video.muted = false;
      video.volume = 0.35;
      if (mode === "paused") video.pause();
      const oldError = hlsTestState.fatalErrors[0];
      oldError();
      if (mode === "closed") {
        controller.stop(video);
        releaseOriginal();
        await vi.waitFor(() => expect(fallback).toHaveBeenCalledOnce());
        await Promise.resolve();
        expect(ready).toHaveBeenCalledOnce();
      } else {
        await vi.waitFor(() => expect(ready).toHaveBeenCalledTimes(2));
        expect(video.currentTime).toBe(42);
        expect(video.muted).toBe(false);
        expect(video.volume).toBe(0.35);
        expect(video.paused).toBe(mode === "paused");
        expect(
          hlsTestState.loadedSources.map((url) => new URL(url).pathname),
        ).toEqual([experimentalPath, originalPath]);
      }
      oldError();
      expect(fallback).toHaveBeenCalledOnce();
      expect(failed).not.toHaveBeenCalled();
      controller.stop(video);
    },
  );

  it.each([
    "disabled",
    "enabled",
    "failure",
    "unsupported",
    "catalyst",
  ] as const)(
    "selects repackaged media only when opted in and managed HLS is usable: %s",
    async (outcome) => {
      const originalPath = "/api/frigate/main/vod/front/index.m3u8";
      const experimentalPath =
        "/api/camera_optics/recorded-media/camera.front/100/110/repackaged.m3u8";
      const signedPaths: string[] = [];
      const api = {
        callWS: async ({ path }: { path: string }) => {
          signedPaths.push(path);
          return { path: `${path}?authSig=exact` };
        },
        resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
      };
      const ready = vi.fn();
      const failed = vi.fn();
      const fallback = vi.fn();
      const controller = new RecordedMediaPlaybackController(
        () => api as never,
        failed,
        ready,
        vi.fn(),
        fallback,
      );
      const video = document.createElement("video");
      vi.spyOn(video, "load").mockImplementation(() => {
        queueMicrotask(() => video.dispatchEvent(new Event("loadeddata")));
      });
      vi.spyOn(video, "pause").mockImplementation(() => undefined);
      vi.spyOn(video, "play").mockResolvedValue(undefined);
      vi.spyOn(video, "canPlayType").mockReturnValue("probably");
      if (outcome === "failure")
        hlsTestState.failedSources.push("repackaged.m3u8");
      if (outcome === "unsupported") hlsTestState.supported = false;
      if (outcome === "catalyst") {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
          "Macintosh Home Assistant",
        );
      }
      await controller.load(video, {
        id: "repackaging-selection",
        kind: "video",
        presentation: "review",
        preferredTransport: "hls",
        title: "Review",
        repackagingEnabled: outcome !== "disabled",
        sources: [
          {
            content_type: "application/vnd.apple.mpegurl",
            transport: "hls",
            url: originalPath,
          },
          {
            content_type: "application/vnd.apple.mpegurl",
            transport: "hls",
            url: experimentalPath,
            repackaging_only: true,
          },
        ],
      });
      expect(ready).toHaveBeenCalledOnce();
      expect(failed).not.toHaveBeenCalled();
      expect(fallback).toHaveBeenCalledTimes(
        outcome === "failure" ||
          outcome === "unsupported" ||
          outcome === "catalyst"
          ? 1
          : 0,
      );
      const loadedPaths = hlsTestState.loadedSources.map(
        (url) => new URL(url).pathname,
      );
      expect(loadedPaths).toEqual(
        outcome === "enabled"
          ? [experimentalPath]
          : outcome === "failure"
            ? [experimentalPath, originalPath]
            : outcome === "disabled"
              ? [originalPath]
              : [],
      );
      if (outcome === "disabled" || outcome === "catalyst") {
        expect(signedPaths).not.toContain(experimentalPath);
      }
      if (outcome === "unsupported" || outcome === "catalyst") {
        expect(video.src).toBe(
          `https://ha.example${originalPath}?authSig=exact`,
        );
      }
      controller.stop(video);
    },
  );

  it("prefers managed HLS when both engines are available", () => {
    expect(selectRecordedHlsEngine({ isCatalyst: false }, true, true)).toBe(
      "hls_js",
    );
  });

  it("falls back to native HLS when managed HLS is unavailable", () => {
    expect(selectRecordedHlsEngine({ isCatalyst: false }, false, true)).toBe(
      "native",
    );
  });

  it("keeps Catalyst on native HLS even when managed HLS is available", () => {
    expect(selectRecordedHlsEngine({ isCatalyst: true }, true, true)).toBe(
      "native",
    );
    expect(
      selectRecordedHlsEngine({ isCatalyst: true }, true, false),
    ).toBeUndefined();
  });

  it("removes inherited authentication before signing an exact Frigate request", () => {
    expect(
      resolveUnsignedFrigatePath(
        "https://ha.example/api/frigate/main/vod/front/index.m3u8?v=one&authSig=parent",
        "https://ha.example",
      ),
    ).toBe("/api/frigate/main/vod/front/index.m3u8?v=one");
  });

  it("does not sign cross-origin or non-Frigate media requests", () => {
    expect(
      resolveUnsignedFrigatePath(
        "https://frigate.example/api/frigate/main/vod/front/index.m3u8",
        "https://ha.example",
      ),
    ).toBeUndefined();
    expect(
      resolveUnsignedFrigatePath(
        "https://ha.example/local/recording.m3u8",
        "https://ha.example",
      ),
    ).toBeUndefined();
  });

  it.each(["fetch", "xhr"] as const)(
    "reuses signatures and signs exact HLS children with %s",
    async (loader) => {
      hlsTestState.useFetch = loader === "fetch";
      hlsTestState.attachCount = 0;
      hlsTestState.openedUrls.length = 0;
      const signedPaths: string[] = [];
      const api = {
        callWS: vi.fn(async (message: Readonly<Record<string, unknown>>) => {
          const path = String(message.path);
          signedPaths.push(path);
          return {
            path: `${path}${path.includes("?") ? "&" : "?"}authSig=exact`,
          };
        }),
        resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
      };
      const ready = vi.fn();
      const controller = new RecordedMediaPlaybackController(
        () => api as never,
        vi.fn(),
        ready,
      );
      const video = document.createElement("video");
      vi.spyOn(video, "load").mockImplementation(() => undefined);
      vi.spyOn(video, "pause").mockImplementation(() => undefined);
      vi.spyOn(video, "play").mockResolvedValue(undefined);

      await controller.load(video, {
        id: "recording-1",
        kind: "video",
        preferredTransport: "hls",
        presentation: "event",
        sources: [
          {
            content_type: "application/vnd.apple.mpegurl",
            transport: "hls",
            url: "/api/frigate/main/vod/front/index.m3u8?v=one",
          },
          {
            content_type: "video/mp4",
            transport: "file",
            url: "/api/frigate/main/vod/front/recording.mp4",
          },
        ],
        title: "Recording",
      });

      expect(signedPaths).toEqual([
        "/api/frigate/main/vod/front/index.m3u8?v=one",
        "/api/frigate/main/vod/front/recording.mp4",
        "/api/frigate/main/vod/front/init-v1.mp4",
      ]);
      expect(hlsTestState.openedUrls).toEqual([
        "https://ha.example/api/frigate/main/vod/front/index.m3u8?v=one&authSig=exact",
        "https://ha.example/api/frigate/main/vod/front/init-v1.mp4?authSig=exact",
      ]);
      expect(ready).toHaveBeenCalledOnce();
      const remoteSources = [
        ...video.querySelectorAll<HTMLSourceElement>(
          "source[data-wzc-remote-playback-source]",
        ),
      ];
      expect(remoteSources.map(({ src, type }) => ({ src, type }))).toEqual([
        {
          src: "https://ha.example/api/frigate/main/vod/front/recording.mp4?authSig=exact",
          type: "video/mp4",
        },
      ]);
      expect(video.disableRemotePlayback).toBe(false);
      expect(hlsTestState.attachCount).toBe(1);
      expect(hlsTestState.progressive).toBe(true);
      if (loader === "fetch") {
        const abort = new AbortController();
        const request = await hlsTestState.fetchSetup!(
          {
            url: "https://ha.example/api/frigate/main/vod/front/init-v1.mp4?authSig=parent",
          },
          {
            method: "GET",
            mode: "cors",
            credentials: "same-origin",
            headers: new Headers({
              Range: "bytes=128-255",
              "X-Test": "preserved",
            }),
            signal: abort.signal,
          },
        );
        expect(request.url).toBe(
          "https://ha.example/api/frigate/main/vod/front/init-v1.mp4?authSig=exact",
        );
        expect(request.headers.get("Range")).toBe("bytes=128-255");
        expect(request.headers.get("X-Test")).toBe("preserved");
        expect(request.credentials).toBe("same-origin");
        expect(request.mode).toBe("cors");
        expect(request.signal.aborted).toBe(false);
        abort.abort();
        expect(request.signal.aborted).toBe(true);
        // The fetch path uses the same exact-path cache as XHR.
        expect(signedPaths).toHaveLength(3);
        const external = await hlsTestState.fetchSetup!(
          { url: "https://media.example/segment.m4s?authSig=provider" },
          { method: "GET" },
        );
        expect(external.url).toBe(
          "https://media.example/segment.m4s?authSig=provider",
        );
        expect(signedPaths).toHaveLength(3);
        let releaseSignature = (): void => undefined;
        api.callWS.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              releaseSignature = () =>
                resolve({
                  path: "/api/frigate/main/vod/front/segment.m4s?authSig=late",
                });
            }),
        );
        const pendingAbort = new AbortController();
        const pendingRequest = hlsTestState.fetchSetup!(
          {
            url: "https://ha.example/api/frigate/main/vod/front/segment.m4s?authSig=parent",
          },
          { signal: pendingAbort.signal },
        );
        pendingAbort.abort();
        releaseSignature();
        expect((await pendingRequest).signal.aborted).toBe(true);
      }
    },
  );

  it("uses only the receiver-safe source for managed AirPlay", async () => {
    const signedPaths: string[] = [];
    const api = {
      callWS: vi.fn(async (message: Readonly<Record<string, unknown>>) => {
        const path = String(message.path);
        signedPaths.push(path);
        return { path: `${path}?authSig=exact` };
      }),
      resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
    };
    const controller = new RecordedMediaPlaybackController(
      () => api as never,
      vi.fn(),
      vi.fn(),
    );
    const video = document.createElement("video");
    vi.spyOn(video, "load").mockImplementation(() => undefined);
    vi.spyOn(video, "pause").mockImplementation(() => undefined);
    vi.spyOn(video, "play").mockResolvedValue(undefined);

    await controller.load(video, {
      id: "review-1",
      kind: "video",
      preferredTransport: "hls",
      presentation: "review",
      sources: [
        {
          content_type: "application/vnd.apple.mpegurl",
          transport: "hls",
          url: "/api/frigate/main/vod/front/index.m3u8",
        },
        {
          content_type: "application/vnd.apple.mpegurl",
          remote_playback_only: true,
          transport: "hls",
          url: "/api/camera_optics/recorded-media/camera.front/100/110/master.m3u8",
        },
      ],
      title: "Review",
    });

    expect(signedPaths).toContain(
      "/api/camera_optics/recorded-media/camera.front/100/110/master.m3u8",
    );
    expect(
      video.querySelector<HTMLSourceElement>(
        "source[data-wzc-remote-playback-source]",
      )?.src,
    ).toBe(
      "https://ha.example/api/camera_optics/recorded-media/camera.front/100/110/master.m3u8?authSig=exact",
    );
  });

  it.each([
    {
      name: "prepares receiver signing before primary signing finishes",
      stop: false,
    },
    {
      name: "ignores preparation completed after the player closes",
      stop: true,
    },
  ])("$name", async ({ stop }) => {
    hlsTestState.attachCount = 0;
    const primaryPath = "/api/frigate/main/vod/front/index.m3u8";
    const receiverPath =
      "/api/camera_optics/recorded-media/camera.front/100/110/master.m3u8";
    const pending = new Map<string, () => void>();
    const api = {
      callWS: async (message: Readonly<Record<string, unknown>>) => {
        const path = String(message.path);
        if (path === primaryPath || path === receiverPath) {
          await new Promise<void>((resolve) => pending.set(path, resolve));
        }
        return { path: `${path}?authSig=exact` };
      },
      resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
    };
    const ready = vi.fn();
    const failed = vi.fn();
    const controller = new RecordedMediaPlaybackController(
      () => api as never,
      failed,
      ready,
    );
    const video = document.createElement("video");
    vi.spyOn(video, "load").mockImplementation(() => undefined);
    vi.spyOn(video, "pause").mockImplementation(() => undefined);
    const play = vi.spyOn(video, "play").mockResolvedValue(undefined);
    const loading = controller.load(video, {
      id: "review-pending",
      kind: "video",
      presentation: "review",
      preferredTransport: "hls",
      sources: [
        {
          content_type: "application/vnd.apple.mpegurl",
          transport: "hls",
          url: primaryPath,
        },
        {
          content_type: "application/vnd.apple.mpegurl",
          remote_playback_only: true,
          transport: "hls",
          url: receiverPath,
        },
      ],
      title: "Pending Review",
    });

    // Both signatures must be requested while neither response is available.
    await vi.waitFor(() => expect(pending.size).toBe(2));
    expect(hlsTestState.attachCount).toBe(0);
    if (stop) controller.stop(video);
    pending.get(primaryPath)!();
    await Promise.resolve();
    expect(hlsTestState.attachCount).toBe(0);
    pending.get(receiverPath)!();
    await loading;

    expect(hlsTestState.attachCount).toBe(stop ? 0 : 1);
    expect(ready).toHaveBeenCalledTimes(stop ? 0 : 1);
    expect(play).toHaveBeenCalledTimes(stop ? 0 : 1);
    expect(failed).not.toHaveBeenCalled();
    expect(video.querySelector("source")?.src).toBe(
      stop ? undefined : `https://ha.example${receiverPath}?authSig=exact`,
    );
  });

  it.each(["timeout", "error", "close", "replacement", "fallback"] as const)(
    "settles a pending browser play request on %s without late readiness",
    async (outcome) => {
      vi.useFakeTimers();
      let releasePlay = (): void => undefined;
      const pendingPlay = new Promise<void>((resolve) => {
        releasePlay = resolve;
      });
      const ready = vi.fn();
      const failed = vi.fn();
      const api = {
        callWS: async (message: Readonly<Record<string, unknown>>) => ({
          path: `${String(message.path)}?authSig=exact`,
        }),
        resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
      };
      const controller = new RecordedMediaPlaybackController(
        () => api as never,
        failed,
        ready,
      );
      const video = document.createElement("video");
      vi.spyOn(video, "load").mockImplementation(() => undefined);
      vi.spyOn(video, "pause").mockImplementation(() => undefined);
      const play = vi
        .spyOn(video, "play")
        .mockResolvedValue(undefined)
        .mockReturnValueOnce(pendingPlay);
      const source = {
        content_type: "application/vnd.apple.mpegurl",
        transport: "hls",
        url: "/api/frigate/main/vod/front/index.m3u8",
      } as const;
      const request = {
        id: "review-pending-play",
        kind: "video",
        presentation: "review",
        preferredTransport: "hls",
        sources: [
          source,
          ...(outcome === "fallback"
            ? [{ ...source, url: "/api/frigate/main/vod/front/master.m3u8" }]
            : []),
        ],
        title: "Pending playback",
      } as const;
      const loading = controller.load(video, request);
      await vi.waitFor(() => expect(play).toHaveBeenCalledOnce());
      expect(ready).not.toHaveBeenCalled();
      expect(failed).not.toHaveBeenCalled();

      if (outcome === "timeout" || outcome === "fallback") {
        await vi.advanceTimersByTimeAsync(12_000);
      } else if (outcome === "error") {
        video.dispatchEvent(new Event("error"));
      } else if (outcome === "replacement") {
        play.mockResolvedValue(undefined);
        await controller.load(video, { ...request, id: "replacement" });
      } else {
        controller.stop(video);
      }
      await loading;
      const expectedReady =
        outcome === "replacement" || outcome === "fallback" ? 1 : 0;
      const expectedFailed =
        outcome === "timeout" || outcome === "error" ? 1 : 0;
      expect(ready).toHaveBeenCalledTimes(expectedReady);
      expect(failed).toHaveBeenCalledTimes(expectedFailed);
      expect(vi.getTimerCount()).toBe(0);

      releasePlay();
      await pendingPlay;
      await vi.advanceTimersByTimeAsync(12_000);
      expect(ready).toHaveBeenCalledTimes(expectedReady);
      expect(failed).toHaveBeenCalledTimes(expectedFailed);
      expect(vi.getTimerCount()).toBe(0);
      controller.stop(video);
    },
  );

  it("detaches a disconnecting file player from its signed source", () => {
    const controller = new RecordedMediaPlaybackController(
      () => undefined,
      vi.fn(),
      vi.fn(),
    );
    const video = document.createElement("video");
    video.src = "https://example.test/signed-export.mp4";
    const pause = vi.spyOn(video, "pause").mockImplementation(() => undefined);
    const load = vi.spyOn(video, "load").mockImplementation(() => undefined);

    controller.stop(video);

    expect(pause).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledOnce();
    expect(video.getAttribute("src")).toBeNull();
  });
});
