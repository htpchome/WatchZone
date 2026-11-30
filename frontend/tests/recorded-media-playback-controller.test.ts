import { describe, expect, it, vi } from "vitest";

import { RecordedMediaPlaybackController } from "../src/features/media-viewer/recorded-media-playback.controller";

describe("RecordedMediaPlaybackController", () => {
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
