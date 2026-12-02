import type { ReactiveController, ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import { englishLocalize } from "../src/core/localization";
import { CAMERA_NATIVE_FULLSCREEN_CHANGE_EVENT } from "../src/core/constants";
import type { CameraNativeFullscreenChangeDetail } from "../src/core/fullscreen";
import { CameraLiveControlController } from "../src/stage/camera-presentation/live/control.controller";

class TestHost extends EventTarget implements ReactiveControllerHost {
  public readonly requestUpdate = vi.fn<() => void>();
  public readonly updateComplete = Promise.resolve(true);

  public addController(controller: ReactiveController): void {
    void controller;
  }

  public removeController(controller: ReactiveController): void {
    void controller;
  }
}

function createController(
  captureFrame = vi.fn(() => Promise.resolve(new Blob())),
) {
  const host = new TestHost();
  const onMuteToggle = vi.fn();
  const onVolumeChange = vi.fn();
  const onFullscreenExit = vi.fn();
  const onSuspendToggle = vi.fn();
  const requestToast = vi.fn();
  const controller = new CameraLiveControlController(host, {
    captureFrame,
    getFullscreenTarget: () => undefined,
    getLocalize: () => englishLocalize,
    getSnapshotKey: () => "camera.front",
    onFullscreenExit,
    onMuteToggle,
    onVolumeChange,
    onSuspendToggle,
    requestToast,
  });
  return {
    controller,
    host,
    onMuteToggle,
    onVolumeChange,
    onFullscreenExit,
    onSuspendToggle,
    requestToast,
  };
}

describe("camera live control controller", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("transfers active-video listeners and removes lifecycle listeners", () => {
    const { controller } = createController();
    const first = document.createElement("video");
    const second = document.createElement("video");
    const firstAdd = vi.spyOn(first, "addEventListener");
    const firstRemove = vi.spyOn(first, "removeEventListener");
    const secondAdd = vi.spyOn(second, "addEventListener");
    const secondRemove = vi.spyOn(second, "removeEventListener");
    const documentAdd = vi.spyOn(document, "addEventListener");
    const documentRemove = vi.spyOn(document, "removeEventListener");

    controller.hostConnected();
    controller.setActiveVideo(first);
    controller.setActiveVideo(second);
    controller.hostDisconnected();

    for (const eventName of [
      "enterpictureinpicture",
      "leavepictureinpicture",
      "webkitpresentationmodechanged",
      "webkitbeginfullscreen",
      "webkitendfullscreen",
    ]) {
      expect(firstAdd).toHaveBeenCalledWith(eventName, expect.any(Function));
      expect(firstRemove).toHaveBeenCalledWith(eventName, expect.any(Function));
      expect(secondAdd).toHaveBeenCalledWith(eventName, expect.any(Function));
      expect(secondRemove).toHaveBeenCalledWith(
        eventName,
        expect.any(Function),
      );
    }
    expect(documentAdd).toHaveBeenCalledWith(
      "fullscreenchange",
      expect.any(Function),
    );
    expect(documentRemove).toHaveBeenCalledWith(
      "fullscreenchange",
      expect.any(Function),
    );
  });

  it("treats WebKit video fullscreen events as authoritative and restores on exit", () => {
    const { controller, host, onFullscreenExit } = createController();
    const states: boolean[] = [];
    host.addEventListener(CAMERA_NATIVE_FULLSCREEN_CHANGE_EVENT, (event) => {
      states.push(
        (event as CustomEvent<CameraNativeFullscreenChangeDetail>).detail
          .active,
      );
    });
    const video = document.createElement("video");
    controller.setActiveVideo(video);

    video.dispatchEvent(new Event("webkitbeginfullscreen"));
    expect(controller.fullscreenActive).toBe(true);
    video.dispatchEvent(new Event("webkitendfullscreen"));

    expect(controller.fullscreenActive).toBe(false);
    expect(onFullscreenExit).toHaveBeenCalledOnce();
    expect(states).toEqual([true, false]);
  });

  it("routes parent-owned mute and suspension intents without duplicating policy", () => {
    const { controller, onMuteToggle, onSuspendToggle, onVolumeChange } =
      createController();

    controller.perform("mute");
    controller.perform("suspend");
    controller.perform("volume", 0.35);

    expect(onMuteToggle).toHaveBeenCalledOnce();
    expect(onSuspendToggle).toHaveBeenCalledOnce();
    expect(onVolumeChange).toHaveBeenCalledWith(0.35);
  });

  it("clears snapshot pending state and translates failures once", async () => {
    const captureFrame = vi.fn(() => Promise.reject(new Error("Frame failed")));
    const { controller, host, requestToast } = createController(captureFrame);
    controller.setActiveVideo(document.createElement("video"));

    controller.perform("snapshot");
    expect(controller.snapshotPending).toBe(true);
    await vi.waitFor(() => expect(controller.snapshotPending).toBe(false));

    expect(captureFrame).toHaveBeenCalledOnce();
    expect(requestToast).toHaveBeenCalledWith(
      "error",
      "Frame failed",
      "camera-snapshot",
    );
    expect(host.requestUpdate).toHaveBeenCalledTimes(2);
  });
});
