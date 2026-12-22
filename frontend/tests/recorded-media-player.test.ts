import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LitElement } from "lit";

import {
  MEDIA_SESSION_RUNTIME_KEY,
  RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
  RECORDED_MEDIA_EXPORT_EVENT,
  RECORDED_VIDEO_TRANSPORT_EVENT,
  RECORDING_SCRUBBER_EVENT,
} from "../src/core/constants";
import { MediaSessionManager } from "../src/core/media-session-manager";
import type { RecordedMediaRequest } from "../src/core/recorded-media";
import type { ReviewMediaDialog } from "../src/features/media-viewer/review-media-dialog";
import { mediaViewerPresentation } from "../src/features/media-viewer/presentation";
import type { RecordedSnapshotPlayer } from "../src/features/media-viewer/recorded-snapshot-player";
import { RecordedMediaPlaybackController } from "../src/features/media-viewer/recorded-media-playback.controller";
import type { RecordedVideoPlayer } from "../src/features/media-viewer/recorded-video-player";
import type { RecordedVideoTransport } from "../src/features/media-viewer/transport-controls";
import type { RecordedVideoViewer } from "../src/features/media-viewer/recorded-video-viewer";
import "../src/features/media-viewer";
import "../src/features/media-viewer/review-media-dialog";
import "../src/features/media-viewer/recorded-snapshot-player";
import "../src/features/media-viewer/recorded-video-player";

const request: RecordedMediaRequest = {
  id: "frigate:event-1",
  kind: "video",
  presentation: "review",
  posterUrl: "https://ha.local/poster.jpg",
  preferredTransport: "file",
  sources: [
    {
      content_type: "video/mp4",
      transport: "file",
      url: "/clip.mp4",
    },
  ],
  title: "Person",
};

describe("recorded media player", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  });

  afterEach(() => {
    document.body.replaceChildren();
    delete (window as unknown as Record<string, unknown>)[
      MEDIA_SESSION_RUNTIME_KEY
    ];
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLDialogElement.prototype, "show");
    Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    Reflect.deleteProperty(HTMLDialogElement.prototype, "showPopover");
    Reflect.deleteProperty(HTMLDialogElement.prototype, "hidePopover");
  });

  it("loads the first source assigned after a source-free scrub preview mounted", async () => {
    const load = vi
      .spyOn(RecordedMediaPlaybackController.prototype, "load")
      .mockResolvedValue();
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    document.body.append(player);
    await player.updateComplete;
    expect(load).not.toHaveBeenCalled();
    player.request = request;
    await player.updateComplete;
    expect(load).toHaveBeenCalledOnce();
    expect(load.mock.calls[0]![1]).toBe(request);
  });

  it("opens history at its wall-clock position and reports progress across recording gaps", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    const onProgress = vi.fn();
    player.api = {
      callWS: vi.fn().mockResolvedValue({ path: "/clip.mp4" }),
      resolveUrl: (path: string) => `https://ha.local${path}`,
    } as unknown as RecordedVideoPlayer["api"];
    player.hideRecordingTools = true;
    player.request = {
      ...request,
      presentation: "recording",
      initialTimestamp: 125,
      onProgress,
      timeline: {
        entityId: "camera.front",
        camera: "front",
        startTime: 100,
        endTime: 170,
        availableStartTime: 100,
        availableEndTime: 170,
        selectionStartTime: 100,
        selectionEndTime: 170,
        selectionSpans: [
          { startTime: 100, endTime: 130 },
          { startTime: 140, endTime: 170 },
        ],
        spans: [
          { startTime: 100, endTime: 130, mediaOffset: 0 },
          { startTime: 140, endTime: 170, mediaOffset: 30 },
        ],
        markers: [],
      },
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot!.querySelector("video")!;
    Object.defineProperty(video, "duration", { configurable: true, value: 60 });
    Object.defineProperty(video, "readyState", {
      configurable: true,
      value: 2,
    });
    await vi.waitFor(() => expect(video.src).toBe("https://ha.local/clip.mp4"));
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() => expect(video.currentTime).toBe(25));
    expect(onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({
        timestamp: 125,
        ready: true,
        entityId: "camera.front",
      }),
    );
    expect(
      player.shadowRoot!.querySelector("wzc-recording-scrubber"),
    ).toBeNull();
    player.seekToTimestamp(145);
    expect(video.currentTime).toBe(35);
    video.dispatchEvent(new Event("timeupdate"));
    expect(onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ timestamp: 145 }),
    );
  });

  it("keeps the latest wall-clock seek while its finite source is still loading", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.api = {
      callWS: vi.fn().mockResolvedValue({ path: "/clip.mp4" }),
      resolveUrl: (path: string) => `https://ha.local${path}`,
    } as unknown as RecordedVideoPlayer["api"];
    const onProgress = vi.fn();
    player.request = {
      ...request,
      initialTimestamp: 101,
      onProgress,
      timeline: {
        entityId: "camera.front",
        camera: "front",
        startTime: 100,
        endTime: 110,
        availableStartTime: 100,
        availableEndTime: 110,
        selectionStartTime: 100,
        selectionEndTime: 110,
        selectionSpans: [{ startTime: 100, endTime: 110 }],
        spans: [{ startTime: 100, endTime: 110, mediaOffset: 0 }],
        markers: [],
      },
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot!.querySelector("video")!;
    await vi.waitFor(() => expect(video.src).toBe("https://ha.local/clip.mp4"));
    player.seekToTimestamp(104);
    player.seekToTimestamp(107);
    Object.defineProperties(video, {
      duration: { configurable: true, value: 10 },
      readyState: { configurable: true, value: 2 },
      seeking: { configurable: true, value: true },
    });
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() => expect(video.currentTime).toBe(7));
    expect(onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ timestamp: 107, ready: false }),
    );
    Object.defineProperty(video, "seeking", {
      configurable: true,
      value: false,
    });
    video.dispatchEvent(new Event("seeked"));
    expect(onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ timestamp: 107, ready: true }),
    );
  });

  it("reuses a day-list hour and keeps only its latest seek, while changed sources and ordinary requests reload", async () => {
    const load = vi.spyOn(RecordedMediaPlaybackController.prototype, "load");
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.api = {
      callWS: vi.fn().mockImplementation(async (message: { path: string }) => ({
        path: message.path,
      })),
      resolveUrl: (path: string) => `https://ha.local${path}`,
    } as unknown as RecordedVideoPlayer["api"];
    const hour: RecordedMediaRequest = {
      ...request,
      id: "history:hour:revision",
      initialTimestamp: 101,
      history: {
        entityId: "camera.front",
        cameraLabel: "Front",
        selectedDate: "2026-12-05",
        view: "details",
        selectedItemId: "first",
      },
      timeline: {
        entityId: "camera.front",
        camera: "front",
        startTime: 100,
        endTime: 110,
        availableStartTime: 100,
        availableEndTime: 110,
        selectionStartTime: 100,
        selectionEndTime: 110,
        selectionSpans: [{ startTime: 100, endTime: 110 }],
        spans: [{ startTime: 100, endTime: 110, mediaOffset: 0 }],
        markers: [],
      },
    };
    player.request = hour;
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot!.querySelector("video")!;
    await vi.waitFor(() => expect(video.src).toBe("https://ha.local/clip.mp4"));
    player.request = {
      ...hour,
      initialTimestamp: 104,
      history: { ...hour.history!, selectedItemId: "second" },
      sources: hour.sources.map((source) => ({ ...source })),
    };
    await player.updateComplete;
    player.request = {
      ...hour,
      initialTimestamp: 107,
      history: { ...hour.history!, selectedItemId: "third" },
    };
    await player.updateComplete;
    expect(load).toHaveBeenCalledOnce();
    Object.defineProperties(video, {
      duration: { configurable: true, value: 10 },
      readyState: { configurable: true, value: 2 },
    });
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() => expect(video.currentTime).toBe(7));
    player.request = {
      ...hour,
      initialTimestamp: 103,
      history: { ...hour.history!, selectedItemId: "fourth" },
    };
    await player.updateComplete;
    expect(video.currentTime).toBe(3);
    expect(load).toHaveBeenCalledOnce();
    player.request = {
      ...player.request,
      sources: [{ ...hour.sources[0]!, url: "/changed.mp4" }],
    };
    await player.updateComplete;
    expect(load).toHaveBeenCalledTimes(2);
    await vi.waitFor(() =>
      expect(video.src).toBe("https://ha.local/changed.mp4"),
    );
    player.request = { ...player.request, history: undefined };
    await player.updateComplete;
    expect(load).toHaveBeenCalledTimes(3);
    player.request = { ...player.request, initialTimestamp: 103 };
    await player.updateComplete;
    expect(load).toHaveBeenCalledTimes(4);
  });

  it("keeps every recorded-media modal distinct while sharing one video player", async () => {
    const definitions = (
      ["event", "export", "review", "recording"] as const
    ).map((presentation) => mediaViewerPresentation(presentation));

    expect(new Set(definitions.map(({ tagName }) => tagName)).size).toBe(4);
    await Promise.all(definitions.map(({ load }) => load()));
    for (const { tagName } of definitions) {
      expect(customElements.get(tagName)).toBeDefined();

      const viewer = document.createElement(
        "wzc-recorded-video-viewer",
      ) as RecordedVideoViewer;
      viewer.request = {
        ...request,
        id: `${request.id}:${tagName}`,
        presentation: tagName.includes("export")
          ? "export"
          : tagName.includes("recording")
            ? "recording"
            : tagName.includes("event")
              ? "event"
              : "review",
      };
      document.body.append(viewer);
      await vi.waitFor(() =>
        expect(
          viewer.shadowRoot
            ?.querySelector(tagName)
            ?.shadowRoot?.querySelector("wzc-recorded-video-player"),
        ).not.toBeNull(),
      );
      viewer.remove();
    }
  });

  it("selects one shared bottom drawer shell for every recorded presentation", async () => {
    const definitions = (
      ["event", "export", "recording", "review"] as const
    ).map((presentation) =>
      mediaViewerPresentation(presentation, "bottom_drawer"),
    );

    expect(definitions.map(({ tagName }) => tagName)).toEqual([
      RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
      RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
      RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
      RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
    ]);
    await definitions[0].load();
    expect(customElements.get(RECORDED_MEDIA_BOTTOM_DRAWER_TAG)).toBeDefined();
  });

  it("opens the configured non-blocking drawer without native cancel dismissal", async () => {
    Object.defineProperty(HTMLDialogElement.prototype, "showPopover", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.dataset.testPopoverOpen = "true";
      },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "hidePopover", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        delete this.dataset.testPopoverOpen;
      },
    });
    const viewer = document.createElement(
      "wzc-recorded-video-viewer",
    ) as RecordedVideoViewer;
    viewer.playerType = "bottom_drawer";
    viewer.request = request;
    document.body.append(viewer);
    await viewer.updateComplete;
    await vi.waitFor(() =>
      expect(
        viewer.shadowRoot?.querySelector(RECORDED_MEDIA_BOTTOM_DRAWER_TAG),
      ).not.toBeNull(),
    );
    const drawer = viewer.shadowRoot?.querySelector(
      RECORDED_MEDIA_BOTTOM_DRAWER_TAG,
    ) as LitElement;
    await drawer.updateComplete;
    const dialog = drawer.shadowRoot?.querySelector("dialog");

    expect(dialog?.dataset.testPopoverOpen).toBe("true");
    expect(
      dialog?.dispatchEvent(new Event("cancel", { cancelable: true })),
    ).toBe(false);
    expect(dialog?.dataset.testPopoverOpen).toBe("true");
  });

  it("announces alternate playback only after it starts and clears the notice on replacement", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.api = {
      callWS: async (message: { path: string }) => ({ path: message.path }),
      resolveUrl: (path: string) => new URL(path, "https://ha.local").href,
    } as never;
    player.request = {
      ...request,
      sources: [
        request.sources[0]!,
        { ...request.sources[0]!, url: "/backup.mp4" },
      ],
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot!.querySelector("video")!;
    await vi.waitFor(() => expect(video.src).toBe("https://ha.local/clip.mp4"));
    expect(player.shadowRoot!.querySelector(".playback-notice")).toBeNull();
    video.dispatchEvent(new Event("error"));
    await vi.waitFor(() =>
      expect(video.src).toBe("https://ha.local/backup.mp4"),
    );
    expect(player.shadowRoot!.querySelector(".playback-notice")).toBeNull();
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() =>
      expect(
        player.shadowRoot!.querySelector(".playback-notice")?.textContent,
      ).toContain("Fallback playback"),
    );
    expect(
      player.shadowRoot!.querySelector(".playback-notice")?.textContent,
    ).toContain("Audio may be unavailable");
    expect(player.shadowRoot!.querySelector(".fallback-image")).toBeNull();
    player.request = { ...request, id: "replacement" };
    await player.updateComplete;
    expect(player.shadowRoot!.querySelector("video")).toBe(video);
    expect(player.shadowRoot!.querySelector(".playback-notice")).toBeNull();
    await vi.waitFor(() => expect(video.src).toBe("https://ha.local/clip.mp4"));
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() =>
      expect(
        player.shadowRoot!.querySelector(".loading-presentation"),
      ).toBeNull(),
    );
    expect(player.shadowRoot!.querySelector(".playback-notice")).toBeNull();
  });

  it("falls through failed stills, ignores retired image events and labels a loaded thumbnail", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.api = {
      callWS: async (message: { path: string }) => ({ path: message.path }),
      resolveUrl: (path: string) => new URL(path, "https://ha.local").href,
    } as never;
    player.request = {
      ...request,
      fallbackImageUrls: ["/snapshot.jpg", "/thumbnail.webp"],
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot!.querySelector("video")!;
    await vi.waitFor(() => expect(video.src).toContain("/clip.mp4"));
    expect(player.shadowRoot!.querySelector(".fallback-image")).toBeNull();
    video.dispatchEvent(new Event("error"));
    await vi.waitFor(() =>
      expect(
        player.shadowRoot!.querySelector(".playback-notice")?.textContent,
      ).toContain("Video unavailable"),
    );
    expect(
      player.shadowRoot!.querySelector(".loading-presentation"),
    ).toBeNull();
    expect(player.shadowRoot!.querySelector(".transport-row")).toBeNull();
    const snapshot =
      player.shadowRoot!.querySelector<HTMLImageElement>(".fallback-image")!;
    expect(snapshot.src).toBe("https://ha.local/snapshot.jpg");
    snapshot.dispatchEvent(new Event("error"));
    await player.updateComplete;
    const thumbnail =
      player.shadowRoot!.querySelector<HTMLImageElement>(".fallback-image")!;
    expect(thumbnail.src).toBe("https://ha.local/thumbnail.webp");
    expect(thumbnail).not.toBe(snapshot);
    Object.defineProperties(snapshot, {
      naturalWidth: { value: 640 },
      naturalHeight: { value: 360 },
    });
    snapshot.dispatchEvent(new Event("load"));
    expect(
      player.shadowRoot!.querySelector(".playback-notice")?.textContent,
    ).not.toContain("Showing a still image");
    Object.defineProperties(thumbnail, {
      naturalWidth: { value: 640 },
      naturalHeight: { value: 360 },
    });
    thumbnail.dispatchEvent(new Event("load"));
    await player.updateComplete;
    expect(thumbnail.classList.contains("loaded")).toBe(true);
    expect(
      player.shadowRoot!.querySelector(".playback-notice")?.textContent,
    ).toContain("Showing a still image");
    expect(video.hasAttribute("src")).toBe(false);
  });

  it("keeps a camera placeholder after all images fail and resets failures for the next request", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    const failures = vi.fn();
    player.addEventListener("wzc-recorded-media-error", failures);
    player.api = {
      callWS: async (message: { path: string }) => ({ path: message.path }),
      resolveUrl: (path: string) => new URL(path, "https://ha.local").href,
    } as never;
    player.request = {
      ...request,
      fallbackImageUrls: ["https://ha.local/poster.jpg"],
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot!.querySelector("video")!;
    await vi.waitFor(() => expect(video.src).toContain("/clip.mp4"));
    video.dispatchEvent(new Event("error"));
    await vi.waitFor(() =>
      expect(
        player.shadowRoot!.querySelector(".fallback-image"),
      ).not.toBeNull(),
    );
    const image = player.shadowRoot!.querySelector(".fallback-image")!;
    image.dispatchEvent(new Event("error"));
    await player.updateComplete;
    expect(player.shadowRoot!.querySelector(".fallback-image")).toBeNull();
    expect(
      player.shadowRoot!.querySelector(".unavailable-placeholder svg"),
    ).not.toBeNull();
    expect(
      player.shadowRoot!.querySelector(".playback-notice")?.textContent,
    ).not.toContain("Showing a still image");
    expect(failures).toHaveBeenCalledOnce();
    player.request = { ...request, id: "new-attempt" };
    await player.updateComplete;
    expect(player.shadowRoot!.querySelector(".playback-notice")).toBeNull();
    await vi.waitFor(() => expect(video.src).toContain("/clip.mp4"));
    video.dispatchEvent(new Event("error"));
    await vi.waitFor(() =>
      expect(
        player.shadowRoot!.querySelector(".fallback-image"),
      ).not.toBeNull(),
    );
    expect(player.shadowRoot!.querySelector(".fallback-image")).not.toBe(image);
    expect(failures).toHaveBeenCalledTimes(2);
  });

  it("handles a native video failure after readiness without restarting a failed source", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.api = {
      callWS: async (message: { path: string }) => ({ path: message.path }),
      resolveUrl: (path: string) => new URL(path, "https://ha.local").href,
    } as never;
    player.request = { ...request, posterUrl: undefined };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot!.querySelector("video")!;
    await vi.waitFor(() => expect(video.src).toContain("/clip.mp4"));
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() =>
      expect(
        player.shadowRoot!.querySelector(".loading-presentation"),
      ).toBeNull(),
    );
    video.dispatchEvent(new Event("error"));
    await player.updateComplete;
    expect(
      player.shadowRoot!.querySelector(".playback-notice")?.textContent,
    ).toContain("Video unavailable");
    expect(player.shadowRoot!.querySelector(".fallback-image")).toBeNull();
    expect(
      player.shadowRoot!.querySelector(".unavailable-placeholder svg"),
    ).not.toBeNull();
    expect(video.hasAttribute("src")).toBe(false);
  });

  it("opens direct file playback muted and disconnects without reloading the signed source", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    const callWS = vi.fn().mockResolvedValue({
      path: "/signed/clip.mp4?authSig=test",
    });
    player.api = {
      callWS,
      identity: { subscribeMessage: vi.fn() },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as RecordedVideoPlayer["api"];
    player.request = request;
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.controls).toBe(false);
    expect(video?.autoplay).toBe(true);
    expect(video?.muted).toBe(true);
    expect(video?.hasAttribute("poster")).toBe(false);
    expect(
      player.shadowRoot?.querySelector(".loading-presentation")?.textContent,
    ).toContain("Loading…");
    const transport = player.shadowRoot?.querySelector(
      "wzc-recorded-video-transport",
    );
    expect(transport).not.toBeNull();
    expect(
      player.shadowRoot?.querySelector("wzc-recording-scrubber"),
    ).toBeNull();
    expect(player.shadowRoot?.querySelector(".rate-control")).toBeNull();
    await vi.waitFor(() =>
      expect(video?.src).toBe("https://ha.local/signed/clip.mp4?authSig=test"),
    );
    expect(callWS).toHaveBeenCalledWith({
      type: "auth/sign_path",
      path: "/clip.mp4",
      expires: 3600,
    });

    video?.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() => expect(video?.play).toHaveBeenCalled());
    await vi.waitFor(() =>
      expect(
        player.shadowRoot?.querySelector(".loading-presentation"),
      ).toBeNull(),
    );
    const loadCalls = vi.mocked(video!.load).mock.calls.length;
    player.remove();
    expect(video!.pause).toHaveBeenCalled();
    expect(video!.getAttribute("src")).toBeNull();
    expect(video!.load).toHaveBeenCalledTimes(loadCalls + 1);
  });

  it("keeps every recorded control in one persistent row below the video", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.request = request;
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    const transport = player.shadowRoot?.querySelector(
      "wzc-recorded-video-transport",
    ) as RecordedVideoTransport;
    const viewport = player.shadowRoot?.querySelector(".viewport");
    await transport.updateComplete;

    expect(transport.parentElement?.classList.contains("player-frame")).toBe(
      true,
    );
    expect(viewport?.nextElementSibling).toBe(transport);
    expect(player.shadowRoot?.querySelector("wzc-media-controls")).toBeNull();
    video?.dispatchEvent(new Event("playing"));
    await player.updateComplete;
    await transport.updateComplete;
    expect(transport.shadowRoot?.querySelector(".transport")).not.toBeNull();
    transport.pictureInPictureSupported = true;
    await transport.updateComplete;
    expect(
      Array.from(
        transport.shadowRoot?.querySelectorAll<HTMLButtonElement>(
          "[data-control]",
        ) ?? [],
      ).map((button) => button.dataset.control),
    ).toEqual([
      "toggle_play",
      "toggle_mute",
      "fullscreen",
      "picture_in_picture",
    ]);
  });

  it("uses only shared live-style overlay controls for main-camera recordings", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.controlsMode = "overlay";
    document.body.append(player);
    await player.updateComplete;
    const controls = player.shadowRoot!.querySelector(
      "wzc-media-controls",
    ) as LitElement;
    await controls.updateComplete;
    expect(
      [
        ...controls.shadowRoot!.querySelectorAll<HTMLElement>("[data-control]"),
      ].map((button) => button.dataset.control),
    ).toEqual(["picture_in_picture", "snapshot", "fullscreen", "mute"]);
    expect(
      player.shadowRoot!.querySelector("wzc-recorded-video-transport"),
    ).toBeNull();
    expect(
      player.shadowRoot!.querySelector("wzc-recording-scrubber"),
    ).toBeNull();
  });

  it("uses a signed native HLS source for alert recording ranges", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue(
      "probably",
    );
    const callWS = vi.fn().mockResolvedValue({
      path: "/signed/alert/index.m3u8?authSig=test",
    });
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.api = {
      callWS,
      identity: { subscribeMessage: vi.fn() },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as RecordedVideoPlayer["api"];
    player.request = {
      ...request,
      id: "frigate:review-1",
      preferredTransport: "hls",
      sources: [
        {
          content_type: "application/vnd.apple.mpegurl",
          transport: "hls",
          url: "/api/frigate/main/vod/front/start/100/end/160/index.m3u8",
        },
        ...request.sources,
      ],
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    await vi.waitFor(() =>
      expect(video?.src).toBe(
        "https://ha.local/signed/alert/index.m3u8?authSig=test",
      ),
    );
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/api/frigate/main/vod/front/start/100/end/160/index.m3u8",
      }),
    );
    video?.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() => expect(video?.play).toHaveBeenCalled());
  });

  it("drives playback, seeking, mute, and volume through the custom transport", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.request = request;
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    expect(video).not.toBeNull();
    if (!video) return;
    Object.defineProperties(video, {
      currentTime: { configurable: true, value: 30, writable: true },
      duration: { configurable: true, value: 120 },
      paused: { configurable: true, value: true, writable: true },
      volume: { configurable: true, value: 1, writable: true },
    });
    video.dispatchEvent(new Event("durationchange"));
    video.dispatchEvent(new Event("timeupdate"));
    await player.updateComplete;
    const transport = player.shadowRoot?.querySelector(
      "wzc-recorded-video-transport",
    ) as RecordedVideoTransport;
    await transport.updateComplete;

    const playButton = transport.shadowRoot?.querySelector<HTMLButtonElement>(
      '[data-control="toggle_play"]',
    );
    playButton?.click();
    await vi.waitFor(() => expect(video.play).toHaveBeenCalled());

    Object.defineProperty(video, "paused", {
      configurable: true,
      value: false,
      writable: true,
    });
    video.dispatchEvent(new Event("play"));
    await player.updateComplete;
    await transport.updateComplete;
    transport.shadowRoot
      ?.querySelector<HTMLButtonElement>('[data-control="toggle_play"]')
      ?.click();
    expect(video.pause).toHaveBeenCalled();

    const timeline = transport.shadowRoot?.querySelector<HTMLInputElement>(
      'input[aria-label="Recorded video position"]',
    );
    expect(timeline?.max).toBe("120");
    expect(timeline?.value).toBe("30");
    if (timeline) {
      timeline.value = "45";
      timeline.dispatchEvent(new Event("input", { bubbles: true }));
      timeline.value = "60";
      timeline.dispatchEvent(new Event("input", { bubbles: true }));
      timeline.value = "75";
      timeline.dispatchEvent(new Event("input", { bubbles: true }));
      expect(video.currentTime).toBe(30);
      timeline.value = "75";
      timeline.dispatchEvent(new Event("change", { bubbles: true }));
    }
    expect(video.currentTime).toBe(75);

    const volume = transport.shadowRoot?.querySelector<HTMLInputElement>(
      'input[aria-label="Recorded video volume"]',
    );
    if (volume) {
      volume.value = "0.35";
      volume.dispatchEvent(new Event("input", { bubbles: true }));
    }
    expect(video.volume).toBe(0.35);
    expect(video.muted).toBe(false);
    await player.updateComplete;
    await transport.updateComplete;
    transport.shadowRoot
      ?.querySelector<HTMLButtonElement>('[data-control="toggle_mute"]')
      ?.click();
    expect(video.muted).toBe(true);
    await player.updateComplete;
    await transport.updateComplete;
    expect(volume?.value).toBe("0");
    transport.shadowRoot
      ?.querySelector<HTMLButtonElement>('[data-control="toggle_mute"]')
      ?.click();
    expect(video.muted).toBe(false);
    expect(video.volume).toBe(0.35);
    await player.updateComplete;
    await transport.updateComplete;
    expect(volume?.value).toBe("0.35");
  });

  it("unmutes only after WebKit activates the AirPlay target", async () => {
    const picker = vi.fn();
    Object.defineProperty(
      HTMLVideoElement.prototype,
      "webkitShowPlaybackTargetPicker",
      { configurable: true, value: picker },
    );
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.request = request;
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    expect(video).not.toBeNull();
    if (!video) return;
    await vi.waitFor(() => expect(video.src).toContain("clip.mp4"));
    expect(video.disableRemotePlayback).toBe(true);
    expect(video.getAttribute("x-webkit-airplay")).toBe("deny");
    video.muted = true;

    player.shadowRoot
      ?.querySelector("wzc-recorded-video-transport")
      ?.dispatchEvent(
        new CustomEvent(RECORDED_VIDEO_TRANSPORT_EVENT, {
          bubbles: true,
          composed: true,
          detail: { action: "airplay" },
        }),
      );

    expect(video.muted).toBe(true);
    expect(picker).toHaveBeenCalledOnce();
    expect(video.disableRemotePlayback).toBe(false);
    expect(video.getAttribute("x-webkit-airplay")).toBe("allow");

    video.src = "blob:https://ha.local/detached-source";
    video.dispatchEvent(new Event("volumechange"));
    await player.updateComplete;
    const transport = player.shadowRoot?.querySelector(
      "wzc-recorded-video-transport",
    ) as RecordedVideoTransport;
    await transport.updateComplete;
    expect(
      transport.shadowRoot?.querySelector<HTMLButtonElement>(
        '[data-control="airplay"]',
      )?.disabled,
    ).toBe(false);

    Object.defineProperty(video, "webkitCurrentPlaybackTargetIsWireless", {
      configurable: true,
      value: true,
    });
    video.dispatchEvent(
      new Event("webkitcurrentplaybacktargetiswirelesschanged"),
    );
    expect(video.muted).toBe(false);
    expect(video.play).toHaveBeenCalled();
    Reflect.deleteProperty(
      HTMLVideoElement.prototype,
      "webkitShowPlaybackTargetPicker",
    );
  });

  it("steps recorded playback speed and resets it for new media", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.request = {
      ...request,
      presentation: "recording",
      timeline: {
        availableEndTime: 3600,
        availableStartTime: 0,
        camera: "front",
        entityId: "camera.front",
        startTime: 0,
        endTime: 3600,
        spans: [{ startTime: 0, endTime: 3600, mediaOffset: 0 }],
        markers: [],
        selectionEndTime: 3600,
        selectionSpans: [{ startTime: 0, endTime: 3600 }],
        selectionStartTime: 0,
      },
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    const rateControl = player.shadowRoot?.querySelector(".rate-control");
    const rateDropdown = rateControl?.querySelector("ha-dropdown");
    expect(rateControl).not.toBeNull();
    expect(
      player.shadowRoot?.querySelector(".rate-label")?.textContent,
    ).toContain("Playback speed");
    expect(rateControl?.querySelectorAll("ha-dropdown-item")).toHaveLength(7);
    expect(rateControl?.querySelector(".rate-trigger")?.textContent).toContain(
      "1×",
    );
    const decrease =
      rateControl?.querySelector<HTMLButtonElement>("button.decrease");
    const increase =
      rateControl?.querySelector<HTMLButtonElement>("button.increase");
    expect(video?.playbackRate).toBe(1);

    increase?.click();
    await player.updateComplete;
    expect(video?.playbackRate).toBe(2);
    expect(rateControl?.querySelector(".rate-trigger")?.textContent).toContain(
      "2×",
    );

    increase?.click();
    increase?.click();
    increase?.click();
    await player.updateComplete;
    expect(video?.playbackRate).toBe(25);
    expect(increase?.disabled).toBe(true);

    decrease?.click();
    await player.updateComplete;
    expect(video?.playbackRate).toBe(10);

    const quarterRate = rateControl?.querySelector<
      HTMLElement & { value?: string }
    >('ha-dropdown-item[value="0.25"]');
    if (rateDropdown && quarterRate) {
      quarterRate.value = "0.25";
      rateDropdown.dispatchEvent(
        new CustomEvent("wa-select", { detail: { item: quarterRate } }),
      );
    }
    await player.updateComplete;
    expect(video?.playbackRate).toBe(0.25);
    expect(quarterRate?.hasAttribute("selected")).toBe(true);

    player.request = { ...player.request, id: "frigate:event-2" };
    await player.updateComplete;
    expect(video?.playbackRate).toBe(1);
    expect(rateControl?.querySelector(".rate-trigger")?.textContent).toContain(
      "1×",
    );
  });

  it("maps recording activity markers across timeline gaps and starts playback", async () => {
    const start = Date.UTC(2026, 10, 10, 14) / 1000;
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.request = {
      ...request,
      id: "frigate:front:recording-hour",
      presentation: "recording",
      timeline: {
        availableEndTime: start + 3600,
        availableStartTime: start,
        camera: "front",
        entityId: "camera.front",
        startTime: start,
        endTime: start + 3600,
        spans: [
          { startTime: start, endTime: start + 600, mediaOffset: 0 },
          {
            startTime: start + 1200,
            endTime: start + 3600,
            mediaOffset: 600,
          },
        ],
        markers: [
          {
            classification: "alert",
            endTime: start + 1560,
            id: "review-1",
            startTime: start + 1500,
            thumbnailUrl: "/review-1.webp",
          },
        ],
        selectionEndTime: start + 3600,
        selectionSpans: [
          { startTime: start, endTime: start + 600 },
          { startTime: start + 1200, endTime: start + 3600 },
        ],
        selectionStartTime: start,
      },
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    expect(video).not.toBeNull();
    if (!video) return;
    Object.defineProperties(video, {
      currentTime: { configurable: true, value: 0, writable: true },
      duration: { configurable: true, value: 1500 },
      paused: { configurable: true, value: true, writable: true },
    });
    video.dispatchEvent(new Event("durationchange"));
    await player.updateComplete;
    const scrubber = player.shadowRoot?.querySelector("wzc-recording-scrubber");
    await (scrubber as LitElement | null)?.updateComplete;

    scrubber?.shadowRoot?.querySelector<HTMLButtonElement>(".marker")?.click();

    expect(video.currentTime).toBe(450);
    await vi.waitFor(() => expect(video.play).toHaveBeenCalled());
    expect(
      player.shadowRoot
        ?.querySelector("wzc-recorded-video-transport")
        ?.shadowRoot?.querySelector('[data-control="toggle_play"]'),
    ).not.toBeNull();
  });

  it("selects, previews, and downloads a bounded recording segment", async () => {
    const start = Date.UTC(2026, 10, 10, 14) / 1000;
    const callWS = vi.fn(async (message: { readonly type: string }) => {
      if (message.type === "camera_optics/exports/prepare") {
        return { name: "Front selected recording" };
      }
      if (message.type === "camera_optics/recordings/segment") {
        return {
          filename: "front-segment.mp4",
          path: "/segment.mp4",
          playback_sources: [
            {
              content_type: "video/mp4",
              transport: "file",
              url: "/segment-preview.mp4",
            },
          ],
          preferred_transport: "file",
        };
      }
      return { path: "/signed.mp4" };
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const append = vi.spyOn(document.body, "append");
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.api = {
      callWS,
      identity: { subscribeMessage: vi.fn() },
      locale: { language: "en", time_format: "12", time_zone: "UTC" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as RecordedVideoPlayer["api"];
    player.request = {
      ...request,
      id: "frigate:front:recording-hour",
      presentation: "recording",
      timeline: {
        availableEndTime: start + 3600,
        availableStartTime: start,
        camera: "front",
        entityId: "camera.front",
        startTime: start,
        endTime: start + 3600,
        spans: [{ startTime: start, endTime: start + 3600, mediaOffset: 0 }],
        markers: [],
        selectionEndTime: start + 3600,
        selectionSpans: [{ startTime: start - 60, endTime: start + 3600 }],
        selectionStartTime: start - 60,
      },
    };
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    expect(video).not.toBeNull();
    if (!video) return;
    Object.defineProperties(video, {
      currentTime: { configurable: true, value: 0, writable: true },
      duration: { configurable: true, value: 3600 },
      paused: { configurable: true, value: true, writable: true },
    });
    video.dispatchEvent(new Event("durationchange"));
    await player.updateComplete;
    const scrubber = player.shadowRoot?.querySelector("wzc-recording-scrubber");
    await (scrubber as LitElement | null)?.updateComplete;
    await player.toggleSegmentSelection();
    await player.updateComplete;

    expect(
      player.shadowRoot?.querySelector("wzc-recorded-video-transport"),
    ).not.toBeNull();
    const activeScrubber = player.shadowRoot?.querySelector(
      "wzc-recording-scrubber",
    );
    activeScrubber?.dispatchEvent(
      new CustomEvent(RECORDING_SCRUBBER_EVENT, {
        bubbles: true,
        composed: true,
        detail: { action: "set_segment_start", timestamp: start - 60 },
      }),
    );
    activeScrubber?.dispatchEvent(
      new CustomEvent(RECORDING_SCRUBBER_EVENT, {
        bubbles: true,
        composed: true,
        detail: { action: "set_segment_end", timestamp: start + 120 },
      }),
    );
    await player.updateComplete;
    const manager = player.shadowRoot?.querySelector(
      "wzc-recording-segment-manager",
    );
    await (manager as LitElement | null)?.updateComplete;
    const buttons = [
      ...(manager?.shadowRoot?.querySelectorAll<HTMLButtonElement>("button") ??
        []),
    ];
    buttons.find((button) => button.textContent?.includes("Preview"))?.click();
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/recordings/segment",
        entity_id: "camera.front",
        start_time: start - 60,
        end_time: start + 120,
      }),
    );
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledWith({
        type: "auth/sign_path",
        path: "/segment-preview.mp4",
        expires: 3600,
      }),
    );
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() => expect(video.play).toHaveBeenCalled());
    await player.updateComplete;
    const previewingManager = player.shadowRoot?.querySelector(
      "wzc-recording-segment-manager",
    );
    await (previewingManager as LitElement | null)?.updateComplete;
    await vi.waitFor(() =>
      expect(previewingManager?.shadowRoot?.textContent).toContain(
        "Stop Preview",
      ),
    );

    Object.defineProperty(video, "duration", {
      configurable: true,
      value: 180,
    });
    video.dispatchEvent(new Event("durationchange"));
    const signedBeforeSeek = callWS.mock.calls.filter(
      ([message]) => message.type === "auth/sign_path",
    ).length;
    activeScrubber?.dispatchEvent(
      new CustomEvent(RECORDING_SCRUBBER_EVENT, {
        bubbles: true,
        composed: true,
        detail: { action: "seek", timestamp: start + 60 },
      }),
    );
    expect(video.currentTime).toBe(120);
    expect(
      callWS.mock.calls.filter(
        ([message]) => message.type === "auth/sign_path",
      ),
    ).toHaveLength(signedBeforeSeek);

    previewingManager?.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
      ?.click();
    await vi.waitFor(() =>
      expect(
        callWS.mock.calls.filter(
          ([message]) => message.type === "auth/sign_path",
        ).length,
      ).toBeGreaterThan(signedBeforeSeek),
    );
    video.dispatchEvent(new Event("loadeddata"));
    await vi.waitFor(() =>
      expect(
        previewingManager?.shadowRoot?.querySelector<HTMLButtonElement>(
          'button[aria-pressed="false"]',
        )?.textContent,
      ).toContain("Preview Segment"),
    );

    const exportIntent = vi.fn();
    player.addEventListener(RECORDED_MEDIA_EXPORT_EVENT, exportIntent);
    previewingManager?.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[aria-label="Export Segment"]')
      ?.click();
    await vi.waitFor(() => expect(exportIntent).toHaveBeenCalledOnce());
    expect(exportIntent.mock.calls[0]?.[0].detail).toEqual({
      camera: "front",
      endTime: start + 120,
      entityId: "camera.front",
      name: "Front selected recording",
      sourceId: "frigate:front:recording-hour",
      startTime: start - 60,
    });

    buttons.find((button) => button.classList.contains("primary"))?.click();
    await vi.waitFor(() => expect(click).toHaveBeenCalledOnce());
    const downloadAnchor = append.mock.calls.find(
      ([node]) => node instanceof HTMLAnchorElement,
    )?.[0] as HTMLAnchorElement | undefined;
    expect(downloadAnchor?.dataset.recordedMediaOpener).toBe("true");
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/recordings/segment",
      entity_id: "camera.front",
      start_time: start - 60,
      end_time: start + 120,
    });

    await player.toggleSegmentSelection();
    await vi.waitFor(() =>
      expect(
        player.shadowRoot?.querySelector("wzc-recording-segment-manager"),
      ).toBeNull(),
    );
  });

  it("acquires and releases the global live-audio mute with the modal", async () => {
    const manager = new MediaSessionManager();
    (window as unknown as Record<string, unknown>)[MEDIA_SESSION_RUNTIME_KEY] =
      manager;
    const states: boolean[] = [];
    manager.subscribeForcedMute((active) => states.push(active));
    Object.defineProperties(HTMLDialogElement.prototype, {
      showPopover: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.dataset.testPopoverOpen = "true";
        },
      },
      hidePopover: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          delete this.dataset.testPopoverOpen;
        },
      },
    });

    const viewer = document.createElement(
      "wzc-recorded-video-viewer",
    ) as RecordedVideoViewer;
    viewer.request = request;
    document.body.append(viewer);
    await viewer.updateComplete;
    await vi.waitFor(() =>
      expect(
        viewer.shadowRoot?.querySelector("wzc-review-media-dialog"),
      ).not.toBeNull(),
    );
    const container = viewer.shadowRoot?.querySelector(
      "wzc-review-media-dialog",
    ) as ReviewMediaDialog;
    await container.updateComplete;
    const openDialog = container.shadowRoot?.querySelector("dialog");
    expect(openDialog?.getAttribute("popover")).toBe("manual");
    expect(openDialog?.dataset.testPopoverOpen).toBe("true");
    expect(states).toEqual([false, true]);
    const dialog = container.shadowRoot?.querySelector("dialog");
    vi.spyOn(dialog!, "getBoundingClientRect").mockReturnValue({
      bottom: 400,
      height: 300,
      left: 100,
      right: 600,
      top: 100,
      width: 500,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });
    const player = container.shadowRoot?.querySelector(
      "wzc-recorded-video-player",
    );
    vi.spyOn(player!, "getBoundingClientRect").mockReturnValue({
      bottom: 390,
      height: 272.25,
      left: 108,
      right: 592,
      top: 117.75,
      width: 484,
      x: 108,
      y: 117.75,
      toJSON: () => ({}),
    });
    container.shadowRoot
      ?.querySelector(".resize-handle")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(Number.parseFloat(dialog?.style.width ?? "0")).toBeGreaterThan(484);

    container.close();
    expect(states).toEqual([false, true, false]);
    expect(openDialog?.dataset.testPopoverOpen).toBeUndefined();
    await container.updateComplete;
    expect(
      container.shadowRoot?.querySelector("wzc-recorded-video-player"),
    ).toBeNull();
  });

  it("preserves native placement while matching the initial stage width", async () => {
    Object.defineProperty(HTMLDialogElement.prototype, "show", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    const viewer = document.createElement(
      "wzc-recorded-video-viewer",
    ) as RecordedVideoViewer;
    viewer.initialSize = {
      height: 337.5,
      width: 600,
    };
    viewer.request = request;
    document.body.append(viewer);
    await viewer.updateComplete;
    await vi.waitFor(() =>
      expect(
        viewer.shadowRoot?.querySelector("wzc-review-media-dialog"),
      ).not.toBeNull(),
    );
    const container = viewer.shadowRoot?.querySelector(
      "wzc-review-media-dialog",
    ) as ReviewMediaDialog;
    await container.updateComplete;
    const dialog = container.shadowRoot?.querySelector("dialog");
    expect(dialog).not.toBeNull();
    if (!dialog) return;
    vi.spyOn(dialog, "getBoundingClientRect").mockImplementation(() => {
      const width = Number.parseFloat(dialog.style.width) || 300;
      const height = 300;
      const left = Number.parseFloat(dialog.style.left) || 0;
      const top = Number.parseFloat(dialog.style.top) || 0;
      return {
        bottom: top + height,
        height,
        left,
        right: left + width,
        top,
        width,
        x: left,
        y: top,
        toJSON: () => ({}),
      };
    });

    expect(dialog.classList.contains("dragged")).toBe(false);
    expect(dialog.style.width).toBe("600px");
    expect(dialog.style.left).toBe("");
    expect(dialog.style.top).toBe("");
  });

  it("keeps ordinary clip sizing independent from media zoom rerenders", async () => {
    const observed: Element[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        public disconnect(): void {}

        public observe(target: Element): void {
          observed.push(target);
        }

        public unobserve(): void {}
      },
    );
    Object.defineProperty(HTMLDialogElement.prototype, "show", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    const viewer = document.createElement(
      "wzc-recorded-video-viewer",
    ) as RecordedVideoViewer;
    viewer.request = request;
    document.body.append(viewer);
    await viewer.updateComplete;
    await vi.waitFor(() =>
      expect(
        viewer.shadowRoot?.querySelector("wzc-review-media-dialog"),
      ).not.toBeNull(),
    );
    const container = viewer.shadowRoot?.querySelector(
      "wzc-review-media-dialog",
    ) as ReviewMediaDialog;
    await container.updateComplete;
    const player = container.shadowRoot?.querySelector(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    await player.updateComplete;

    expect(observed).toContain(
      player.shadowRoot?.querySelector(".viewport") as Element,
    );
    expect(observed).not.toContain(player);
  });

  it("applies the shared stage base scale without a drawer-only surface", async () => {
    const player = document.createElement(
      "wzc-recorded-video-player",
    ) as RecordedVideoPlayer;
    player.request = request;
    document.body.append(player);
    await player.updateComplete;
    const video = player.shadowRoot?.querySelector("video");
    expect(video).not.toBeNull();
    if (!video) return;
    let width = 1200;
    let height = 900;
    Object.defineProperties(video, {
      videoHeight: { configurable: true, get: () => height },
      videoWidth: { configurable: true, get: () => width },
    });
    video.dispatchEvent(new Event("loadedmetadata"));

    player.setBasePresentationScale(4 / 3);
    expect(transformScale(video.style.transform)).toBeCloseTo(4 / 3);

    width = 0;
    height = 0;
    video.dispatchEvent(new Event("resize"));
    expect(transformScale(video.style.transform)).toBeCloseTo(4 / 3);

    player.setBasePresentationScale(1);
    expect(transformScale(video.style.transform)).toBe(1);
  });

  it("presents review details and switches media variants in place", async () => {
    Object.defineProperty(HTMLDialogElement.prototype, "show", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    const viewReview = vi.fn();
    const exportReview = vi.fn();
    const viewer = document.createElement(
      "wzc-recorded-video-viewer",
    ) as RecordedVideoViewer;
    viewer.api = {
      callWS: vi.fn().mockResolvedValue({ path: "/signed/review.mp4" }),
      identity: { subscribeMessage: vi.fn() },
      locale: { language: "en" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as RecordedVideoViewer["api"];
    viewer.request = {
      actions: {
        exportReview,
        variants: {
          snapshot: {
            download: { filename: "front.jpg", path: "/snapshot.jpg" },
            id: "review-1:snapshot",
            kind: "snapshot",
            preferredTransport: "file",
            sources: [
              {
                content_type: "image/jpeg",
                transport: "file",
                url: "/snapshot.jpg",
              },
            ],
          },
          video: {
            download: { filename: "front.mp4", path: "/review.mp4" },
            id: "review-1",
            kind: "video",
            posterUrl: "/snapshot.jpg",
            preferredTransport: "file",
            sources: [
              {
                content_type: "video/mp4",
                transport: "file",
                url: "/review.mp4",
              },
            ],
          },
        },
        viewReview,
      },
      id: "review-1:snapshot",
      kind: "snapshot",
      metadata: {
        camera: "front_door",
        classification: "alert",
        endTime: 1_700_000_020,
        objects: ["person", "delivery_driver"],
        score: 0.92,
        startTime: 1_700_000_000,
        zones: ["porch"],
      },
      presentation: "review",
      preferredTransport: "file",
      sources: [
        {
          content_type: "image/jpeg",
          transport: "file",
          url: "/snapshot.jpg",
        },
      ],
      title: "Front door snapshot",
    };
    document.body.append(viewer);
    await viewer.updateComplete;
    await vi.waitFor(() =>
      expect(
        viewer.shadowRoot?.querySelector("wzc-review-media-dialog"),
      ).not.toBeNull(),
    );
    const container = viewer.shadowRoot?.querySelector(
      "wzc-review-media-dialog",
    ) as ReviewMediaDialog;
    await container.updateComplete;
    const information = container.shadowRoot?.querySelector(
      "wzc-recorded-media-information",
    ) as LitElement;
    await information.updateComplete;

    expect(information.shadowRoot?.textContent).toContain("Front door");
    expect(information.shadowRoot?.textContent).toContain("0:20");
    expect(information.shadowRoot?.textContent).toContain("Delivery driver");
    expect(information.shadowRoot?.textContent).toContain("92%");
    const badges = [
      ...(information.shadowRoot?.querySelectorAll("wzc-badge") ?? []),
    ];
    expect(badges.map((badge) => badge.textContent?.trim())).toEqual([
      "Person",
      "Delivery driver",
      "Alert",
    ]);
    expect(
      badges.map((badge) => ({
        appearance: badge.getAttribute("appearance"),
        shape: badge.getAttribute("shape"),
        size: badge.getAttribute("size"),
      })),
    ).toEqual([
      { appearance: "filled", shape: "pill", size: "small" },
      { appearance: "filled", shape: "pill", size: "small" },
      { appearance: "filled", shape: "pill", size: "small" },
    ]);
    const viewReviewButton =
      container.shadowRoot?.querySelector<HTMLButtonElement>(
        'button[aria-label="View Review"]',
      );
    expect(viewReviewButton?.textContent?.trim()).toBe("");
    viewReviewButton?.click();

    await vi.waitFor(() =>
      expect(
        container.shadowRoot?.querySelector("wzc-recorded-video-player"),
      ).not.toBeNull(),
    );
    expect(viewReview).toHaveBeenCalledOnce();
    await information.updateComplete;
    const viewSnapshotButton =
      container.shadowRoot?.querySelector<HTMLButtonElement>(
        'button[aria-label="View Snapshot"]',
      );
    expect(
      [
        ...(container.shadowRoot?.querySelectorAll(".footer-actions button") ??
          []),
      ].map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Export review", "Download Review", "View Snapshot"]);
    viewSnapshotButton?.click();
    await vi.waitFor(() =>
      expect(
        container.shadowRoot?.querySelector("wzc-recorded-snapshot-player"),
      ).not.toBeNull(),
    );
    expect(viewReview).toHaveBeenCalledOnce();
  });

  it("opens snapshots in the shared dialog without muting live audio", async () => {
    const manager = new MediaSessionManager();
    (window as unknown as Record<string, unknown>)[MEDIA_SESSION_RUNTIME_KEY] =
      manager;
    const states: boolean[] = [];
    manager.subscribeForcedMute((active) => states.push(active));
    Object.defineProperty(HTMLDialogElement.prototype, "show", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    const viewer = document.createElement(
      "wzc-recorded-video-viewer",
    ) as RecordedVideoViewer;
    viewer.api = {
      callWS: vi.fn(),
      identity: { subscribeMessage: vi.fn() },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as RecordedVideoViewer["api"];
    viewer.request = {
      id: "frigate:event-1:snapshot",
      kind: "snapshot",
      presentation: "review",
      preferredTransport: "file",
      sources: [
        {
          content_type: "image/jpeg",
          transport: "file",
          url: "/snapshot.jpg",
        },
      ],
      title: "Front snapshot",
    };
    document.body.append(viewer);
    await viewer.updateComplete;
    await vi.waitFor(() =>
      expect(
        viewer.shadowRoot?.querySelector("wzc-review-media-dialog"),
      ).not.toBeNull(),
    );
    const container = viewer.shadowRoot?.querySelector(
      "wzc-review-media-dialog",
    ) as ReviewMediaDialog;
    await container.updateComplete;

    const snapshotPlayer = container.shadowRoot?.querySelector(
      "wzc-recorded-snapshot-player",
    ) as RecordedSnapshotPlayer;
    await snapshotPlayer.updateComplete;
    expect(
      snapshotPlayer.shadowRoot?.querySelector("img.snapshot"),
    ).toMatchObject({
      alt: "Front snapshot",
      src: "https://ha.local/snapshot.jpg",
    });
    expect(
      container.shadowRoot?.querySelector("wzc-recorded-video-player"),
    ).toBeNull();
    expect(states).toEqual([false]);
  });

  it("gives snapshots the shared zoom and pan presentation in every dialog shell", async () => {
    const resizeCallbacks: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        public constructor(callback: ResizeObserverCallback) {
          resizeCallbacks.push(callback);
        }

        public disconnect(): void {}

        public observe(): void {}

        public unobserve(): void {}
      },
    );
    const player = document.createElement(
      "wzc-recorded-snapshot-player",
    ) as RecordedSnapshotPlayer;
    player.alt = "Front snapshot";
    player.source = "/snapshot.jpg";
    document.body.append(player);
    await player.updateComplete;
    const viewport = player.shadowRoot?.querySelector(
      ".viewport",
    ) as HTMLElement;
    const image = player.shadowRoot?.querySelector("img") as HTMLImageElement;
    Object.defineProperties(image, {
      naturalHeight: { configurable: true, value: 900 },
      naturalWidth: { configurable: true, value: 1600 },
    });
    image.dispatchEvent(new Event("load"));
    for (const callback of resizeCallbacks) {
      callback(
        [
          {
            contentRect: { height: 225, width: 400 },
          } as ResizeObserverEntry,
        ],
        {} as ResizeObserver,
      );
    }

    viewport.dispatchEvent(new KeyboardEvent("keydown", { key: "+" }));
    await player.updateComplete;
    expect(transformScale(image.style.transform)).toBeGreaterThan(1);
    const zoomedTransform = image.style.transform;

    viewport.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    await player.updateComplete;
    expect(image.style.transform).not.toBe(zoomedTransform);
    expect(image.style.transform).not.toContain("translate3d(0px, 0px, 0)");
  });
});

function transformScale(transform: string): number {
  return Number(/scale\(([^)]+)\)/.exec(transform)?.[1] ?? Number.NaN);
}
