import { describe, it, expect, vi } from "vitest";
import { CameraPlaybackContext } from "../src/stage/camera-playback-context";
describe("Camera recorded presentation ownership", () => {
  it("replays desired media after late Camera registration and suppresses duplicate intent", () => {
    const context = new CameraPlaybackContext(),
      owner = {},
      camera = {},
      listener = vi.fn();
    const state = { timestamp: 100, scrubbing: true };
    context.present("camera.front", owner, state);
    context.register("camera.front", camera, listener);
    expect(listener).toHaveBeenCalledExactlyOnceWith(state);
    context.present("camera.front", owner, state);
    expect(listener).toHaveBeenCalledOnce();
    context.release(owner);
    expect(listener).toHaveBeenLastCalledWith(undefined);
  });
  it("stale camera and playback owners cannot clear replacements", () => {
    const context = new CameraPlaybackContext(),
      oldOwner = {},
      newOwner = {},
      oldCamera = {},
      newCamera = {},
      listener = vi.fn();
    context.register("camera.front", oldCamera, vi.fn());
    context.present("camera.front", oldOwner, {
      timestamp: 100,
      scrubbing: true,
    });
    context.register("camera.front", newCamera, listener);
    const state = { timestamp: 200, scrubbing: false };
    context.present("camera.front", newOwner, state);
    context.clearRegistration("camera.front", oldCamera);
    context.release(oldOwner);
    expect(listener).toHaveBeenLastCalledWith(state);
    context.release(newOwner);
    expect(listener).toHaveBeenLastCalledWith(undefined);
  });
});
