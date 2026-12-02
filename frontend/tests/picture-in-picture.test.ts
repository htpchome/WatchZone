import { afterEach, describe, expect, it, vi } from "vitest";

import {
  refreshNativePictureInPictureSuppression,
  suppressNativePictureInPicture,
} from "../src/core/picture-in-picture";
import type { CameraLivePresentation } from "../src/stage/camera-presentation/live/presentation";
import "../src/stage/camera-presentation/live/presentation";

describe("live media Picture-in-Picture suppression", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("suppresses native PiP on a rendered WebRTC video", async () => {
    const presentation = document.createElement(
      "wzc-camera-live",
    ) as CameraLivePresentation;
    presentation.webRtcMedia = document.createElement("video");
    document.body.append(presentation);
    await presentation.updateComplete;

    expect(
      presentation.webRtcVideo?.getAttribute("controlslist")?.split(/\s+/),
    ).toContain("nopictureinpicture");
    expect(
      presentation.webRtcVideo?.getAttribute("disablepictureinpicture"),
    ).toBe("");
  });

  it("coalesces the WebKit suppression layout refresh", () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        callbacks.push(callback);
        return callbacks.length;
      }),
    );
    const video = document.createElement("video");
    video.style.setProperty("width", "100%", "important");
    vi.spyOn(video, "getBoundingClientRect").mockReturnValue({
      width: 640,
    } as DOMRect);

    suppressNativePictureInPicture(video);
    refreshNativePictureInPictureSuppression(video);
    refreshNativePictureInPictureSuppression(video);

    expect(video.disablePictureInPicture).toBe(true);
    expect(video.style.getPropertyValue("width")).toBe("639px");
    expect(callbacks).toHaveLength(1);
    callbacks[0]?.(0);
    expect(video.style.getPropertyValue("width")).toBe("100%");
    expect(video.style.getPropertyPriority("width")).toBe("important");
  });

  it("refreshes suppression when rendered WebRTC media becomes ready", async () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        callbacks.push(callback);
        return callbacks.length;
      }),
    );
    const presentation = document.createElement(
      "wzc-camera-live",
    ) as CameraLivePresentation;
    presentation.webRtcMedia = document.createElement("video");
    document.body.append(presentation);
    await presentation.updateComplete;
    const video = presentation.webRtcVideo;
    expect(video).toBeDefined();
    vi.spyOn(video!, "getBoundingClientRect").mockReturnValue({
      width: 640,
    } as DOMRect);

    video?.dispatchEvent(new Event("loadeddata"));

    expect(video?.style.getPropertyValue("width")).toBe("639px");
    expect(callbacks).toHaveLength(1);
    callbacks[0]?.(0);
    expect(video?.style.getPropertyValue("width")).toBe("");
  });
});
