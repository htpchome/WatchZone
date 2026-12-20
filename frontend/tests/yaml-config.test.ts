import { describe, expect, it } from "vitest";

import { normalizeCardConfig } from "../src/core/config";
import { CARD_TYPE, DEFAULT_CARD_TITLE } from "../src/core/constants";
import { toYamlCardConfig } from "../src/core/yaml-config";

describe("CameraOptics YAML configuration manager", () => {
  it("omits the All Cameras ribbon default and preserves Active Camera", () => {
    const defaults = normalizeCardConfig({});
    expect(toYamlCardConfig(defaults)).not.toHaveProperty("latest_ribbon_data");
    const active = toYamlCardConfig(
      normalizeCardConfig({ latest_ribbon_data: "active_camera" }),
    );
    expect(active.latest_ribbon_data).toBe("active_camera");
    expect(normalizeCardConfig(active).latest_ribbon_data).toBe(
      "active_camera",
    );
  });

  it("omits focused ribbon thumbnails by default and preserves Standard", () => {
    expect(toYamlCardConfig(normalizeCardConfig({}))).not.toHaveProperty(
      "latest_ribbon_bounding_boxes",
    );
    const standard = toYamlCardConfig(
      normalizeCardConfig({ latest_ribbon_bounding_boxes: false }),
    );
    expect(normalizeCardConfig(standard).latest_ribbon_bounding_boxes).toBe(
      false,
    );
  });
  it("round-trips Left and omits the default Right overlay button position", () => {
    const key = "live_media_player_overlay_buttons_position";
    expect(normalizeCardConfig({})[key]).toBe("right");
    expect(
      toYamlCardConfig(normalizeCardConfig({ [key]: "right" })),
    ).not.toHaveProperty(key);
    const yaml = toYamlCardConfig(normalizeCardConfig({ [key]: "left" }));
    expect(yaml[key]).toBe("left");
    expect(normalizeCardConfig(yaml)[key]).toBe("left");
    expect(() => normalizeCardConfig({ [key]: "center" })).toThrow(key);
  });

  it("keeps the Camera Only carousel default implicit and round-trips alternate presentations", () => {
    const defaults = normalizeCardConfig({ stage_type: "camera_only" });
    expect(defaults.camera_only_carousel).toBe("overlay");
    expect(toYamlCardConfig(defaults)).not.toHaveProperty(
      "camera_only_carousel",
    );
    for (const mode of ["none", "side_drawer", "bottom_drawer"]) {
      const yaml = toYamlCardConfig(
        normalizeCardConfig({ ...defaults, camera_only_carousel: mode }),
      );
      expect(normalizeCardConfig(yaml).camera_only_carousel).toBe(mode);
    }
    expect(() =>
      normalizeCardConfig({ camera_only_carousel: "outside" }),
    ).toThrow(/camera_only_carousel/);
  });

  it("round-trips Review display preferences and omits Both", () => {
    const defaults = normalizeCardConfig({});
    expect(defaults.review_display).toBe("both");
    expect(toYamlCardConfig(defaults)).not.toHaveProperty("review_display");
    for (const preference of ["alerts", "detections"]) {
      const yaml = toYamlCardConfig(
        normalizeCardConfig({ review_display: preference }),
      );
      expect(yaml.review_display).toBe(preference);
      expect(normalizeCardConfig(yaml).review_display).toBe(preference);
    }
    expect(() => normalizeCardConfig({ review_display: "off" })).toThrow(
      /review_display/,
    );
  });

  it("omits the default Medium ribbon size and round-trips Small and Large", () => {
    const key = "latest_ribbon_size";
    expect(
      toYamlCardConfig(normalizeCardConfig({ [key]: "medium" })),
    ).not.toHaveProperty(key);
    for (const size of ["small", "large"]) {
      const yaml = toYamlCardConfig(normalizeCardConfig({ [key]: size }));
      expect(yaml[key]).toBe(size);
      expect(normalizeCardConfig(yaml)[key]).toBe(size);
    }
    expect(() => normalizeCardConfig({ [key]: "normal" })).toThrow(key);
  });

  it("omits Minimal Camera playback defaults and preserves chosen policies", () => {
    const defaults = toYamlCardConfig(normalizeCardConfig({}));
    expect(defaults).not.toHaveProperty("minimal_camera_live");
    expect(defaults).not.toHaveProperty("minimal_camera_snapshot_interval");
    const yaml = toYamlCardConfig(
      normalizeCardConfig({
        minimal_camera_live: "both",
        minimal_camera_snapshot_interval: 30,
      }),
    );
    expect(yaml).toMatchObject({
      minimal_camera_live: "both",
      minimal_camera_snapshot_interval: 30,
    });
    expect(normalizeCardConfig(yaml)).toEqual(
      normalizeCardConfig({
        minimal_camera_live: "both",
        minimal_camera_snapshot_interval: 30,
      }),
    );
  });

  it("persists a Frigate live-only stream selection", () => {
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          type: CARD_TYPE,
          cameras: [
            {
              entity_id: "camera.front",
              connection: "frigate_go2rtc",
              frigate_stream: "front_sub",
            },
          ],
        }),
      ).cameras,
    ).toEqual([
      {
        entity_id: "camera.front",
        connection: "frigate_go2rtc",
        frigate_stream: "front_sub",
      },
    ]);
  });
  it("omits known defaults", () => {
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          type: CARD_TYPE,
          title: DEFAULT_CARD_TITLE,
        }),
      ),
    ).toEqual({ type: CARD_TYPE });
  });

  it("persists only a non-default recorded media player type", () => {
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          recorded_media_player_type: "bottom_drawer",
          type: CARD_TYPE,
        }),
      ),
    ).toEqual({
      recorded_media_player_type: "bottom_drawer",
      type: CARD_TYPE,
    });
  });

  it("persists only the theme video-background opt-in", () => {
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          type: CARD_TYPE,
          use_theme_video_background: true,
        }),
      ),
    ).toEqual({
      type: CARD_TYPE,
      use_theme_video_background: true,
    });
  });

  it("persists the stage gate while omitting that type's default lineup", () => {
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          stage_type: "camera_only",
          type: CARD_TYPE,
        }),
      ),
    ).toEqual({ stage_type: "camera_only", type: CARD_TYPE });
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          stage_flow: {
            default: ["standard-camera-stage", "future-camera-stage"],
            phone: ["standard-camera-stage"],
          },
          stage_type: "camera_only",
          type: CARD_TYPE,
        }),
      ),
    ).toEqual({ stage_type: "camera_only", type: CARD_TYPE });
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          stage_type: "minimal_camera_only",
          type: CARD_TYPE,
        }),
      ),
    ).toEqual({ stage_type: "minimal_camera_only", type: CARD_TYPE });
  });

  it("persists only non-default device height modes", () => {
    const defaults = { type: CARD_TYPE };
    expect(toYamlCardConfig(normalizeCardConfig(defaults))).toEqual(defaults);

    const overrides = {
      ...defaults,
      card_height_mode: "auto",
      card_height_mode_phone: "auto",
    };
    const yaml = toYamlCardConfig(normalizeCardConfig(overrides));
    expect(yaml).toEqual(overrides);
    expect(normalizeCardConfig(yaml)).toMatchObject(overrides);
  });

  it("persists only non-default physical-phone appearance", () => {
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          camera_bar_rounded_corners_phone: false,
          camera_bar_shadows_phone: false,
          camera_rounded_corners_phone: true,
          camera_shadows_phone: true,
          edge_to_edge_phone: false,
          event_rounded_corners_phone: false,
          event_shadows_phone: false,
          outer_padding_phone: true,
          outer_shadows_phone: true,
          rounded_outer_corners_phone: true,
          type: CARD_TYPE,
        }),
      ),
    ).toEqual({
      camera_bar_rounded_corners_phone: false,
      camera_bar_shadows_phone: false,
      camera_rounded_corners_phone: true,
      camera_shadows_phone: true,
      edge_to_edge_phone: false,
      event_rounded_corners_phone: false,
      event_shadows_phone: false,
      outer_padding_phone: true,
      outer_shadows_phone: true,
      rounded_outer_corners_phone: true,
      type: CARD_TYPE,
    });
  });

  it("keeps non-default values and unknown HA configuration", () => {
    expect(
      toYamlCardConfig(
        normalizeCardConfig({
          type: CARD_TYPE,
          title: "Front",
          camera_bar_rounded_corners: false,
          camera_bar_shadows: false,
          camera_rounded_corners: false,
          camera_shadows: false,
          camera_switcher_overlay: true,
          display_event_type_badges: false,
          display_object_badges: false,
          display_zone: false,
          edge_to_edge_phone: false,
          event_history_days: 12,
          event_shadows: false,
          alert_detection_takeover: "alerts",
          alert_detection_highlight: "off",
          alert_detection_thumbnail_outline: "alerts",
          minimal_camera_show_fullscreen_button: false,
          minimal_camera_show_mute_button: false,
          minimal_camera_show_pip_button: false,
          minimal_camera_show_source_label: false,
          minimal_camera_show_snapshot_button: false,
          start_alert_takeover_on: true,
          view_timelapse_on_thumbnail_hover: false,
          cameras: [
            {
              connection: "frigate_go2rtc",
              entity_id: "camera.front",
              frigate_fallback: "hls",
              lights: [
                { entity_id: "light.porch", icon: "mdi:coach-lamp" },
                { entity_id: "light.driveway" },
              ],
              low_latency_hls: false,
              ptz_enabled: true,
              start_live_unmuted_pc_tablet: true,
              start_live_unmuted_phone: true,
              title: "Front Door",
              two_way_talk_enabled: true,
            },
          ],
          rounded_outer_corners: false,
          outer_shadows: false,
          outer_padding: false,
          ptz_overlay_control: "side_drawer",
          slide_transition: "fade",
          slide_advance_time: 20,
          mobile_data_saving: true,
          grid_options: { columns: 8 },
        }),
      ),
    ).toEqual({
      type: CARD_TYPE,
      title: "Front",
      camera_bar_rounded_corners: false,
      camera_bar_shadows: false,
      camera_rounded_corners: false,
      camera_shadows: false,
      camera_switcher_overlay: true,
      display_event_type_badges: false,
      display_object_badges: false,
      display_zone: false,
      edge_to_edge_phone: false,
      event_history_days: 12,
      event_shadows: false,
      alert_detection_takeover: "alerts",
      alert_detection_highlight: "off",
      alert_detection_thumbnail_outline: "alerts",
      minimal_camera_show_fullscreen_button: false,
      minimal_camera_show_mute_button: false,
      minimal_camera_show_pip_button: false,
      minimal_camera_show_source_label: false,
      minimal_camera_show_snapshot_button: false,
      start_alert_takeover_on: true,
      view_timelapse_on_thumbnail_hover: false,
      cameras: [
        {
          connection: "frigate_go2rtc",
          entity_id: "camera.front",
          frigate_fallback: "hls",
          lights: [
            { entity_id: "light.porch", icon: "mdi:coach-lamp" },
            { entity_id: "light.driveway" },
          ],
          low_latency_hls: false,
          ptz_enabled: true,
          start_live_unmuted_pc_tablet: true,
          start_live_unmuted_phone: true,
          title: "Front Door",
          two_way_talk_enabled: true,
        },
      ],
      rounded_outer_corners: false,
      outer_shadows: false,
      outer_padding: false,
      ptz_overlay_control: "side_drawer",
      slide_transition: "fade",
      slide_advance_time: 20,
      mobile_data_saving: true,
      grid_options: { columns: 8 },
    });
  });
});

describe("camera PTZ rotation", () => {
  it("omits zero and round-trips all non-default rotations", () => {
    for (const rotation of [0, 90, 180, 270]) {
      const config = normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            ptz_enabled: true,
            ptz_rotation: rotation,
          },
        ],
      });
      const yaml = toYamlCardConfig(config);
      expect(normalizeCardConfig(yaml)).toEqual(config);
      const camera = (yaml.cameras as Record<string, unknown>[])[0]!;
      if (rotation) expect(camera.ptz_rotation).toBe(rotation);
      else expect(camera).not.toHaveProperty("ptz_rotation");
    }
  });
  it.each([-90, 45, 360, "90", null, true])(
    "rejects unsupported rotation %s",
    (rotation) => {
      expect(() =>
        normalizeCardConfig({
          cameras: [{ entity_id: "camera.front", ptz_rotation: rotation }],
        }),
      ).toThrow("ptz_rotation");
    },
  );
});
