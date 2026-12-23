import { describe, expect, it } from "vitest";

import { createDefaultCameraConfig } from "../src/core/config";
import { MAX_CAMERAS } from "../src/core/constants";
import {
  additionalCameraSelectionIssue,
  canCommitCameraDraft,
  createGroupedSecondaryCamera,
  isCameraDraftValid,
} from "../src/editor/camera-draft-policy";

const cameraName = (entityId: string): string =>
  entityId.replace(/^camera\./, "");

describe("camera draft policy", () => {
  it("classifies invalid additional-camera selections", () => {
    const main = {
      ...createDefaultCameraConfig("camera.front"),
      additional_camera: {
        entity_id: "camera.front",
        layout: "side_by_side" as const,
      },
    };
    expect(additionalCameraSelectionIssue(main, [])).toBe("same_as_main");

    const configured = createDefaultCameraConfig("camera.side");
    expect(
      additionalCameraSelectionIssue(
        {
          ...main,
          additional_camera: {
            entity_id: configured.entity_id,
            layout: "side_by_side",
          },
        },
        [configured],
      ),
    ).toBe("already_configured");

    const fullCameraList = Array.from({ length: MAX_CAMERAS }, (_, index) =>
      createDefaultCameraConfig(`camera.${index}`),
    );
    expect(
      additionalCameraSelectionIssue(
        {
          ...main,
          additional_camera: {
            entity_id: "camera.new",
            layout: "side_by_side",
          },
        },
        fullCameraList,
      ),
    ).toBe("limit_reached");
  });

  it("allows the existing secondary camera while editing its group", () => {
    const secondary = createDefaultCameraConfig("camera.side");
    const main = {
      ...createDefaultCameraConfig("camera.front"),
      additional_camera: {
        entity_id: secondary.entity_id,
        layout: "side_by_side" as const,
      },
      group_name: "Entry",
    };

    expect(
      additionalCameraSelectionIssue(
        main,
        [main, secondary],
        secondary.entity_id,
      ),
    ).toBeUndefined();
  });

  it("validates group identity independently of rendering", () => {
    const secondary = {
      ...createDefaultCameraConfig("camera.side"),
      title: "Side",
    };
    const main = {
      ...createDefaultCameraConfig("camera.front"),
      title: "Front",
      additional_camera: {
        entity_id: secondary.entity_id,
        layout: "stacked" as const,
      },
      group_name: "Entry",
    };
    const context = {
      cameraName,
      cameras: [] as const,
      draft: main,
      secondaryDraft: secondary,
    };

    expect(isCameraDraftValid(context)).toBe(true);
    expect(
      isCameraDraftValid({
        ...context,
        draft: { ...main, group_name: "Side" },
      }),
    ).toBe(false);
    expect(
      isCameraDraftValid({
        ...context,
        secondaryDraft: createDefaultCameraConfig("camera.other"),
      }),
    ).toBe(false);
  });

  it("distinguishes unchanged and changed camera drafts", () => {
    const baseline = createDefaultCameraConfig("camera.front");
    const common = {
      baseline,
      cameraName,
      cameras: [baseline],
      editingCameraIndex: 0,
    };

    expect(canCommitCameraDraft({ ...common, draft: { ...baseline } })).toBe(
      false,
    );
    expect(
      canCommitCameraDraft({
        ...common,
        draft: { ...baseline, lights: [{ entity_id: "light.porch" }] },
      }),
    ).toBe(true);
  });

  it("inherits fallback and audio preferences for a grouped secondary", () => {
    const main = {
      ...createDefaultCameraConfig("camera.front"),
      connection: "frigate_go2rtc" as const,
      frigate_fallback: "hls" as const,
      low_latency_hls: true,
      start_live_unmuted_pc_tablet: true,
      start_live_unmuted_phone: true,
    };

    expect(createGroupedSecondaryCamera(main, "camera.side")).toMatchObject({
      connection: "home_assistant",
      entity_id: "camera.side",
      frigate_fallback: "hls",
      low_latency_hls: true,
      start_live_unmuted_pc_tablet: true,
      start_live_unmuted_phone: true,
    });
  });
});
