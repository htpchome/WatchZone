import { describe, expect, it } from "vitest";

import { isMediaFullscreenActive } from "../src/core/fullscreen";

describe("media fullscreen state", () => {
  it("does not mistake WebKit Picture-in-Picture for fullscreen", () => {
    const video = document.createElement("video");
    Object.defineProperties(video, {
      webkitDisplayingFullscreen: { configurable: true, value: true },
      webkitPresentationMode: {
        configurable: true,
        value: "picture-in-picture",
      },
    });

    expect(isMediaFullscreenActive(video)).toBe(false);
  });

  it("retains WebKit native fullscreen detection", () => {
    const video = document.createElement("video");
    Object.defineProperties(video, {
      webkitDisplayingFullscreen: { configurable: true, value: true },
      webkitPresentationMode: { configurable: true, value: "fullscreen" },
    });

    expect(isMediaFullscreenActive(video)).toBe(true);
  });
});
