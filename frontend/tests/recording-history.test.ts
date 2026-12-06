import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  RecordingPreview,
  RecordingTimelineWindow,
} from "../src/api/recordings";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { RecordingHistorySnapshot } from "../src/core/recording-history";
import { RecordingHistoryController } from "../src/features/media-viewer/recording-history/controller";
import { RecordingPreviewDecoder } from "../src/features/media-viewer/recording-stage/preview";

const emptyTimeline: RecordingTimelineWindow = {
  motion_status: "ready",
  preview_status: "unavailable",
  motion: [],
  previews: [],
};
const snapshot: RecordingHistorySnapshot = {
  entityId: "camera.front",
  cameraLabel: "Front",
  selectedDate: "2026-12-04",
  availableDates: ["2026-12-04"],
  hours: [],
  loading: false,
};
const imagePreview: RecordingPreview = {
  id: "frame",
  kind: "image",
  start_time: 100,
  end_time: 110,
  url: "/preview/first.webp",
  content_type: "image/webp",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("recording history requests and preview lifetime", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps one metadata request active and replaces intermediate pending scrub targets", async () => {
    const requests: ReturnType<typeof deferred<RecordingTimelineWindow>>[] = [];
    const callWS = vi.fn((message: { type: string }) => {
      if (message.type === "camera_optics/reviews/list")
        return Promise.resolve({ items: [] });
      const result = deferred<RecordingTimelineWindow>();
      requests.push(result);
      return result.promise;
    });
    const api = {
      callWS,
      locale: { language: "en", time_zone: "UTC" },
    } as unknown as HomeAssistantApi;
    const controller = new RecordingHistoryController(() => api, vi.fn());
    controller.configure(snapshot);
    const complete = controller.loadTimeline(0, 7200, 30, 300);
    for (let timestamp = 600; timestamp <= 6000; timestamp += 300)
      void controller.loadTimeline(0, 7200, 30, timestamp);
    expect(requests).toHaveLength(1);
    requests[0]!.resolve(emptyTimeline);
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(callWS).toHaveBeenLastCalledWith(
      expect.objectContaining({ preview_time: 6000 }),
    );
    requests[1]!.resolve({
      ...emptyTimeline,
      preview_status: "ready",
      previews: [imagePreview],
    });
    await complete;
    expect(controller.timeline?.previews).toEqual([imagePreview]);
    controller.disconnect();
  });

  it("rejects old-camera metadata after selection changes", async () => {
    const result = deferred<RecordingTimelineWindow>();
    const api = {
      callWS: vi.fn((message: { type: string }) =>
        message.type === "camera_optics/reviews/list"
          ? Promise.resolve({ items: [] })
          : result.promise,
      ),
    } as unknown as HomeAssistantApi;
    const controller = new RecordingHistoryController(() => api, vi.fn());
    controller.configure(snapshot);
    const pending = controller.loadTimeline(0, 7200, 30, 300);
    controller.configure({ ...snapshot, entityId: "camera.back" });
    result.resolve({ ...emptyTimeline, previews: [imagePreview] });
    await pending;
    expect(controller.timeline).toBeUndefined();
    controller.disconnect();
  });

  it("finishes preview frames during continuous input while only keeping the latest queued target", async () => {
    const images: HTMLImageElement[] = [];
    vi.stubGlobal("Image", function () {
      const image = document.createElement("img");
      Object.defineProperties(image, {
        naturalWidth: { value: 320 },
        naturalHeight: { value: 180 },
      });
      images.push(image);
      return image;
    });
    const drawImage = vi.fn();
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const callWS = vi.fn().mockResolvedValue({ path: "/signed-preview" });
    const api = {
      callWS,
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const changed = vi.fn();
    const preview = new RecordingPreviewDecoder(
      () => api,
      () => canvas,
      changed,
    );
    const complete = preview.show(imagePreview, 101);
    await vi.waitFor(() => expect(images).toHaveLength(1));
    for (let index = 1; index <= 60; index++)
      void preview.show(
        {
          ...imagePreview,
          id: `frame-${index}`,
          start_time: 100 + index,
          url: `/preview/${index}.webp`,
        },
        100 + index,
      );
    expect(images).toHaveLength(1);
    images[0]!.dispatchEvent(new Event("load"));
    await vi.waitFor(() => expect(images).toHaveLength(2));
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith({ loading: true, timestamp: 100 });
    expect(callWS).toHaveBeenCalledTimes(2);
    images[1]!.dispatchEvent(new Event("load"));
    await complete;
    expect(drawImage).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenLastCalledWith({
      loading: false,
      timestamp: 160,
    });
    preview.disconnect();
  });

  it("stops canceled image requests and never paints their late load", async () => {
    const images: HTMLImageElement[] = [];
    vi.stubGlobal("Image", function () {
      const image = document.createElement("img");
      images.push(image);
      return image;
    });
    const canvas = document.createElement("canvas");
    const drawImage = vi.fn();
    vi.spyOn(canvas, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const api = {
      callWS: vi.fn().mockResolvedValue({ path: "/frame.webp" }),
      resolveUrl: (path: string) => path,
    } as unknown as HomeAssistantApi;
    const changed = vi.fn();
    const preview = new RecordingPreviewDecoder(
      () => api,
      () => canvas,
      changed,
    );
    const complete = preview.show(imagePreview, 101);
    await vi.waitFor(() => expect(images).toHaveLength(1));
    preview.cancel();
    expect(images[0]!.getAttribute("src")).toBeNull();
    images[0]!.dispatchEvent(new Event("load"));
    await complete;
    expect(drawImage).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(1);
    preview.disconnect();
  });
  it("fetches one bounded preview asset, decodes from a blob and maps compressed time to wall time", async () => {
    const fetchPreview = vi
      .fn()
      .mockImplementation(async () => new Response(new Uint8Array([1, 2, 3])));
    const createObjectURL = vi.fn().mockReturnValue("blob:preview");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("fetch", fetchPreview);
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const canvas = document.createElement("canvas");
    const drawImage = vi.fn();
    vi.spyOn(canvas, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const videos: HTMLVideoElement[] = [];
    let currentTime = 0;
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function (
      this: HTMLVideoElement,
    ) {
      videos.push(this);
      Object.defineProperties(this, {
        duration: { configurable: true, value: 120 },
        readyState: { configurable: true, value: 2 },
        videoWidth: { configurable: true, value: 320 },
        videoHeight: { configurable: true, value: 180 },
        currentTime: {
          configurable: true,
          get: () => currentTime,
          set: (time: number) => {
            currentTime = time;
            queueMicrotask(() => this.dispatchEvent(new Event("seeked")));
          },
        },
      });
      queueMicrotask(() => this.dispatchEvent(new Event("loadedmetadata")));
    });
    const changed = vi.fn();
    const decoder = new RecordingPreviewDecoder(
      () =>
        ({
          callWS: async () => ({ path: "/signed-preview" }),
          resolveUrl: (path: string) => path,
        }) as unknown as HomeAssistantApi,
      () => canvas,
      changed,
    );
    const preview: RecordingPreview = {
      ...imagePreview,
      kind: "video",
      content_type: "video/mp4",
      start_time: 100,
      end_time: 3700,
    };
    await decoder.show(preview, 1000);
    expect(videos[0]!.src).toBe("blob:preview");
    expect(currentTime).toBe(30);
    expect(changed).toHaveBeenLastCalledWith({
      loading: false,
      timestamp: 1000,
    });
    decoder.cancel();
    await decoder.show(preview, 1900);
    expect(currentTime).toBe(60);
    expect(fetchPreview).toHaveBeenCalledOnce();
    expect(drawImage).toHaveBeenCalledTimes(2);
    decoder.disconnect();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });
});
