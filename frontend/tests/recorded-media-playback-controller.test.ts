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
        readonly preferManagedMediaSource: boolean;
        readonly xhrSetup: (
          xhr: Pick<XMLHttpRequest, "open">,
          url: string,
        ) => Promise<void>;
      },
    ) {
      hlsTestState.preferManagedMediaSource = config.preferManagedMediaSource;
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
      const xhr = {
        open: (_method: string, openedUrl: string) => {
          hlsTestState.openedUrls.push(openedUrl);
        },
      };
      void Promise.all([
        this.config.xhrSetup(xhr, url),
        this.config.xhrSetup(
          xhr,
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
  });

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

  it("reuses the initial signature and signs each exact HLS child request", async () => {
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
  });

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
