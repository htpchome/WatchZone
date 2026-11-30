import { describe, expect, it, vi } from "vitest";

import {
  RecordedMediaPlaybackController,
  selectRecordedHlsEngine,
} from "../src/features/media-viewer/recorded-media-playback.controller";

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
