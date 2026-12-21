import { afterEach, expect, it, vi } from "vitest";

import {
  CAMERA_SOURCE_TAG,
  LIVE_STREAM_PICKER_TAG,
} from "../src/core/constants";
import type { CameraSourceComponent } from "../src/stage/components/camera-source/camera-source";
import { CameraSessionContext } from "../src/stage/camera-session-context";
import type { LiveStreamPicker } from "../src/ui/live-stream-picker";
import "../src/stage/components/camera-source/camera-source";

afterEach(() => document.body.replaceChildren());

it("binds the stream picker to the targeted module's active source", async () => {
  const context = new CameraSessionContext();
  const owner = {};
  const source = document.createElement(
    CAMERA_SOURCE_TAG,
  ) as CameraSourceComponent;
  source.cameraSession = context;
  source.targetModuleId = "main-camera";
  document.body.append(source);

  const selection = {
    scope: {},
    selected: "",
    load: vi.fn().mockResolvedValue([{ key: "main_sub", label: "Sub stream" }]),
    select: vi.fn().mockResolvedValue(undefined),
  };
  context.publishSource("main-camera", owner, {
    status: { label: "MSE", connecting: false },
    selection,
  });
  context.publishSource(
    "second-camera",
    {},
    {
      status: { label: "WebRTC", connecting: false },
    },
  );
  await source.updateComplete;

  const picker = source.renderRoot.querySelector<LiveStreamPicker>(
    LIVE_STREAM_PICKER_TAG,
  )!;
  await picker.updateComplete;
  picker.renderRoot.querySelector<HTMLButtonElement>(".trigger")!.click();
  await picker.updateComplete;
  await picker.updateComplete;
  const option = Array.from(
    picker.renderRoot.querySelectorAll<HTMLButtonElement>(".option"),
  ).find((button) => button.textContent?.trim() === "Sub stream");
  expect(option).toBeDefined();
  option!.click();
  expect(selection.select).toHaveBeenCalledWith("main_sub");

  context.publishSource("main-camera", owner, undefined);
  await source.updateComplete;
  expect(source.renderRoot.querySelector(LIVE_STREAM_PICKER_TAG)).toBeNull();
  expect(source.renderRoot.textContent).not.toContain("WebRTC");
});
