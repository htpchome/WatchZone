import { describe, expect, it } from "vitest";
import {
  DEFAULT_CAMERA_ONLY_CONFIG,
  normalizeCardConfig,
} from "../src/core/config";
import { toYamlCardConfig } from "../src/core/yaml-config";

describe("Camera Only settings", () => {
  it("has independent defaults and omits the default group from YAML", () => {
    for (const stage_type of ["full", "camera_only", "minimal_camera_only"]) {
      const config = normalizeCardConfig({ stage_type });
      expect(config.camera_only).toEqual(DEFAULT_CAMERA_ONLY_CONFIG);
      expect(toYamlCardConfig(config)).not.toHaveProperty("camera_only");
    }
  });
  it("round-trips every choice without clearing hidden highlight preferences", () => {
    for (const activity_carousel of ["none", "overlay", "outside"]) {
      for (const recent_alerts of ["none", "active", "all"]) {
        for (const recent_alert_highlight of ["alerts", "detections", "both"]) {
          const camera_only = {
            activity_carousel,
            recent_alerts,
            recent_alert_highlight,
            recent_activity: "both",
          };
          const config = normalizeCardConfig({
            stage_type: "camera_only",
            camera_only,
          });
          expect(
            normalizeCardConfig(toYamlCardConfig(config)).camera_only,
          ).toEqual(camera_only);
          expect(
            normalizeCardConfig({ ...config, stage_type: "full" }).camera_only,
          ).toEqual(camera_only);
        }
      }
    }
  });
  it("compacts individual defaults and removes the group after reverting", () => {
    const outside = normalizeCardConfig({
      camera_only: { activity_carousel: "outside" },
    });
    expect(toYamlCardConfig(outside).camera_only).toEqual({
      activity_carousel: "outside",
    });
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          ...outside,
          camera_only: DEFAULT_CAMERA_ONLY_CONFIG,
        }),
      ),
    ).not.toHaveProperty("camera_only");
  });
  it.each([
    null,
    [],
    true,
    "overlay",
    { activity_carousel: "side" },
    { activity_carousel: null },
    { recent_alerts: "alerts" },
    { recent_alerts: false },
    { recent_alert_highlight: "video" },
    { recent_alert_highlight: 0 },
  ])("rejects invalid camera_only policy %j", (camera_only) => {
    expect(() => normalizeCardConfig({ camera_only })).toThrow("camera_only");
  });
});

describe("independent Review display settings", () => {
  it("normalizes and persists each policy independently, omitting Both defaults", () => {
    for (const review_display of ["alerts", "detections", "both"] as const)
      for (const recent_activity of ["alerts", "detections", "both"] as const) {
        const config = normalizeCardConfig({
          review_display,
          camera_only: { recent_activity },
        });
        const saved = toYamlCardConfig(config);
        expect(saved.review_display).toBe(
          review_display === "both" ? undefined : review_display,
        );
        const reopened = normalizeCardConfig(saved);
        expect(reopened.review_display).toBe(review_display);
        expect(reopened.camera_only.recent_activity).toBe(recent_activity);
        expect(reopened.camera_only.recent_alert_highlight).toBe("both");
      }
  });
  it("rejects invalid classifications and drops the retired automatic-preview choice", () => {
    expect(() => normalizeCardConfig({ review_display: "off" })).toThrow(
      "review_display",
    );
    expect(() =>
      normalizeCardConfig({ camera_only: { recent_activity: "off" } }),
    ).toThrow("recent_activity");
    const saved = toYamlCardConfig(
      normalizeCardConfig({
        camera_only: { recent_alert_thumbnails: "timelapse" },
      }),
    );
    expect(saved).not.toHaveProperty("camera_only");
  });
});
