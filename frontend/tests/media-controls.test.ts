import { afterEach, describe, expect, it, vi } from "vitest";

import { PTZ_TAG } from "../src/core/constants";
import { CameraSessionContext } from "../src/stage/camera-session-context";
import type { CameraControls } from "../src/stage/camera-presentation/controls-overlay";
import type { MediaControlsOverlay } from "../src/ui/media-overlay/controls";
import "../src/stage/camera-presentation/controls-overlay";

describe("capability actions in the shared media rail", () => {
  afterEach(() => document.body.replaceChildren());

  it("hides the active PTZ toggle with the shared media rail without clearing its state", async () => {
    const context = new CameraSessionContext();
    const owner = {};
    const activate = vi.fn();
    context.setOverlayAction(owner, {
      action: PTZ_TAG,
      active: true,
      entityId: "camera.front",
      icon: "ptz",
      label: "Collapse PTZ controls",
      activate,
    });
    const controls = document.createElement(
      "wzc-camera-controls",
    ) as CameraControls;
    controls.cameraSession = context;
    controls.entityId = "camera.front";
    controls.visible = true;
    controls.mediaAvailable = false;
    controls.recordingSupported = true;
    controls.recordingAvailable = true;
    document.body.append(controls);
    await controls.updateComplete;
    const rail = controls.shadowRoot!.querySelector(
      "wzc-media-controls",
    ) as MediaControlsOverlay;
    await rail.updateComplete;
    expect(rail.controls).toEqual([]);
    controls.mediaAvailable = true;
    await controls.updateComplete;
    await rail.updateComplete;
    expect(rail.controls.at(-1)?.action).toBe(PTZ_TAG);
    expect(rail.controls.some(({ action }) => action === "mute")).toBe(true);
    expect(rail.controls.some(({ action }) => action === "recording")).toBe(
      true,
    );

    controls.visible = false;
    await controls.updateComplete;
    await rail.updateComplete;
    const toggle = rail.shadowRoot!.querySelector<HTMLButtonElement>(
      `button[data-control="${PTZ_TAG}"]`,
    )!;
    expect(toggle.classList.contains("active")).toBe(true);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(
      rail.shadowRoot!.querySelector(".control-group")!.hasAttribute("inert"),
    ).toBe(true);
    toggle.click();
    expect(activate).toHaveBeenCalledOnce();

    context.setOverlayAction(owner, {
      ...context.overlayActions("camera.front")[0]!,
      active: false,
    });
    await controls.updateComplete;
    await rail.updateComplete;
    expect(toggle.classList.contains("active")).toBe(false);

    controls.entityId = "camera.other";
    await controls.updateComplete;
    await rail.updateComplete;
    expect(
      rail.controls.some(
        ({ action, reserved }) => action === PTZ_TAG && !reserved,
      ),
    ).toBe(false);
  });
});
