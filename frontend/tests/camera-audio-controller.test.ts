import { afterEach, describe, expect, it, vi } from "vitest";

import { getMediaSessionManager } from "../src/core/media-session-manager";
import { CameraAudioController } from "../src/stage/camera-presentation/live/audio.controller";

describe("camera audio controller talk policy", () => {
  let controller: CameraAudioController | undefined;
  const recordedOwner = {};

  afterEach(() => {
    getMediaSessionManager().releaseForcedMute(recordedOwner);
    controller?.hostDisconnected();
    controller = undefined;
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("lets explicit talk bypass recorded viewing mute while preserving user speaker preference", () => {
    const manager = getMediaSessionManager(),
      entityId = "camera.recorded-talk-policy";
    manager.setCameraMuted(entityId, true);
    controller = createController();
    controller.hostConnected();
    controller.configure(entityId, false, false, true);
    manager.acquireForcedMute(recordedOwner);
    expect(controller.muted).toBe(true);
    controller.setTalkAudioActive(true);
    expect(controller.muted).toBe(false);
    controller.setUserMuted(false);
    expect(manager.getCameraMuted(entityId, true)).toBe(false);
    controller.setUserMuted(true);
    expect(controller.muted).toBe(true);
    controller.setUserMuted(false);
    expect(controller.muted).toBe(false);
    controller.setTalkAudioActive(false);
    expect(controller.muted).toBe(true);
    expect(manager.getCameraMuted(entityId, true)).toBe(false);
    manager.releaseForcedMute(recordedOwner);
    expect(controller.muted).toBe(false);
  });

  it("continues to force mute hidden, frozen and inactive live audio during talk and recording", () => {
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("visible");
    controller = createController();
    controller.hostConnected();
    controller.configure("camera.recorded-talk-safety", false, false, true);
    getMediaSessionManager().acquireForcedMute(recordedOwner);
    controller.setTalkAudioActive(true);
    expect(controller.muted).toBe(false);
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(controller.muted).toBe(true);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(controller.muted).toBe(false);
    document.dispatchEvent(new Event("freeze"));
    expect(controller.muted).toBe(true);
    document.dispatchEvent(new Event("resume"));
    expect(controller.muted).toBe(false);
    controller.configure(
      "camera.recorded-talk-safety",
      false,
      false,
      false,
      false,
    );
    expect(controller.muted).toBe(true);
  });

  it("unmutes an explicitly muted camera while talk is active", () => {
    const entityId = "camera.explicitly-muted-talk-test";
    getMediaSessionManager().setCameraMuted(entityId, true);
    controller = createController();
    controller.hostConnected();
    controller.configure(entityId, false, false, true);

    controller.setTalkAudioActive(true);

    expect(controller.muted).toBe(false);
  });

  it("temporarily unmutes talk when no explicit camera preference exists", () => {
    controller = createController();
    controller.hostConnected();
    controller.configure("camera.default-talk-test", false, false, true);

    controller.setTalkAudioActive(true);

    expect(controller.muted).toBe(false);
  });

  it("refreshes the stored mute preference when a camera becomes active again", () => {
    const entityId = "camera.reactivated-muted-test";
    getMediaSessionManager().setCameraMuted(entityId, false);
    controller = createController();
    controller.hostConnected();
    controller.configure(entityId, false, false, true, true);
    controller.configure(entityId, false, false, false, false);
    getMediaSessionManager().setCameraMuted(entityId, true);

    controller.configure(entityId, false, false, false, true);

    expect(controller.muted).toBe(true);
  });
  it("restores volume support after a retained presentation reconnects without a new source selection", () => {
    const video = document.createElement("video");
    controller = createController(video, true);
    controller.hostConnected();
    controller.configure("camera.retained-stage-volume", false, false, true);
    controller.setUserVolume(0.41);
    expect(controller.volumeControllable).toBe(true);
    controller.hostDisconnected();
    expect(controller.volumeControllable).toBe(false);
    controller.hostConnected();
    expect(controller.volumeControllable).toBe(true);
    expect(controller.volume).toBe(0.41);
    controller.setUserVolume(0.62);
    expect(video.volume).toBe(0.62);
  });

  it("restores per-camera volume after mute, zero, source replacement and controller recreation", () => {
    const entityId = "camera.remembered-volume";
    const first = document.createElement("video");
    controller = createController(first);
    controller.hostConnected();
    controller.configure(entityId, false, false, true);
    controller.handleActiveVideoChanged(first);
    controller.setUserVolume(0.37);
    expect(controller.muted).toBe(false);
    expect(first.volume).toBe(0.37);
    controller.setUserMuted(true);
    controller.setUserMuted(false);
    expect(first.volume).toBe(0.37);
    controller.setUserVolume(0);
    expect(controller.muted).toBe(true);
    controller.setUserMuted(false);
    expect(first.volume).toBe(0.37);
    controller.hostDisconnected();
    const second = document.createElement("video");
    controller = createController(second);
    controller.hostConnected();
    controller.configure(entityId, false, false, true);
    controller.handleActiveVideoChanged(second);
    expect(second.volume).toBe(0.37);
    expect(controller.muted).toBe(false);
    controller.configure("camera.no-previous-volume", false, false, true);
    controller.setUserMuted(false);
    expect(second.volume).toBe(1);
  });

  it("reflects native volume changes and preserves levels through temporary forced mute", () => {
    const video = document.createElement("video");
    controller = createController(video);
    controller.hostConnected();
    controller.configure("camera.native-volume", false, false, true);
    controller.handleActiveVideoChanged(video);
    controller.setUserVolume(0.6);
    getMediaSessionManager().acquireForcedMute(recordedOwner);
    expect(controller.muted).toBe(true);
    expect(video.volume).toBe(0.6);
    getMediaSessionManager().releaseForcedMute(recordedOwner);
    expect(controller.muted).toBe(false);
    video.volume = 0.25;
    video.dispatchEvent(new Event("volumechange"));
    expect(controller.volume).toBe(0.25);
    controller.setUserMuted(true);
    controller.setUserMuted(false);
    expect(video.volume).toBe(0.25);
  });
});

function createController(
  video?: HTMLVideoElement,
  connected = false,
): CameraAudioController {
  const host = document.createElement("div") as unknown as HTMLElement & {
    addController(controller: unknown): void;
    removeController(controller: unknown): void;
    requestUpdate(): void;
    readonly updateComplete: Promise<boolean>;
  };
  host.addController = vi.fn();
  host.removeController = vi.fn();
  host.requestUpdate = vi.fn();
  Object.defineProperty(host, "updateComplete", {
    value: Promise.resolve(true),
  });
  if (connected) document.body.append(host);
  return new CameraAudioController(host, {
    dismissToast: vi.fn(),
    getAutoplayWarning: () => "Audio blocked",
    getMediaState: () =>
      video ? { fallback: video, selected: "fallback" } : {},
    showWarning: vi.fn(),
  });
}
