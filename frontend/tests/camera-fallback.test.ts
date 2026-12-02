import { afterEach, describe, expect, it, vi } from "vitest";

import type { CameraView } from "../src/stage/camera-presentation/camera-view";
import type { CameraLivePresentation } from "../src/stage/camera-presentation/live/presentation";
import type { CameraModule } from "../src/stage/modules/camera/camera";
import { CameraSessionContext } from "../src/stage/camera-session-context";
import "../src/stage/camera-presentation/camera-view";
import "../src/stage/camera-presentation/live/presentation";
import "../src/stage/modules/camera/camera";

afterEach(() => document.body.replaceChildren());

describe("camera presentation", () => {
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

  it("keeps live controls in their own component beside carousel arrows", async () => {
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
      camera.shadowRoot?.querySelectorAll(
        "slot, wzc-camera-controls, wzc-camera-switcher, wzc-slideshow",
      ),
    ).toHaveLength(0);
    expect(
      camera.shadowRoot?.querySelectorAll("wzc-camera-live-controls"),
    ).toHaveLength(1);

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

  it("routes the volume control through the active camera session", async () => {
    const context = new CameraSessionContext();
    const setMuted = vi.fn();
    context.publish(
      {},
      {
        available: true,
        connection: "home_assistant",
        entityId: "camera.front",
        muted: true,
        overlayVisible: true,
        holdOverlay: () => () => undefined,
        revealOverlay: vi.fn(),
        setMuted,
        setTalkAudioActive: vi.fn(),
      },
    );
    const camera = document.createElement("wzc-camera") as CameraModule;
    camera.cameraSession = context;
    document.body.append(camera);
    await camera.updateComplete;

    const controls = camera.shadowRoot?.querySelector(
      "wzc-camera-live-controls",
    );
    expect(controls).not.toBeNull();
    controls!.visible = true;
    await controls?.updateComplete;
    const volume = controls?.shadowRoot?.querySelector<HTMLButtonElement>(
      "[data-action=volume]",
    );
    expect(volume).not.toBeNull();
    volume?.click();
    expect(setMuted).toHaveBeenCalledWith(false);
  });

  it("holds overlay visibility across the complete camera control surface", async () => {
    const context = new CameraSessionContext();
    const release = vi.fn();
    const holdOverlay = vi.fn(() => release);
    context.publish(
      {},
      {
        available: true,
        connection: "home_assistant",
        entityId: "camera.front",
        muted: true,
        overlayVisible: true,
        holdOverlay,
        revealOverlay: vi.fn(),
        setMuted: vi.fn(),
        setTalkAudioActive: vi.fn(),
      },
    );
    const camera = document.createElement("wzc-camera") as CameraModule;
    camera.cameraSession = context;
    document.body.append(camera);
    await camera.updateComplete;

    const surface = camera.shadowRoot?.querySelector(".camera-carousel");
    surface?.dispatchEvent(
      new PointerEvent("pointerenter", { pointerType: "mouse" }),
    );
    expect(holdOverlay).toHaveBeenCalledOnce();

    surface?.dispatchEvent(
      new PointerEvent("pointerleave", { pointerType: "mouse" }),
    );
    expect(release).toHaveBeenCalledOnce();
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
