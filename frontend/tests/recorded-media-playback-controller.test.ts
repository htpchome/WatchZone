import { describe, expect, it, vi } from "vitest";

import {
  RecordedMediaPlaybackController,
  resolveUnsignedFrigatePath,
  selectRecordedHlsEngine,
} from "../src/features/media-viewer/recorded-media-playback.controller";

const hlsTestState = vi.hoisted(() => ({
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

    private video?: HTMLVideoElement;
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
      this.video = video;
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
      ]).then(() => this.video?.dispatchEvent(new Event("loadeddata")));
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
    public resumeBuffering(): void {}
  },
}));

describe("RecordedMediaPlaybackController", () => {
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
    const remoteSource = video.querySelector(
      "source[data-wzc-remote-playback-source]",
    ) as HTMLSourceElement | null;
    expect(remoteSource?.type).toBe("video/mp4");
    expect(remoteSource?.src).toBe(
      "https://ha.example/api/frigate/main/vod/front/recording.mp4?authSig=exact",
    );
    expect(video.disableRemotePlayback).toBe(false);
  });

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
