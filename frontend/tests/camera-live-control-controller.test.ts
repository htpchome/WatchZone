import type { ReactiveController, ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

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

function createController() {
  const host = new TestHost();
  const onFullscreenExit = vi.fn();
  const controller = new CameraLiveControlController(host, {
    getFullscreenTarget: () => undefined,
    getSnapshotKey: () => "camera.front",
    onFullscreenExit,
    onStateChange: vi.fn(),
  });
  return { controller, host, onFullscreenExit };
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

  it("treats WebKit video fullscreen events as authoritative", () => {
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
    expect(controller.state.fullscreenActive).toBe(true);
    video.dispatchEvent(new Event("webkitendfullscreen"));

    expect(controller.state.fullscreenActive).toBe(false);
    expect(onFullscreenExit).toHaveBeenCalledOnce();
    expect(states).toEqual([true, false]);
  });

  it("only exposes snapshot availability when a current frame exists", () => {
    const { controller } = createController();
    const video = document.createElement("video");
    controller.setActiveVideo(video);
    expect(controller.state.snapshotAvailable).toBe(false);

    Object.defineProperties(video, {
      readyState: {
        configurable: true,
        value: HTMLMediaElement.HAVE_CURRENT_DATA,
      },
      videoHeight: { configurable: true, value: 720 },
      videoWidth: { configurable: true, value: 1280 },
    });

    expect(controller.state.snapshotAvailable).toBe(true);
  });
});
