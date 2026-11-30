import { describe, expect, it, vi } from "vitest";

import {
  airPlaySupported,
  promptRemotePlayback,
  remotePlaybackSupported,
  showAirPlayPicker,
} from "../src/core/remote-playback";

describe("recorded-media route pickers", () => {
  it("opens the standards-based remote playback prompt", async () => {
    const video = document.createElement("video");
    const prompt = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(video, "remote", {
      configurable: true,
      value: { prompt },
    });

    expect(remotePlaybackSupported(video)).toBe(true);
    await promptRemotePlayback(video);
    expect(prompt).toHaveBeenCalledOnce();
  });

  it("opens the WebKit AirPlay route picker", () => {
    const video = document.createElement("video");
    const picker = vi.fn();
    Object.defineProperty(video, "webkitShowPlaybackTargetPicker", {
      configurable: true,
      value: picker,
    });

    expect(airPlaySupported(video)).toBe(true);
    showAirPlayPicker(video);
    expect(picker).toHaveBeenCalledOnce();
  });

  it("reports unsupported route pickers without fallbacks", async () => {
    const video = document.createElement("video");
    expect(remotePlaybackSupported(video)).toBe(false);
    expect(airPlaySupported(video)).toBe(false);
    await expect(promptRemotePlayback(video)).rejects.toThrow(
      "Remote playback is not supported",
    );
    expect(() => showAirPlayPicker(video)).toThrow("AirPlay is not supported");
  });
});
