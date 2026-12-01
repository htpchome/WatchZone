import { describe, expect, it, vi } from "vitest";

import {
  airPlaySupported,
  promptRemotePlayback,
  remotePlaybackSourceAvailable,
  remotePlaybackSupported,
  setRemotePlaybackSourceAlternatives,
  showAirPlayPicker,
} from "../src/core/remote-playback";

describe("recorded-media route pickers", () => {
  it("opens the standards-based remote playback prompt", async () => {
    const video = document.createElement("video");
    video.src = "https://example.test/recording.mp4";
    const prompt = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(video, "remote", {
      configurable: true,
      value: { prompt },
    });

    expect(remotePlaybackSupported(video, false)).toBe(true);
    await promptRemotePlayback(video, false);
    expect(prompt).toHaveBeenCalledOnce();
  });

  it("does not present standards-based remote playback as Cast on iOS", async () => {
    const video = document.createElement("video");
    video.src = "https://example.test/recording.mp4";
    const prompt = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(video, "remote", {
      configurable: true,
      value: { prompt },
    });

    expect(remotePlaybackSupported(video, true)).toBe(false);
    await expect(promptRemotePlayback(video, true)).rejects.toThrow(
      "Remote playback is not supported",
    );
    expect(prompt).not.toHaveBeenCalled();
  });

  it("opens the WebKit AirPlay route picker", () => {
    const video = document.createElement("video");
    video.src = "https://example.test/recording.mp4";
    const picker = vi.fn();
    Object.defineProperty(video, "webkitShowPlaybackTargetPicker", {
      configurable: true,
      value: picker,
    });

    expect(airPlaySupported(video)).toBe(true);
    showAirPlayPicker(video);
    expect(picker).toHaveBeenCalledOnce();
  });

  it("does not offer video AirPlay for a local MediaSource URL", () => {
    const video = document.createElement("video");
    const managedSource = document.createElement("source");
    managedSource.src = "blob:https://example.test/managed-media";
    managedSource.type = "video/mp4";
    video.append(managedSource);
    Object.defineProperty(video, "webkitShowPlaybackTargetPicker", {
      configurable: true,
      value: vi.fn(),
    });

    expect(remotePlaybackSourceAvailable(video)).toBe(false);
    expect(airPlaySupported(video)).toBe(false);

    setRemotePlaybackSourceAlternatives(video, [
      {
        contentType: "application/vnd.apple.mpegurl",
        url: "https://example.test/recording.m3u8",
      },
      {
        contentType: "video/mp4",
        url: "https://example.test/recording.mp4",
      },
    ]);
    expect(remotePlaybackSourceAvailable(video)).toBe(true);
    expect(airPlaySupported(video, true)).toBe(true);
    expect(video.disableRemotePlayback).toBe(false);
    expect(video.getAttribute("x-webkit-airplay")).toBe("allow");
    showAirPlayPicker(video);
    expect(video.disableRemotePlayback).toBe(false);
    expect(video.getAttribute("x-webkit-airplay")).toBe("allow");
    expect(
      [...video.querySelectorAll("source")].map((source) => source.type),
    ).toEqual(["video/mp4", "application/vnd.apple.mpegurl", "video/mp4"]);
    expect(video.hasAttribute("src")).toBe(false);
    expect(video.querySelector("source")).toBe(managedSource);
  });

  it("reports unsupported route pickers without fallbacks", async () => {
    const video = document.createElement("video");
    expect(remotePlaybackSupported(video, false)).toBe(false);
    expect(airPlaySupported(video)).toBe(false);
    await expect(promptRemotePlayback(video, false)).rejects.toThrow(
      "Remote playback is not supported",
    );
    expect(() => showAirPlayPicker(video)).toThrow("AirPlay is not supported");
  });
});
