import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CAMERA_CONTROLS_TAG,
  RECORDED_TRANSPORT_POPOVER_DISMISS_MS,
} from "../src/core/constants";
import type {
  CameraControlEventDetail,
  CameraControls,
} from "../src/stage/camera-presentation/controls-overlay";
import "../src/stage/camera-presentation/controls-overlay";

describe("camera controls overlay", () => {
  beforeEach(() => vi.useFakeTimers());

  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it("opens the compact volume slider for a mute toggle and dismisses it", async () => {
    const controls = createControls();
    const actions: CameraControlEventDetail[] = [];
    controls.addEventListener("camera-control", (event) => {
      actions.push((event as CustomEvent<CameraControlEventDetail>).detail);
    });
    await controls.updateComplete;

    volumeButton(controls).click();
    await controls.updateComplete;

    expect(actions).toEqual([{ action: "mute", value: undefined }]);
    expect(volumeButton(controls).getAttribute("aria-expanded")).toBe("true");

    await vi.advanceTimersByTimeAsync(RECORDED_TRANSPORT_POPOVER_DISMISS_MS);
    await controls.updateComplete;

    expect(volumeButton(controls).getAttribute("aria-expanded")).toBe("false");
  });

  it("orders every compact More action as Cast, AirPlay, PiP, Fullscreen", async () => {
    const controls = createControls();
    controls.airPlaySupported = true;
    controls.castSupported = true;
    controls.fullscreenSupported = true;
    controls.pictureInPictureSupported = true;
    await controls.updateComplete;

    controls.shadowRoot
      ?.querySelector<HTMLButtonElement>(".more-toggle")
      ?.click();
    await controls.updateComplete;

    expect(
      [
        ...(controls.shadowRoot?.querySelectorAll(".more-popover button") ??
          []),
      ].map((button) => button.getAttribute("data-control")),
    ).toEqual(["cast", "airplay", "picture_in_picture", "fullscreen"]);
    expect(
      [
        ...(controls.shadowRoot?.querySelectorAll(".more-popover button") ??
          []),
      ].every((button) => !(button as HTMLButtonElement).disabled),
    ).toBe(true);
  });
});

function createControls(): CameraControls {
  const controls = document.createElement(
    CAMERA_CONTROLS_TAG,
  ) as CameraControls;
  controls.visible = true;
  controls.compact = true;
  controls.volume = 0.42;
  document.body.append(controls);
  return controls;
}

function volumeButton(controls: CameraControls): HTMLButtonElement {
  const button =
    controls.shadowRoot?.querySelector<HTMLButtonElement>(".volume-toggle");
  if (!button) throw new Error("Expected compact volume control.");
  return button;
}
