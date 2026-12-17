import type { HlsConfig } from "hls.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RecordedMediaRequest } from "../src/core/recorded-media";
import type { MediaNetworkBroker } from "../src/features/media-viewer/hls-network";
import type { RecordedMediaPlaybackController } from "../src/features/media-viewer/recorded-media-playback.controller";

const state = vi.hoisted(() => ({
  catalyst: false,
  autoReady: true,
  instances: [] as {
    config: HlsConfig;
    destroy: ReturnType<typeof vi.fn>;
    loadSource: ReturnType<typeof vi.fn>;
  }[],
  openBroker:
    vi.fn<
      typeof import("../src/features/media-viewer/hls-network").openMediaNetworkBroker
    >(),
}));

vi.mock("../src/core/client-profile", () => ({
  detectClientProfile: () => ({ isCatalyst: state.catalyst }),
}));
vi.mock("../src/features/media-viewer/hls-network", () => ({
  openMediaNetworkBroker: state.openBroker,
}));
vi.mock("hls.js/dist/hls.light.mjs", () => ({
  default: class {
    static Events = { ERROR: "error", MEDIA_ATTACHED: "attached" };
    static isSupported() {
      return true;
    }
    private video?: HTMLVideoElement;
    private handlers = new Map<
      string,
      Set<(event: string, data: unknown) => void>
    >();
    destroy = vi.fn();
    loadSource = vi.fn(() => {
      if (state.autoReady)
        queueMicrotask(() =>
          this.video?.dispatchEvent(new Event("loadeddata")),
        );
    });
    constructor(readonly config: HlsConfig) {
      state.instances.push(this);
    }
    attachMedia(video: HTMLVideoElement) {
      this.video = video;
      for (const handler of this.handlers.get("attached") ?? [])
        handler("attached", { media: video });
    }
    on(event: string, callback: (event: string, data: unknown) => void) {
      const handlers = this.handlers.get(event) ?? new Set();
      handlers.add(callback);
      this.handlers.set(event, handlers);
    }
    off(event: string, callback: (event: string, data: unknown) => void) {
      this.handlers.get(event)?.delete(callback);
    }
  },
}));

const ordinaryRequest: RecordedMediaRequest = {
  id: "recording",
  kind: "video",
  title: "Recording",
  presentation: "recording",
  preferredTransport: "hls",
  sources: [
    {
      transport: "hls",
      content_type: "application/vnd.apple.mpegurl",
      url: "/api/frigate/main/vod/front/index.m3u8",
    },
  ],
};
const request: RecordedMediaRequest = {
  ...ordinaryRequest,
  networkIsolation: true,
};
const active: RecordedMediaPlaybackController[] = [];

async function setup(hasApi = true) {
  const { RecordedMediaPlaybackController } =
    await import("../src/features/media-viewer/recorded-media-playback.controller");
  const api = {
    callWS: vi.fn(async ({ path }: { path: string }) => ({
      path: `${path}?authSig=exact`,
    })),
    resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
  };
  const ready = vi.fn();
  const error = vi.fn();
  const controller = new RecordedMediaPlaybackController(
    () => (hasApi ? (api as never) : undefined),
    error,
    ready,
  );
  active.push(controller);
  const video = document.createElement("video");
  vi.spyOn(video, "pause").mockImplementation(() => undefined);
  vi.spyOn(video, "play").mockResolvedValue(undefined);
  vi.spyOn(video, "canPlayType").mockReturnValue("probably");
  vi.spyOn(video, "load").mockImplementation(() => {
    if (video.hasAttribute("src"))
      queueMicrotask(() => video.dispatchEvent(new Event("loadeddata")));
  });
  return { controller, video, api, ready, error };
}

async function flush() {
  for (let index = 0; index < 30; index++) await Promise.resolve();
}
function broker(): MediaNetworkBroker {
  return { close: vi.fn(), request: vi.fn() };
}
function failure() {
  return state.openBroker.mock.calls[0][1];
}

beforeEach(() => {
  vi.resetModules();
  state.catalyst = false;
  state.autoReady = true;
  state.instances.length = 0;
  state.openBroker.mockReset();
});
afterEach(() => {
  for (const controller of active.splice(0)) controller.stop();
  vi.restoreAllMocks();
});

describe("recorded HLS broker lifecycle", () => {
  it.each([
    ["export", "video/mp4", true],
    ["export", 'video/mp4; codecs="avc1.42E01E"', true],
    ["export", "video/webm", false],
    ["recording", "video/mp4", false],
    ["review", "video/mp4", false],
    ["event", "video/mp4", false],
  ] as const)(
    "limits Catalyst native-file experiment to MP4 exports: %s %s",
    async (presentation, contentType, allowed) => {
      state.catalyst = true;
      const view = await setup();
      await view.controller.load(view.video, {
        ...request,
        presentation,
        preferredTransport: "file",
        sources: [
          { transport: "file", content_type: contentType, url: "/export.mp4" },
        ],
      });
      expect(state.openBroker).not.toHaveBeenCalled();
      expect(state.instances).toHaveLength(0);
      expect(view.ready).toHaveBeenCalledTimes(allowed ? 1 : 0);
      expect(view.error).toHaveBeenCalledTimes(allowed ? 0 : 1);
      expect(view.api.callWS).toHaveBeenCalledTimes(allowed ? 1 : 0);
      if (allowed)
        expect(view.video.src).toBe(
          "https://ha.example/export.mp4?authSig=exact",
        );
    },
  );
  it("waits for isolation, then applies only fragment/playlist loaders with progressive playback", async () => {
    let resolve!: (result: MediaNetworkBroker) => void;
    state.openBroker.mockImplementation(
      () => new Promise((done) => (resolve = done)),
    );
    const network = broker();
    const view = await setup();
    const loading = view.controller.load(view.video, request);
    await flush();
    expect(state.openBroker).toHaveBeenCalledOnce();
    expect(state.instances).toHaveLength(0);
    resolve(network);
    await loading;
    expect(view.ready).toHaveBeenCalledOnce();
    expect(view.error).not.toHaveBeenCalled();
    const config = state.instances[0].config;
    expect(config.progressive).toBe(true);
    expect(config.fLoader).toEqual(expect.any(Function));
    expect(config.pLoader).toBe(config.fLoader);
    expect(config).not.toHaveProperty("loader");
    expect(config.maxBufferLength).toBe(10);
    expect(config.maxBufferSize).toBe(20_000_000);
    expect(state.openBroker.mock.calls[0][2]).toBeInstanceOf(AbortSignal);
    view.controller.stop(view.video);
    view.controller.stop(view.video);
    expect(network.close).toHaveBeenCalledOnce();
    expect(state.instances[0].destroy).toHaveBeenCalledOnce();
  });

  it("uses ordinary managed playback when isolation is unsupported", async () => {
    state.openBroker.mockResolvedValue(undefined);
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const view = await setup();
    await view.controller.load(view.video, request);
    expect(state.instances[0].config).not.toHaveProperty("fLoader");
    expect(state.instances[0].config).not.toHaveProperty("pLoader");
    expect(state.instances[0].config.progressive).toBe(true);
    expect(warning).not.toHaveBeenCalled();
    expect(view.ready).toHaveBeenCalledOnce();
  });

  it.each([
    ["Reviews", { presentation: "review" }],
    ["Recording Hourlys", {}],
    [
      "Recording Details",
      {
        history: {
          view: "details",
          entityId: "camera.front",
          cameraLabel: "Front",
          selectedDate: "2026-12-17",
        },
      },
    ],
    [
      "Recording Events",
      {
        history: {
          view: "events",
          entityId: "camera.front",
          cameraLabel: "Front",
          selectedDate: "2026-12-17",
        },
      },
    ],
  ] as const)(
    "starts signed HLS for %s without opening the network broker",
    async (_name, options) => {
      const view = await setup();
      await view.controller.load(view.video, {
        ...ordinaryRequest,
        ...options,
      });
      expect(state.openBroker).not.toHaveBeenCalled();
      const [hls] = state.instances;
      expect(hls.config).not.toHaveProperty("fLoader");
      expect(hls.config).not.toHaveProperty("pLoader");
      expect(hls.loadSource).toHaveBeenCalledWith(
        `https://ha.example${request.sources[0].url}?authSig=exact`,
      );
      expect(view.ready).toHaveBeenCalledOnce();
    },
  );

  it("keeps ordinary managed playback when no Home Assistant API is available", async () => {
    const view = await setup(false);
    await view.controller.load(view.video, request);
    expect(state.openBroker).not.toHaveBeenCalled();
    expect(state.instances[0].config).not.toHaveProperty("fLoader");
    expect(view.ready).toHaveBeenCalledOnce();
  });

  it("falls back on bootstrap failure and emits one generic warning across loads", async () => {
    state.openBroker.mockRejectedValue(new Error("secret signed URL"));
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const view = await setup();
    await view.controller.load(view.video, request);
    await view.controller.load(view.video, request);
    expect(warning).toHaveBeenCalledOnce();
    expect(JSON.stringify(warning.mock.calls)).not.toContain("secret");
    expect(view.ready).toHaveBeenCalledTimes(2);
    expect(view.error).not.toHaveBeenCalled();
    expect(state.instances[0].config).not.toHaveProperty("fLoader");
  });

  it("closes a late broker after stop without constructing an engine or reporting failure", async () => {
    let resolve!: (result: MediaNetworkBroker) => void;
    state.openBroker.mockImplementation(
      () => new Promise((done) => (resolve = done)),
    );
    const network = broker();
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const view = await setup();
    const loading = view.controller.load(view.video, request);
    await flush();
    const signal = state.openBroker.mock.calls[0][2]!;
    view.controller.stop(view.video);
    expect(signal.aborted).toBe(true);
    resolve(network);
    await loading;
    expect(network.close).toHaveBeenCalledOnce();
    expect(state.instances).toHaveLength(0);
    expect(view.ready).not.toHaveBeenCalled();
    expect(view.error).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
  });

  it("aborts the ready wait on network death during startup and reports failure once", async () => {
    state.autoReady = false;
    const network = broker();
    state.openBroker.mockResolvedValue(network);
    const view = await setup();
    const loading = view.controller.load(view.video, request);
    await flush();
    expect(state.instances).toHaveLength(1);
    failure()(new Error("network worker stopped"));
    await loading;
    expect(state.instances[0].destroy).toHaveBeenCalledOnce();
    expect(network.close).toHaveBeenCalledOnce();
    expect(view.error).toHaveBeenCalledOnce();
    expect(view.ready).not.toHaveBeenCalled();
    failure()(new Error("late failure"));
    expect(view.error).toHaveBeenCalledOnce();
  });

  it("destroys an active engine on network death and ignores duplicate notifications", async () => {
    const network = broker();
    state.openBroker.mockResolvedValue(network);
    const view = await setup();
    await view.controller.load(view.video, request);
    expect(view.ready).toHaveBeenCalledOnce();
    failure()(new Error("network worker stopped"));
    failure()(new Error("queued duplicate"));
    expect(state.instances[0].destroy).toHaveBeenCalledOnce();
    expect(network.close).toHaveBeenCalledOnce();
    expect(view.error).toHaveBeenCalledOnce();
    view.controller.stop(view.video);
    expect(network.close).toHaveBeenCalledOnce();
  });

  it("settles pending play once when the network fails after media becomes ready", async () => {
    const network = broker();
    state.openBroker.mockResolvedValue(network);
    const view = await setup();
    let finishPlay!: () => void;
    vi.mocked(view.video.play).mockImplementation(
      () => new Promise<void>((resolve) => (finishPlay = resolve)),
    );
    const loading = view.controller.load(view.video, request);
    await flush();
    expect(view.video.play).toHaveBeenCalledOnce();
    failure()(new Error("worker failed during play startup"));
    await loading;
    expect(network.close).toHaveBeenCalledOnce();
    expect(state.instances[0].destroy).toHaveBeenCalledOnce();
    expect(view.error).toHaveBeenCalledOnce();
    expect(view.ready).not.toHaveBeenCalled();
    finishPlay();
    await flush();
    expect(view.error).toHaveBeenCalledOnce();
    expect(view.ready).not.toHaveBeenCalled();
    view.controller.stop(view.video);
    expect(network.close).toHaveBeenCalledOnce();
  });

  it("rejects interrupted bootstrap without falling back after user stop", async () => {
    state.openBroker.mockImplementation(
      (_api, _failure, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            reject(new DOMException("Canceled", "AbortError"));
          });
        }),
    );
    const warning = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const view = await setup();
    const loading = view.controller.load(view.video, request);
    await flush();
    view.controller.stop(view.video);
    await loading;
    expect(state.instances).toHaveLength(0);
    expect(view.error).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
  });

  it.each(["export", "catalyst"] as const)(
    "does not initialize isolation for native %s playback",
    async (kind) => {
      state.catalyst = kind === "catalyst";
      const view = await setup();
      await view.controller.load(
        view.video,
        kind === "export"
          ? {
              ...request,
              presentation: "export",
              preferredTransport: "file",
              sources: [
                {
                  content_type: "video/mp4",
                  transport: "file",
                  url: "/api/camera_optics/exports/media/camera.front/export/video",
                },
              ],
            }
          : request,
      );
      expect(state.openBroker).not.toHaveBeenCalled();
      expect(state.instances).toHaveLength(0);
      expect(view.ready).toHaveBeenCalledOnce();
      expect(view.error).not.toHaveBeenCalled();
    },
  );
});
