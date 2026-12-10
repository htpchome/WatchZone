import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  normalizeCardConfig,
} from "../src/core/config";
import { CARD_TYPE } from "../src/core/constants";
import { toYamlCardConfig } from "../src/core/yaml-config";
import { activeDeviceAppearanceConfig } from "../src/features/card-layout";

describe("Preview Page configuration", () => {
  it("normalizes defaults and keeps Preview policy independent of the main camera", () => {
    const config = normalizeCardConfig({
      alert_detection_highlight: "off",
      alert_detection_takeover: "both",
    });
    expect(config.preview_page).toEqual(DEFAULT_PREVIEW_PAGE_CONFIG);
    expect(toYamlCardConfig(normalizeCardConfig({}))).toEqual({
      type: CARD_TYPE,
    });
  });

  it("keeps Preview after the default landing page and rejects Preview-only flows", () => {
    expect(
      normalizeCardConfig({
        stage_flow: {
          default: ["default-preview-stage", "default-stage"],
          phone: ["default-preview-stage", "default-mobile-stage"],
        },
      }).stage_flow,
    ).toEqual({
      default: ["default-stage", "default-preview-stage"],
      phone: ["default-mobile-stage", "default-preview-stage"],
    });
    expect(() =>
      normalizeCardConfig({
        stage_flow: {
          default: ["default-preview-stage"],
          phone: ["default-mobile-stage"],
        },
      }),
    ).toThrow("Preview requires the default Full Stage landing page");
  });

  it("round-trips every live, highlight and takeover mode", () => {
    for (const live of ["detection", "alert", "both", "always"]) {
      for (const highlight of ["off", "alerts", "detections", "both"]) {
        for (const takeover of ["alerts", "detections", "both"]) {
          for (const start_alert_takeover_on of [false, true]) {
            const config = normalizeCardConfig({
              preview_page: {
                live,
                highlight,
                takeover,
                start_alert_takeover_on,
              },
            });
            expect(
              normalizeCardConfig(toYamlCardConfig(config)).preview_page,
            ).toEqual({
              ...DEFAULT_PREVIEW_PAGE_CONFIG,
              live,
              highlight,
              takeover,
              start_alert_takeover_on,
            });
          }
        }
      }
    }
  });

  it("migrates legacy takeover modes without changing whether Preview starts enabled", () => {
    for (const takeover of ["off", "alerts", "detections", "both"]) {
      const config = normalizeCardConfig({ preview_page: { takeover } });
      expect(config.preview_page).toMatchObject({
        takeover: takeover === "off" ? "both" : takeover,
        start_alert_takeover_on: takeover !== "off",
      });
      expect(
        normalizeCardConfig(toYamlCardConfig(config)).preview_page,
      ).toEqual(config.preview_page);
    }
    const stopped = normalizeCardConfig({
      preview_page: { takeover: "alerts", start_alert_takeover_on: false },
    });
    expect(toYamlCardConfig(stopped).preview_page).toEqual({
      takeover: "alerts",
      start_alert_takeover_on: false,
    });
  });

  it("keeps explicit false metadata and each snapshot frequency through Save/reopen", () => {
    for (const snapshot_interval of [5, 10, 30, 60]) {
      const config = normalizeCardConfig({
        preview_page: { show_meta: false, snapshot_interval },
      });
      const yaml = toYamlCardConfig(config);
      expect(yaml.preview_page).toMatchObject({ show_meta: false });
      expect(normalizeCardConfig(yaml).preview_page).toEqual(
        config.preview_page,
      );
      const reverted = normalizeCardConfig({
        ...config,
        preview_page: {
          ...config.preview_page,
          show_meta: true,
          snapshot_interval: 10,
        },
      });
      expect(toYamlCardConfig(reverted).preview_page).toBeUndefined();
    }
  });

  it("migrates the retired boolean to an explicit group selection without saving the old field", () => {
    const config = normalizeCardConfig({
      preview_page: { include_groups: false },
    });
    expect(config.preview_page.camera_groups).toEqual([]);
    expect(config.preview_page).not.toHaveProperty("include_groups");
    expect(toYamlCardConfig(config).preview_page).toEqual({
      camera_groups: [],
    });
    expect(
      toYamlCardConfig(
        normalizeCardConfig({ preview_page: { include_groups: true } }),
      ).preview_page,
    ).toBeUndefined();
    expect(
      normalizeCardConfig({
        preview_page: {
          include_groups: false,
          camera_groups: ["custom:front"],
        },
      }).preview_page.camera_groups,
    ).toEqual(["custom:front"]);
  });

  it("preserves explicit, empty and missing group IDs while defaulting to every group", () => {
    expect(normalizeCardConfig({}).preview_page.camera_groups).toBeNull();
    for (const camera_groups of [
      [],
      ["custom:front"],
      ["provider:missing", "custom:front"],
    ]) {
      const config = normalizeCardConfig({ preview_page: { camera_groups } });
      expect(
        normalizeCardConfig(toYamlCardConfig(config)).preview_page
          .camera_groups,
      ).toEqual(camera_groups);
    }
    expect(
      toYamlCardConfig(
        normalizeCardConfig({ preview_page: { camera_groups: null } }),
      ).preview_page,
    ).toBeUndefined();
    const original = ["custom:front", "custom:front", "provider:missing"];
    expect(
      normalizeCardConfig({ preview_page: { camera_groups: original } })
        .preview_page.camera_groups,
    ).toEqual(["custom:front", "provider:missing"]);
    expect(original).toHaveLength(3);
  });

  it("defaults Preview corners and shadows on independently for both device classes", () => {
    const config = normalizeCardConfig({
      camera_rounded_corners: false,
      camera_shadows: false,
      camera_rounded_corners_phone: false,
      camera_shadows_phone: false,
    });
    expect(config).toMatchObject({
      preview_camera_rounded_corners: true,
      preview_camera_rounded_corners_phone: true,
      preview_camera_shadows: true,
      preview_camera_shadows_phone: true,
    });
    expect(activeDeviceAppearanceConfig(config, true)).toMatchObject({
      camera_rounded_corners: false,
      camera_shadows: false,
      preview_camera_rounded_corners: true,
      preview_camera_shadows: true,
    });
  });

  it("projects only the Preview phone choices and preserves the main camera choices", () => {
    const config = normalizeCardConfig({
      camera_rounded_corners: false,
      camera_shadows: true,
      camera_rounded_corners_phone: true,
      camera_shadows_phone: false,
      preview_camera_rounded_corners: true,
      preview_camera_shadows: false,
      preview_camera_rounded_corners_phone: false,
      preview_camera_shadows_phone: true,
    });
    expect(activeDeviceAppearanceConfig(config, false)).toBe(config);
    expect(activeDeviceAppearanceConfig(config, true)).toMatchObject({
      camera_rounded_corners: true,
      camera_shadows: false,
      preview_camera_rounded_corners: false,
      preview_camera_shadows: true,
    });
  });

  it.each([
    "preview_camera_rounded_corners",
    "preview_camera_rounded_corners_phone",
    "preview_camera_shadows",
    "preview_camera_shadows_phone",
  ] as const)(
    "serializes explicit false and omits restored default for %s",
    (key) => {
      const config = normalizeCardConfig({ [key]: false });
      const yaml = toYamlCardConfig(config);
      expect(yaml[key]).toBe(false);
      expect(normalizeCardConfig(yaml)[key]).toBe(false);
      expect(
        toYamlCardConfig(normalizeCardConfig({ ...config, [key]: true }))[key],
      ).toBeUndefined();
      expect(() => normalizeCardConfig({ [key]: "false" })).toThrow(
        `${key} must be a boolean`,
      );
    },
  );

  it.each([
    null,
    [],
    "alert",
    { live: "motion" },
    { live: "alerts" },
    { highlight: "alert" },
    { takeover: "detection" },
    { show_meta: "false" },
    { start_alert_takeover_on: "false" },
    { include_groups: "true" },
    { camera_groups: false },
    { camera_groups: "custom:front" },
    { camera_groups: ["Front"] },
    { camera_groups: [12] },
    { camera_groups: ["custom:front?auth=x"] },
    { snapshot_interval: "10" },
    { snapshot_interval: 0 },
    { snapshot_interval: 15 },
  ])("rejects invalid Preview policy %j", (preview_page) => {
    expect(() => normalizeCardConfig({ preview_page })).toThrow("preview_page");
  });
});
