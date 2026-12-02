import { afterEach, describe, expect, it, vi } from "vitest";

import { CAMERA_LIVE_CONTROL_EVENT } from "../src/core/constants";
import type {
  CameraLiveControlEventDetail,
  CameraLiveControls,
} from "../src/stage/camera-presentation/live-controls";
import type { VideoControlBar } from "../src/ui/video-controls/bar";
import "../src/stage/camera-presentation/live-controls";
import "../src/ui/video-controls/bar";

afterEach(() => document.body.replaceChildren());

describe("video control bar", () => {
  it("keeps layout ownership separate from slotted controls", async () => {
    const bar = document.createElement(
      "wzc-video-control-bar",
    ) as VideoControlBar;
    bar.label = "Video controls";
    bar.visible = true;
    const leading = document.createElement("button");
    leading.slot = "leading";
    const center = document.createElement("button");
    center.slot = "center";
    const trailing = document.createElement("button");
    trailing.slot = "trailing";
    bar.append(leading, center, trailing);
    document.body.append(bar);
    await bar.updateComplete;

    expect(
      bar.shadowRoot
        ?.querySelector("[role=toolbar]")
        ?.getAttribute("aria-label"),
    ).toBe("Video controls");
    expect(bar.shadowRoot?.querySelector("slot[name=leading]")).not.toBeNull();
    expect(bar.shadowRoot?.querySelector("slot[name=center]")).not.toBeNull();
    expect(bar.shadowRoot?.querySelector("slot[name=trailing]")).not.toBeNull();
    expect([...bar.children].map(({ slot }) => slot)).toEqual([
      "leading",
      "center",
      "trailing",
    ]);
  });

  it("maps the live action set onto three leading, one center, and four trailing cells", async () => {
    const controls = document.createElement(
      "wzc-camera-live-controls",
    ) as CameraLiveControls;
    controls.visible = true;
    document.body.append(controls);
    await controls.updateComplete;

    const buttons = [
      ...(controls.shadowRoot?.querySelectorAll<HTMLButtonElement>("button") ??
        []),
    ];
    expect(buttons).toHaveLength(8);
    expect(buttons.map(({ slot }) => slot)).toEqual([
      "leading",
      "leading",
      "leading",
      "center",
      "trailing",
      "trailing",
      "trailing",
      "trailing",
    ]);

    const received = vi.fn<(detail: CameraLiveControlEventDetail) => void>();
    controls.addEventListener(CAMERA_LIVE_CONTROL_EVENT, (event) =>
      received((event as CustomEvent<CameraLiveControlEventDetail>).detail),
    );
    buttons[3]?.click();
    expect(received).toHaveBeenCalledWith({ action: "two_way_talk" });
  });

  it("accepts a different ordered live layout without changing the bar", async () => {
    const controls = document.createElement(
      "wzc-camera-live-controls",
    ) as CameraLiveControls;
    controls.layout = {
      leading: ["snapshot"],
      center: "volume",
      trailing: ["more", "ptz"],
    };
    document.body.append(controls);
    await controls.updateComplete;

    const buttons = [
      ...(controls.shadowRoot?.querySelectorAll<HTMLButtonElement>("button") ??
        []),
    ];
    expect(buttons.map(({ dataset }) => dataset.action)).toEqual([
      "snapshot",
      "volume",
      "more",
      "ptz",
    ]);
    expect(buttons.map(({ slot }) => slot)).toEqual([
      "leading",
      "center",
      "trailing",
      "trailing",
    ]);
  });
});
