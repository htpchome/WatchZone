import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  normalizeCardConfig,
} from "../src/core/config";
import { CARD_TYPE } from "../src/core/constants";
import { toYamlCardConfig } from "../src/core/yaml-config";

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
        for (const takeover of ["off", "alerts", "detections", "both"]) {
          const config = normalizeCardConfig({
            preview_page: { live, highlight, takeover },
          });
          expect(
            normalizeCardConfig(toYamlCardConfig(config)).preview_page,
          ).toEqual({
            ...DEFAULT_PREVIEW_PAGE_CONFIG,
            live,
            highlight,
            takeover,
          });
        }
      }
    }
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

  it("round-trips the card-specific group opt-out independently of shared data", () => {
    const config = normalizeCardConfig({
      preview_page: { include_groups: false },
    });
    expect(toYamlCardConfig(config).preview_page).toEqual({
      include_groups: false,
    });
    expect(
      normalizeCardConfig(toYamlCardConfig(config)).preview_page.include_groups,
    ).toBe(false);
    expect(
      toYamlCardConfig(
        normalizeCardConfig({ preview_page: { include_groups: true } }),
      ).preview_page,
    ).toBeUndefined();
  });

  it.each([
    null,
    [],
    "alert",
    { live: "motion" },
    { live: "alerts" },
    { highlight: "alert" },
    { takeover: "detection" },
    { show_meta: "false" },
    { include_groups: "true" },
    { snapshot_interval: "10" },
    { snapshot_interval: 0 },
    { snapshot_interval: 15 },
  ])("rejects invalid Preview policy %j", (preview_page) => {
    expect(() => normalizeCardConfig({ preview_page })).toThrow("preview_page");
  });
});
