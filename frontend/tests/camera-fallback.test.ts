import { afterEach, describe, expect, it } from "vitest";

import type { CameraView } from "../src/stage/camera-presentation/camera-view";
import type { CameraLivePresentation } from "../src/stage/camera-presentation/live/presentation";
import type { CameraModule } from "../src/stage/modules/camera/camera";
import "../src/stage/camera-presentation/camera-view";
import "../src/stage/camera-presentation/live/presentation";
import "../src/stage/modules/camera/camera";

afterEach(() => document.body.replaceChildren());

describe("camera presentation boundaries", () => {
  it("keeps a generic fallback when the poster fails", async () => {
    const presentation = document.createElement(
      "wzc-camera-live",
    ) as CameraLivePresentation;
    presentation.posterUrl = "/api/camera_proxy/camera.front?token=test";
    document.body.append(presentation);
    await presentation.updateComplete;

    const poster = presentation.shadowRoot?.querySelector("img.poster");
    expect(poster).not.toBeNull();
    poster?.dispatchEvent(new Event("error"));
    await presentation.updateComplete;

    expect(presentation.shadowRoot?.querySelector("img.poster")).toBeNull();
    expect(
      presentation.shadowRoot?.querySelector(".generic-fallback"),
    ).not.toBeNull();
    expect(presentation.shadowRoot?.querySelectorAll("button")).toHaveLength(0);
  });

  it("attaches fallback media without adding overlays", async () => {
    const presentation = document.createElement(
      "wzc-camera-live",
    ) as CameraLivePresentation;
    presentation.fallbackVideo = document.createElement("video");
    presentation.selected = "fallback";
    document.body.append(presentation);
    await presentation.updateComplete;

    expect(
      presentation.shadowRoot?.querySelector(".fallback-host")?.children[0],
    ).toBe(presentation.fallbackVideo);
    expect(
      presentation.shadowRoot?.querySelectorAll(
        "button, dialog, wzc-camera-controls, .source-indicator, .status",
      ),
    ).toHaveLength(0);
  });

  it("publishes real media commands without rendering a control surface", async () => {
    const view = document.createElement("wzc-camera-view") as CameraView;
    view.active = true;
    view.available = true;
    view.entityId = "camera.front";
    document.body.append(view);
    await view.updateComplete;

    const session = view.getSession();
    expect(session?.controls).toBeDefined();
    expect(session?.controls?.suspendSupported).toBe(false);
    expect(session?.controls?.snapshotAvailable).toBe(false);
    expect(session?.controls?.volume).toBe(0);

    session?.setMuted(false);
    session?.controls?.setVolume(0.4);
    await view.updateComplete;

    expect(view.getSession()?.muted).toBe(false);
    expect(view.getSession()?.controls?.volume).toBe(0.4);
    expect(
      view.shadowRoot?.querySelectorAll("button, dialog, .controls"),
    ).toHaveLength(0);
  });

  it("keeps media controls outside the live presentation", async () => {
    const camera = document.createElement("wzc-camera") as CameraModule;
    camera.cameras = [cameraItem("camera.zero"), cameraItem("camera.one")];
    document.body.append(camera);
    await camera.updateComplete;

    const controls = camera.shadowRoot?.querySelectorAll("button");
    expect(controls).toHaveLength(2);
    expect(
      [...(controls ?? [])].every((control) =>
        control.classList.contains("carousel-navigation"),
      ),
    ).toBe(true);
    expect(
      camera.shadowRoot?.querySelector("wzc-camera-live-controls"),
    ).not.toBeNull();
    expect(
      camera.shadowRoot?.querySelectorAll("wzc-camera-live-controls > slot"),
    ).toHaveLength(3);
    expect(
      camera.shadowRoot?.querySelectorAll(
        "wzc-camera-controls, wzc-camera-switcher, wzc-slideshow",
      ),
    ).toHaveLength(0);

    const views = [
      ...(camera.shadowRoot?.querySelectorAll<CameraView>("wzc-camera-view") ??
        []),
    ];
    expect(views.map(({ connect }) => connect)).toEqual([true, false]);
    camera.shadowRoot
      ?.querySelector<HTMLButtonElement>(".carousel-navigation.next")
      ?.click();
    await camera.updateComplete;
    expect(views.map(({ connect }) => connect)).toEqual([false, true]);
  });
});

function cameraItem(entityId: string) {
  return {
    available: true,
    connection: "home_assistant" as const,
    entityId,
    label: entityId,
    lowLatencyHls: true,
    startUnmutedPcTablet: false,
    startUnmutedPhone: false,
  };
}
