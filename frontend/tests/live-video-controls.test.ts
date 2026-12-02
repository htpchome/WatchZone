import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CameraSessionContext,
  type ActiveCameraSession,
} from "../src/stage/camera-session-context";
import type { CameraLiveControls } from "../src/stage/modules/camera/live-controls";
import type { VideoControlBar } from "../src/ui/video-controls/bar";
import {
  RECORDED_TRANSPORT_POPOVER_DISMISS_MS,
  RECORDED_VOLUME_LONG_PRESS_MS,
} from "../src/core/constants";
import "../src/stage/modules/camera/live-controls";
import "../src/ui/video-controls/bar";

afterEach(() => document.body.replaceChildren());

describe("live video controls", () => {
  it("keeps the reusable bar geometry-only", async () => {
    const bar = document.createElement(
      "wzc-video-control-bar",
    ) as VideoControlBar;
    bar.visible = true;
    document.body.append(bar);
    await bar.updateComplete;

    expect(bar.shadowRoot?.querySelector(".bar")?.getAttribute("role")).toBe(
      "toolbar",
    );
    expect(
      [...(bar.shadowRoot?.querySelectorAll("slot") ?? [])].map(
        (slot) => slot.name,
      ),
    ).toEqual(["leading", "center", "trailing"]);
    expect(bar.shadowRoot?.querySelectorAll("button, input")).toHaveLength(0);
  });

  it("binds native buttons to the active camera session", async () => {
    const context = new CameraSessionContext();
    const element = document.createElement(
      "wzc-camera-live-controls",
    ) as CameraLiveControls;
    element.cameraSession = context;
    document.body.append(element);
    context.publish({}, activeCamera());
    await element.updateComplete;

    clickControl(element, "snapshot");
    clickControl(element, "volume");
    clickControl(element, "picture-in-picture");
    clickControl(element, "fullscreen");

    expect(actions.takeSnapshot).toHaveBeenCalledOnce();
    expect(actions.setMuted).toHaveBeenCalledWith(true);
    expect(actions.togglePictureInPicture).toHaveBeenCalledOnce();
    expect(actions.toggleFullscreen).toHaveBeenCalledOnce();
  });

  it("toggles the compact action menu without triggering a camera action", async () => {
    const context = new CameraSessionContext();
    const element = document.createElement(
      "wzc-camera-live-controls",
    ) as CameraLiveControls;
    element.cameraSession = context;
    document.body.append(element);
    context.publish({}, activeCamera());
    await element.updateComplete;

    const more = element.shadowRoot?.querySelector<HTMLButtonElement>(
      '[data-control="more"]',
    );
    more?.click();
    await element.updateComplete;
    expect(more?.getAttribute("aria-expanded")).toBe("true");
    expect(
      element.shadowRoot
        ?.querySelector(".more")
        ?.classList.contains("expanded"),
    ).toBe(true);
    expect(actions.setSuspended).not.toHaveBeenCalled();

    more?.click();
    await element.updateComplete;
    expect(more?.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens volume on touch long press without changing mute", async () => {
    vi.useFakeTimers();
    try {
      const context = new CameraSessionContext();
      const element = document.createElement(
        "wzc-camera-live-controls",
      ) as CameraLiveControls;
      element.cameraSession = context;
      document.body.append(element);
      context.publish({}, activeCamera());
      await element.updateComplete;

      const volume = element.shadowRoot?.querySelector<HTMLButtonElement>(
        '[data-control="volume"]',
      );
      if (!volume) throw new Error("Expected the live volume control.");
      volume.setPointerCapture = vi.fn();
      volume.hasPointerCapture = vi.fn(() => true);
      volume.releasePointerCapture = vi.fn();
      volume.dispatchEvent(touchPointer("pointerdown"));
      await vi.advanceTimersByTimeAsync(RECORDED_VOLUME_LONG_PRESS_MS);
      await element.updateComplete;
      volume.dispatchEvent(touchPointer("pointerup"));
      volume.click();
      await element.updateComplete;

      expect(actions.setMuted).not.toHaveBeenCalled();
      expect(volume?.getAttribute("aria-expanded")).toBe("true");

      await vi.advanceTimersByTimeAsync(RECORDED_TRANSPORT_POPOVER_DISMISS_MS);
      await element.updateComplete;
      expect(volume?.getAttribute("aria-expanded")).toBe("false");
    } finally {
      vi.useRealTimers();
    }
  });
});

const actions = {
  setMuted: vi.fn(),
  setSuspended: vi.fn(async () => undefined),
  takeSnapshot: vi.fn(async () => undefined),
  toggleFullscreen: vi.fn(async () => undefined),
  togglePictureInPicture: vi.fn(async () => undefined),
};

function activeCamera(): ActiveCameraSession {
  for (const action of Object.values(actions)) action.mockClear();
  return {
    available: true,
    connection: "home_assistant",
    controls: {
      airPlaySupported: false,
      castSupported: false,
      fullscreenActive: false,
      fullscreenSupported: true,
      pictureInPictureActive: false,
      pictureInPictureSupported: true,
      snapshotAvailable: true,
      snapshotPending: false,
      suspendPending: false,
      suspendSupported: true,
      suspended: false,
      volume: 0.5,
      promptCast: async () => undefined,
      setSuspended: actions.setSuspended,
      setVolume: vi.fn(),
      showAirPlayPicker: vi.fn(),
      takeSnapshot: actions.takeSnapshot,
      toggleFullscreen: actions.toggleFullscreen,
      togglePictureInPicture: actions.togglePictureInPicture,
    },
    entityId: "camera.front",
    holdOverlay: () => vi.fn(),
    muted: false,
    overlayVisible: true,
    revealOverlay: vi.fn(),
    setMuted: actions.setMuted,
    setTalkAudioActive: vi.fn(),
  };
}

function clickControl(element: CameraLiveControls, name: string): void {
  element.shadowRoot
    ?.querySelector<HTMLButtonElement>(`[data-control="${name}"]`)
    ?.click();
}

function touchPointer(type: "pointerdown" | "pointerup"): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    button: 0,
    isPrimary: true,
    pointerId: 1,
    pointerType: "touch",
  });
}
