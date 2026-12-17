import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RecordedMediaPlaybackController,
  resolveUnsignedFrigatePath,
  selectRecordedHlsEngine,
} from "../src/features/media-viewer/recorded-media-playback.controller";

const hlsTestState = vi.hoisted(() => ({
  attachCount: 0,
  rejectAudio: false,
  openedUrls: [] as string[],
  preferManagedMediaSource: false,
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
      return true;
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
      if (
        hlsTestState.rejectAudio &&
        new URL(url).pathname.endsWith("/index.m3u8")
      ) {
        queueMicrotask(() =>
          this.handlers.get("error")?.forEach((handler) =>
            handler("error", {
              fatal: true,
              details: "fragLoadError",
              response: { code: 502 },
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
    hlsTestState.rejectAudio = false;
    hlsTestState.fetchSetup = undefined;
  });

  it.each(["review", "recording"] as const)(
    "advances %s to video-only HLS after audio segments fail with 502",
    async (presentation) => {
      hlsTestState.rejectAudio = true;
      hlsTestState.openedUrls.length = 0;
      const ready = vi.fn(),
        failed = vi.fn();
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
      vi.spyOn(video, "play").mockResolvedValue(undefined);
      await controller.load(video, {
        id: presentation,
        kind: "video",
        presentation,
        preferredTransport: "hls",
        title: "Hall",
        sources: ["index.m3u8", "index-v1.m3u8"].map((name) => ({
          url: `/api/frigate/main/vod/hall/start/1796860800/end/1796864400/${name}`,
          content_type: "application/vnd.apple.mpegurl",
          transport: "hls" as const,
        })),
      });
      expect(ready).toHaveBeenCalledWith(true);
      expect(ready).toHaveBeenCalledOnce();
      expect(failed).not.toHaveBeenCalled();
      expect(
        hlsTestState.openedUrls.some((url) => url.includes("/index-v1.m3u8")),
      ).toBe(true);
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
      Object.defineProperty(video, "remote", { value: { prompt: vi.fn() } });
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
        "/api/frigate/main/vod/front/init-v1.mp4",
        "/api/frigate/main/vod/front/recording.mp4",
      ]);
      expect(hlsTestState.openedUrls).toEqual([
        "https://ha.example/api/frigate/main/vod/front/index.m3u8?v=one&authSig=exact",
        "https://ha.example/api/frigate/main/vod/front/init-v1.mp4?authSig=exact",
      ]);
      expect(ready).toHaveBeenCalledWith(false);
      expect(ready).toHaveBeenCalledOnce();
      await vi.waitFor(() =>
        expect(video.querySelector("source")).not.toBeNull(),
      );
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
    Object.defineProperty(video, "webkitShowPlaybackTargetPicker", {
      value: vi.fn(),
    });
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

    await vi.waitFor(() =>
      expect(video.querySelector("source")).not.toBeNull(),
    );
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
      name: "starts local playback before AirPlay signing finishes",
      airPlay: true,
      stop: false,
    },
    {
      name: "starts local playback before Cast signing finishes",
      airPlay: false,
      stop: false,
    },
    {
      name: "ignores preparation completed after the player closes",
      airPlay: true,
      stop: true,
    },
  ])("$name", async ({ airPlay, stop }) => {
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
    if (airPlay)
      Object.defineProperty(video, "webkitShowPlaybackTargetPicker", {
        value: vi.fn(),
      });
    else Object.defineProperty(video, "remote", { value: { prompt: vi.fn() } });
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

    await vi.waitFor(() => expect(pending.has(primaryPath)).toBe(true));
    expect(pending.has(receiverPath)).toBe(false);
    expect(hlsTestState.attachCount).toBe(0);
    pending.get(primaryPath)!();
    await loading;

    expect(hlsTestState.attachCount).toBe(1);
    expect(ready).toHaveBeenCalledOnce();
    expect(play).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
    expect(video.querySelector("source")).toBeNull();
    expect(pending.has(receiverPath)).toBe(true);
    if (stop) controller.stop(video);
    pending.get(receiverPath)!();
    await new Promise((resolve) => setTimeout(resolve, 0));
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
