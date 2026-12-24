import { describe, expect, it } from "vitest";

import {
  activeCardHeightMode,
  activeRecordedMediaPlayerType,
  normalizeCardConfig,
} from "../src/core/config";
import { activeDeviceAppearanceConfig } from "../src/features/card-layout";
import {
  CARD_TYPE,
  MAX_CARD_TITLE_LENGTH,
  MAX_CAMERAS,
  MAX_LIGHTS_PER_CAMERA,
} from "../src/core/constants";

describe("CameraOptics card configuration", () => {
  it("validates Minimal Camera live and snapshot settings independently of Preview", () => {
    const config = normalizeCardConfig({
      minimal_camera_live: "detection",
      minimal_camera_snapshot_interval: 5,
    });
    expect(config.minimal_camera_live).toBe("detection");
    expect(config.minimal_camera_snapshot_interval).toBe(5);
    expect(config.preview_page.live).toBe("alert");
    for (const value of ["off", null, 3, {}])
      expect(() => normalizeCardConfig({ minimal_camera_live: value })).toThrow(
        "minimal_camera_live",
      );
    for (const value of [1, 2, 20, "5", null])
      expect(() =>
        normalizeCardConfig({ minimal_camera_snapshot_interval: value }),
      ).toThrow("minimal_camera_snapshot_interval");
  });

  it("sanitizes and bounds the card title", () => {
    const title = `  Front\u0000\n  Door   ${"x".repeat(80)}`;
    const normalized = normalizeCardConfig({ title }).title;
    expect(normalized).toBe(`Front Door ${"x".repeat(53)}`);
    expect(Array.from(normalized)).toHaveLength(MAX_CARD_TITLE_LENGTH);
  });

  it("defaults card appearance and starts with no cameras", () => {
    expect(normalizeCardConfig({ type: CARD_TYPE, title: "Camera" })).toEqual({
      type: CARD_TYPE,
      title: "Camera",
      camera_bar_rounded_corners: true,
      camera_bar_rounded_corners_phone: true,
      camera_bar_shadows: true,
      camera_bar_shadows_phone: true,
      camera_rounded_corners: true,
      camera_rounded_corners_phone: false,
      camera_shadows: true,
      camera_shadows_phone: false,
      preview_camera_rounded_corners: true,
      preview_camera_rounded_corners_phone: true,
      preview_camera_shadows: true,
      preview_camera_shadows_phone: true,
      camera_switcher_overlay: false,
      camera_switcher_style: "full",
      card_height_mode: "fit_viewport",
      card_height_mode_phone: "fit_viewport",
      display_event_type_badges: true,
      display_object_badges: true,
      display_zone: true,
      edge_to_edge_phone: true,
      event_history_days: 5,
      event_rounded_corners: true,
      event_rounded_corners_phone: true,
      event_shadows: true,
      event_shadows_phone: true,
      alert_detection_highlight: "both",
      review_display: "both",
      alert_detection_thumbnail_outline: "both",
      alert_detection_takeover: "both",
      minimal_camera_menu_position: "top_left",
      minimal_camera_live: "always",
      minimal_camera_snapshot_interval: 10,
      minimal_camera_show_fullscreen_button: true,
      minimal_camera_show_mute_button: true,
      minimal_camera_show_pip_button: true,
      minimal_camera_show_source_label: true,
      minimal_camera_show_snapshot_button: true,
      preview_page: {
        camera_groups: null,
        grid_columns: 4,
        grid_columns_phone: 2,
        live: "alert",
        show_meta: true,
        snapshot_interval: 10,
      },
      live_media_player_overlay_buttons_position: "right",
      live_snapshot_interval: 10,
      ptz_overlay_control: "overlay",
      camera_only_carousel: "overlay",
      latest_ribbon_position: "none",
      latest_ribbon_data: "all_cameras",
      latest_ribbon_bounding_boxes: true,
      latest_ribbon_size: "medium",
      recorded_media_player_type: "draggable",
      slide_advance_time: 10,
      slide_transition: "slide",
      start_alert_takeover_on: false,
      use_theme_video_background: false,
      stage_flow: {
        default: ["default-stage", "default-preview-stage"],
        phone: ["default-mobile-stage", "default-preview-stage"],
      },
      stage_type: "full",
      tap_action: { action: "more-info" },
      hold_action: { action: "none" },
      double_tap_action: { action: "none" },
      view_timelapse_on_thumbnail_hover: true,
      rounded_outer_corners: true,
      rounded_outer_corners_phone: false,
      outer_shadows: true,
      outer_shadows_phone: false,
      outer_padding: true,
      outer_padding_phone: false,
      mobile_data_saving: false,
      cameras: [],
    });
  });

  it("defaults video backgrounds to fixed dark and validates theme opt-in", () => {
    expect(normalizeCardConfig({}).use_theme_video_background).toBe(false);
    expect(
      normalizeCardConfig({ use_theme_video_background: true })
        .use_theme_video_background,
    ).toBe(true);
    expect(() =>
      normalizeCardConfig({ use_theme_video_background: "true" }),
    ).toThrow("use_theme_video_background must be a boolean");
  });

  it("normalizes independent standard and phone height modes", () => {
    expect(
      normalizeCardConfig({
        card_height_mode: "fit_viewport",
        card_height_mode_phone: "fill_container",
      }),
    ).toMatchObject({
      card_height_mode: "fit_viewport",
      card_height_mode_phone: "fill_container",
    });
    expect(() => normalizeCardConfig({ card_height_mode: "fixed" })).toThrow(
      "card_height_mode must be auto, fit_viewport, or fill_container",
    );
    expect(() =>
      normalizeCardConfig({ card_height_mode_phone: "viewport" }),
    ).toThrow(
      "card_height_mode_phone must be auto, fit_viewport, or fill_container",
    );
  });

  it("discards the removed Companion rotate preference", () => {
    expect(
      normalizeCardConfig({
        companion_rotate_action: "fullscreen_live_video",
      }),
    ).not.toHaveProperty("companion_rotate_action");
  });

  it("normalizes the recorded media player type", () => {
    expect(normalizeCardConfig({}).recorded_media_player_type).toBe(
      "draggable",
    );
    expect(
      normalizeCardConfig({ recorded_media_player_type: "bottom_drawer" })
        .recorded_media_player_type,
    ).toBe("bottom_drawer");
    expect(() =>
      normalizeCardConfig({ recorded_media_player_type: "future" }),
    ).toThrow(
      "recorded_media_player_type must be draggable, bottom_drawer, or video_overlay",
    );
  });

  it("allows Video Overlay in Full and Camera Only and preserves the phone drawer policy", () => {
    for (const stage_type of [
      "full",
      "minimal_camera_only",
      "camera_only",
    ] as const) {
      const config = normalizeCardConfig({
        stage_type,
        recorded_media_player_type: "video_overlay",
      });
      expect(config.recorded_media_player_type).toBe(
        stage_type === "minimal_camera_only" ? "draggable" : "video_overlay",
      );
      expect(activeRecordedMediaPlayerType(config, true)).toBe("bottom_drawer");
    }
  });

  it("always selects the bottom drawer on a physical phone", () => {
    const draggable = normalizeCardConfig({
      recorded_media_player_type: "draggable",
    });
    expect(activeRecordedMediaPlayerType(draggable, false)).toBe("draggable");
    expect(activeRecordedMediaPlayerType(draggable, true)).toBe(
      "bottom_drawer",
    );
  });

  it("selects physical-phone appearance independently from card width", () => {
    const config = normalizeCardConfig({
      camera_bar_shadows: false,
      camera_bar_shadows_phone: true,
      camera_rounded_corners: true,
      camera_rounded_corners_phone: false,
      event_rounded_corners: false,
      event_rounded_corners_phone: true,
      event_shadows: true,
      event_shadows_phone: false,
      outer_padding: true,
      outer_padding_phone: false,
      rounded_outer_corners: true,
      rounded_outer_corners_phone: false,
    });

    expect(activeDeviceAppearanceConfig(config, false)).toBe(config);
    expect(activeDeviceAppearanceConfig(config, true)).toMatchObject({
      camera_bar_shadows: true,
      camera_rounded_corners: false,
      event_rounded_corners: true,
      event_shadows: false,
      outer_padding: false,
      rounded_outer_corners: false,
    });
  });

  it("selects height mode by physical phone class and leaves camera-only stages natural", () => {
    const config = normalizeCardConfig({
      card_height_mode: "fit_viewport",
      card_height_mode_phone: "fill_container",
    });
    expect(activeCardHeightMode(config, false)).toBe("fit_viewport");
    expect(activeCardHeightMode(config, true)).toBe("fill_container");
    expect(
      activeCardHeightMode(
        normalizeCardConfig({
          card_height_mode: "fill_container",
          stage_type: "camera_only",
        }),
        false,
      ),
    ).toBe("auto");
  });

  it("normalizes stage type as the gatekeeper for standard and mobile flows", () => {
    expect(
      normalizeCardConfig({
        stage_flow: {
          default: ["default-stage"],
          phone: ["default-stage"],
        },
      }).stage_flow,
    ).toEqual({
      default: ["default-stage", "default-preview-stage"],
      phone: ["default-mobile-stage", "default-preview-stage"],
    });
    expect(normalizeCardConfig({ stage_type: "camera_only" })).toMatchObject({
      stage_flow: {
        default: ["standard-camera-stage"],
        phone: ["standard-camera-stage"],
      },
      stage_type: "camera_only",
    });
    expect(
      normalizeCardConfig({
        stage_flow: {
          default: ["standard-camera-stage", "future-camera-stage"],
          phone: ["future-camera-stage", "standard-camera-stage"],
        },
        stage_type: "camera_only",
      }).stage_flow,
    ).toEqual({
      default: ["standard-camera-stage"],
      phone: ["standard-camera-stage"],
    });
    expect(
      normalizeCardConfig({
        stage_flow: {
          default: ["default-stage"],
          phone: ["standard-camera-stage"],
        },
        stage_type: "minimal_camera_only",
      }),
    ).toMatchObject({
      stage_flow: {
        default: ["minimal-camera-stage"],
        phone: ["minimal-camera-stage"],
      },
      stage_type: "minimal_camera_only",
    });
    expect(() => normalizeCardConfig({ stage_type: "wide" })).toThrow(
      "stage_type must be full, camera_only, or minimal_camera_only",
    );
    expect(() =>
      normalizeCardConfig({ stage_flow: { default: [], phone: [] } }),
    ).toThrow("default stage flow must not be empty");
  });

  it("defaults PTZ to a closed overlay and validates supported presentations", () => {
    expect(normalizeCardConfig({}).ptz_overlay_control).toBe("overlay");
    expect(
      normalizeCardConfig({ ptz_overlay_control: "side_drawer" })
        .ptz_overlay_control,
    ).toBe("side_drawer");
    expect(
      normalizeCardConfig({ ptz_overlay_control: "none" }).ptz_overlay_control,
    ).toBe("none");
    expect(() =>
      normalizeCardConfig({ ptz_overlay_control: "open_in_drawer" }),
    ).toThrow("ptz_overlay_control must be none, overlay, or side_drawer");
  });

  it.each(["start_open", "start_closed"])(
    "normalizes retired PTZ %s to Overlay",
    (value) => {
      expect(
        normalizeCardConfig({ ptz_overlay_control: value }).ptz_overlay_control,
      ).toBe("overlay");
    },
  );

  it("defaults carousel transitions to slide and validates supported effects", () => {
    expect(normalizeCardConfig({}).slide_transition).toBe("slide");
    expect(
      normalizeCardConfig({ slide_transition: "none" }).slide_transition,
    ).toBe("none");
    expect(
      normalizeCardConfig({ slide_transition: "fade" }).slide_transition,
    ).toBe("fade");
    expect(() => normalizeCardConfig({ slide_transition: "flip" })).toThrow(
      "slide_transition must be none, slide, or fade",
    );
  });

  it("defaults slideshow advance time to ten seconds and validates its choices", () => {
    expect(normalizeCardConfig({}).slide_advance_time).toBe(10);
    for (const seconds of [5, 10, 20, 30] as const) {
      expect(
        normalizeCardConfig({ slide_advance_time: seconds }).slide_advance_time,
      ).toBe(seconds);
    }
    expect(() => normalizeCardConfig({ slide_advance_time: 15 })).toThrow(
      "slide_advance_time must be 5, 10, 20, or 30 seconds",
    );
  });

  it("defaults thumbnail timelapse previews on and accepts an explicit opt-out", () => {
    expect(normalizeCardConfig({}).view_timelapse_on_thumbnail_hover).toBe(
      true,
    );
    expect(
      normalizeCardConfig({ view_timelapse_on_thumbnail_hover: false })
        .view_timelapse_on_thumbnail_hover,
    ).toBe(false);
    expect(() =>
      normalizeCardConfig({ view_timelapse_on_thumbnail_hover: "false" }),
    ).toThrow("view_timelapse_on_thumbnail_hover must be a boolean");
  });

  it("normalizes independent camera and thumbnail classification modes", () => {
    expect(normalizeCardConfig({}).alert_detection_highlight).toBe("both");
    expect(normalizeCardConfig({}).alert_detection_thumbnail_outline).toBe(
      "both",
    );
    expect(
      normalizeCardConfig({ highlight_camera_on_activity: false })
        .alert_detection_highlight,
    ).toBe("off");
    expect(
      normalizeCardConfig({
        alert_detection_highlight: "alerts",
        alert_detection_thumbnail_outline: "detections",
      }),
    ).toMatchObject({
      alert_detection_highlight: "alerts",
      alert_detection_thumbnail_outline: "detections",
    });
    expect(() =>
      normalizeCardConfig({ alert_detection_highlight: "clips" }),
    ).toThrow("alert_detection_highlight must be off");
    expect(() =>
      normalizeCardConfig({ alert_detection_thumbnail_outline: "clips" }),
    ).toThrow("alert_detection_thumbnail_outline must be off");
  });

  it("defaults minimal camera controls on and accepts explicit opt-outs", () => {
    expect(normalizeCardConfig({})).toMatchObject({
      minimal_camera_show_fullscreen_button: true,
      minimal_camera_show_mute_button: true,
      minimal_camera_show_pip_button: true,
      minimal_camera_show_source_label: true,
      minimal_camera_show_snapshot_button: true,
    });
    expect(
      normalizeCardConfig({
        minimal_camera_show_fullscreen_button: false,
        minimal_camera_show_mute_button: false,
        minimal_camera_show_pip_button: false,
        minimal_camera_show_source_label: false,
        minimal_camera_show_snapshot_button: false,
      }),
    ).toMatchObject({
      minimal_camera_show_fullscreen_button: false,
      minimal_camera_show_mute_button: false,
      minimal_camera_show_pip_button: false,
      minimal_camera_show_source_label: false,
      minimal_camera_show_snapshot_button: false,
    });
    expect(() =>
      normalizeCardConfig({ minimal_camera_show_pip_button: "false" }),
    ).toThrow("minimal_camera_show_pip_button must be a boolean");
    expect(() =>
      normalizeCardConfig({ minimal_camera_show_source_label: "false" }),
    ).toThrow("minimal_camera_show_source_label must be a boolean");
  });

  it("defaults activity takeover to both while starting disabled", () => {
    expect(normalizeCardConfig({}).alert_detection_takeover).toBe("both");
    expect(normalizeCardConfig({}).start_alert_takeover_on).toBe(false);
    expect(
      normalizeCardConfig({
        alert_detection_takeover: "alerts",
        start_alert_takeover_on: true,
      }),
    ).toMatchObject({
      alert_detection_takeover: "alerts",
      start_alert_takeover_on: true,
    });
    expect(
      normalizeCardConfig({
        alert_detection_takeover: "off",
        start_alert_takeover_on: true,
      }),
    ).toMatchObject({
      alert_detection_takeover: "both",
      start_alert_takeover_on: false,
    });
    expect(() =>
      normalizeCardConfig({ alert_detection_takeover: "clips" }),
    ).toThrow(
      "alert_detection_takeover must be off, alerts, detections, or both",
    );
  });

  it("defaults the camera switcher overlay off and accepts an explicit opt-in", () => {
    expect(normalizeCardConfig({}).camera_switcher_overlay).toBe(false);
    expect(
      normalizeCardConfig({ camera_switcher_overlay: true })
        .camera_switcher_overlay,
    ).toBe(true);
    expect(() =>
      normalizeCardConfig({ camera_switcher_overlay: "true" }),
    ).toThrow("camera_switcher_overlay must be a boolean");
  });

  it("accepts an event history range from 1 through 15 days", () => {
    expect(
      normalizeCardConfig({ event_history_days: 12 }).event_history_days,
    ).toBe(12);
    for (const event_history_days of [0, 16, 1.5, "5"]) {
      expect(() => normalizeCardConfig({ event_history_days })).toThrow(
        "event_history_days must be an integer from 1 to 15",
      );
    }
  });

  it("normalizes per-camera defaults and preserves explicit options", () => {
    expect(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            low_latency_hls: false,
            start_live_unmuted_pc_tablet: true,
          },
        ],
      }).cameras,
    ).toEqual([
      {
        connection: "home_assistant",
        entity_id: "camera.front",
        frigate_fallback: "mse",
        lights: [],
        low_latency_hls: false,
        ptz_enabled: false,
        ptz_optical_zoom: false,
        ptz_rotation: 0,
        start_live_unmuted_pc_tablet: true,
        start_live_unmuted_phone: false,
        title: "",
        two_way_talk_enabled: false,
      },
    ]);
  });

  it("normalizes one additional-camera group without duplicating ownership", () => {
    const config = normalizeCardConfig({
      cameras: [
        {
          additional_camera: {
            entity_id: "camera.driveway",
            layout: "stacked",
          },
          entity_id: "camera.porch",
          title: "Group A/B",
        },
        { entity_id: "camera.driveway" },
      ],
    });

    expect(config.cameras[0]?.additional_camera).toEqual({
      entity_id: "camera.driveway",
      layout: "stacked",
    });
    expect(config.cameras[0]?.group_name).toBe("Group A/B");
    expect(config.cameras[0]?.title).toBe("");
    expect(config.cameras[1]?.additional_camera).toBeUndefined();
  });

  it("keeps physical camera names separate from an explicit group name", () => {
    const config = normalizeCardConfig({
      cameras: [
        {
          additional_camera: {
            entity_id: "camera.driveway",
            layout: "side_by_side",
          },
          entity_id: "camera.porch",
          group_name: "Group A/B",
          title: "Package camera",
        },
        { entity_id: "camera.driveway", title: "Street camera" },
      ],
    });

    expect(config.cameras[0]?.title).toBe("Package camera");
    expect(config.cameras[0]?.group_name).toBe("Group A/B");
    expect(config.cameras[1]?.title).toBe("Street camera");
  });

  it("rejects invalid or overlapping additional-camera groups", () => {
    expect(() =>
      normalizeCardConfig({
        cameras: [
          {
            additional_camera: {
              entity_id: "camera.missing",
              layout: "side_by_side",
            },
            entity_id: "camera.porch",
            title: "Group A/B",
          },
        ],
      }),
    ).toThrow("must reference another configured camera");
    expect(() =>
      normalizeCardConfig({
        cameras: [
          {
            additional_camera: {
              entity_id: "camera.driveway",
              layout: "side_by_side",
            },
            entity_id: "camera.porch",
            title: "Group A/B",
          },
          {
            additional_camera: {
              entity_id: "camera.garage",
              layout: "stacked",
            },
            entity_id: "camera.driveway",
            title: "Group C/D",
          },
          { entity_id: "camera.garage" },
        ],
      }),
    ).toThrow("grouped secondary cameras cannot own a group");
    expect(() =>
      normalizeCardConfig({
        cameras: [
          {
            additional_camera: {
              entity_id: "camera.driveway",
              layout: "side_by_side",
            },
            entity_id: "camera.porch",
            title: "Group A/B",
          },
          {
            entity_id: "camera.driveway",
            lights: [{ entity_id: "light.driveway" }],
          },
        ],
      }),
    ).toThrow(
      "grouped secondary cameras cannot own PTZ, two-way talk, or lights",
    );
  });

  it("normalizes the opt-in two-way-talk camera capability", () => {
    expect(
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front", two_way_talk_enabled: true }],
      }).cameras[0]?.two_way_talk_enabled,
    ).toBe(true);
  });

  it("keeps connection choice and controls independent in a mixed card", () => {
    const config = normalizeCardConfig({
      cameras: [
        { entity_id: "camera.hall" },
        { entity_id: "camera.doorbell" },
        {
          connection: "frigate_go2rtc",
          entity_id: "camera.workshop",
          ptz_enabled: true,
        },
        {
          connection: "frigate_go2rtc",
          entity_id: "camera.gate",
          two_way_talk_enabled: true,
        },
      ],
    });

    expect(config.cameras.map(({ connection }) => connection)).toEqual([
      "home_assistant",
      "home_assistant",
      "frigate_go2rtc",
      "frigate_go2rtc",
    ]);
    expect(config.cameras[2]?.ptz_enabled).toBe(true);
    expect(config.cameras[3]?.two_way_talk_enabled).toBe(true);
  });

  it("defaults Frigate to MSE and accepts an explicit HLS fallback", () => {
    const config = normalizeCardConfig({
      cameras: [
        { connection: "frigate_go2rtc", entity_id: "camera.front" },
        {
          connection: "frigate_go2rtc",
          entity_id: "camera.back",
          frigate_fallback: "hls",
        },
      ],
    });

    expect(
      config.cameras.map(({ frigate_fallback }) => frigate_fallback),
    ).toEqual(["mse", "hls"]);
  });

  it("normalizes the opt-in PTZ camera capability", () => {
    expect(
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front", ptz_enabled: true }],
      }).cameras[0]?.ptz_enabled,
    ).toBe(true);
  });

  it("normalizes linked-light metadata and migrates the legacy entity list", () => {
    expect(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            light_entity_ids: ["light.porch", "light.driveway"],
          },
        ],
      }).cameras[0]?.lights,
    ).toEqual([{ entity_id: "light.porch" }, { entity_id: "light.driveway" }]);
    expect(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: [{ entity_id: "light.porch", icon: "mdi:coach-lamp" }],
          },
        ],
      }).cameras[0]?.lights,
    ).toEqual([{ entity_id: "light.porch", icon: "mdi:coach-lamp" }]);
    expect(() =>
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: Array.from(
              { length: MAX_LIGHTS_PER_CAMERA + 1 },
              (_, index) => ({ entity_id: `light.${index}` }),
            ),
          },
        ],
      }),
    ).toThrow("supports at most 2 lights");
    expect(() =>
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: [
              { entity_id: "light.porch" },
              { entity_id: "light.porch" },
            ],
          },
        ],
      }),
    ).toThrow("light entities must be unique");
    expect(() =>
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: [{ entity_id: "switch.porch" }],
          },
        ],
      }),
    ).toThrow("must use light entities");
  });

  it("sanitizes and bounds optional camera titles", () => {
    expect(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            title: "  Café!  42 / Patio 12345678901234567890",
          },
        ],
      }).cameras[0]?.title,
    ).toBe("Café 42 / Patio 12345678");
    expect(() =>
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front", title: 42 }],
      }),
    ).toThrow("camera 1 title must be a string");
  });

  it("migrates the legacy single-camera shape", () => {
    expect(
      normalizeCardConfig({
        camera_entity: "camera.front",
        low_latency_hls: false,
        start_live_unmuted_phone: true,
      }).cameras,
    ).toMatchObject([
      {
        entity_id: "camera.front",
        low_latency_hls: false,
        start_live_unmuted_phone: true,
      },
    ]);
  });

  it("migrates short-lived per-camera appearance to the camera module", () => {
    const config = normalizeCardConfig({
      cameras: [
        {
          entity_id: "camera.front",
          camera_rounded_corners: false,
          camera_shadows: false,
        },
      ],
    });

    expect(config.camera_rounded_corners).toBe(false);
    expect(config.camera_shadows).toBe(false);
    expect(config.cameras[0]).not.toHaveProperty("camera_rounded_corners");
    expect(config.cameras[0]).not.toHaveProperty("camera_shadows");
  });

  it("rejects invalid, duplicate, and excessive camera configuration", () => {
    expect(() => normalizeCardConfig({ mobile_data_saving: "yes" })).toThrow(
      "mobile_data_saving must be a boolean",
    );
    expect(() => normalizeCardConfig({ edge_to_edge_phone: "yes" })).toThrow(
      "edge_to_edge_phone must be a boolean",
    );
    expect(
      normalizeCardConfig({ edge_to_edge_non_phone: true }),
    ).not.toHaveProperty("edge_to_edge_non_phone");
    expect(() => normalizeCardConfig({ outer_shadows: "yes" })).toThrow(
      "outer_shadows must be a boolean",
    );
    expect(() => normalizeCardConfig({ camera_bar_shadows: "yes" })).toThrow(
      "camera_bar_shadows must be a boolean",
    );
    expect(() =>
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front", camera_shadows: "yes" }],
      }),
    ).toThrow("camera_shadows must be a boolean");
    expect(() =>
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.front" }],
      }),
    ).toThrow("CameraOptics camera entities must be unique");
    expect(() =>
      normalizeCardConfig({
        cameras: Array.from({ length: MAX_CAMERAS + 1 }, (_, index) => ({
          entity_id: `camera.${index}`,
        })),
      }),
    ).toThrow(`CameraOptics supports at most ${MAX_CAMERAS} cameras`);
  });
});
