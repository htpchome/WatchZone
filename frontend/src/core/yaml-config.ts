import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  DEFAULT_CAMERA_ONLY_CONFIG,
  DEFAULT_ENABLED_CARD_FLAGS,
  type CameraConfig,
  type CardConfig,
} from "./config";
import {
  CARD_TYPE,
  DEFAULT_CARD_TITLE,
  DEFAULT_EVENT_HISTORY_DAYS,
  DEFAULT_SLIDE_ADVANCE_SECONDS,
} from "./constants";
import { defaultStageFlow, stageFlowsEqual } from "./stage";

export interface YamlCardConfig {
  readonly type: typeof CARD_TYPE;
  readonly [key: string]: unknown;
}

/** Removes known defaults before configuration is handed back to HA/YAML. */
export function toYamlCardConfig(config: CardConfig): YamlCardConfig {
  const yaml: Record<string, unknown> = { ...config, type: CARD_TYPE };
  for (const [key, value] of Object.entries({
    title: DEFAULT_CARD_TITLE,
    card_height_mode: "auto",
    card_height_mode_phone: "auto",
    event_history_days: DEFAULT_EVENT_HISTORY_DAYS,
    review_display: "both",
    alert_detection_highlight: "both",
    alert_detection_thumbnail_outline: "both",
    minimal_camera_live: "always",
    minimal_camera_snapshot_interval: 10,
    minimal_camera_menu_position: "top_left",
    alert_detection_takeover: "both",
    ptz_overlay_control: "overlay",
    recorded_media_player_type: "draggable",
    slide_transition: "slide",
    slide_advance_time: DEFAULT_SLIDE_ADVANCE_SECONDS,
    stage_type: "full",
  }))
    if (config[key] === value) delete yaml[key];
  for (const key of [
    "rounded_outer_corners_phone",
    "outer_shadows_phone",
    "outer_padding_phone",
    "camera_rounded_corners_phone",
    "camera_shadows_phone",
    "camera_switcher_overlay",
    "start_alert_takeover_on",
    "use_theme_video_background",
    "mobile_data_saving",
  ] as const)
    if (!config[key]) delete yaml[key];
  for (const key of [
    "camera_rounded_corners",
    "camera_shadows",
    "display_event_type_badges",
    "display_object_badges",
    "display_zone",
    "view_timelapse_on_thumbnail_hover",
    ...DEFAULT_ENABLED_CARD_FLAGS,
    "preview_camera_rounded_corners",
    "preview_camera_rounded_corners_phone",
    "preview_camera_shadows",
    "preview_camera_shadows_phone",
  ] as const)
    if (config[key] !== false) delete yaml[key];
  if (config.edge_to_edge_phone) delete yaml.edge_to_edge_phone;
  const cameraOnly = Object.fromEntries(
    Object.entries(config.camera_only).filter(
      ([key, value]) =>
        value !==
        DEFAULT_CAMERA_ONLY_CONFIG[
          key as keyof typeof DEFAULT_CAMERA_ONLY_CONFIG
        ],
    ),
  );
  if (Object.keys(cameraOnly).length) yaml.camera_only = cameraOnly;
  else delete yaml.camera_only;
  const preview = Object.fromEntries(
    Object.entries(config.preview_page).filter(
      ([key, value]) =>
        value !==
        DEFAULT_PREVIEW_PAGE_CONFIG[
          key as keyof typeof DEFAULT_PREVIEW_PAGE_CONFIG
        ],
    ),
  );
  // Non-default eligibility with no state was the old enabled Preview shape.
  if (
    config.preview_page.takeover !== "both" &&
    !config.preview_page.start_alert_takeover_on
  )
    preview.start_alert_takeover_on = false;
  if (Object.keys(preview).length) yaml.preview_page = preview;
  else delete yaml.preview_page;
  if (
    config.tap_action.action ===
      (config.stage_type === "minimal_camera_only"
        ? "open-live-view"
        : "more-info") &&
    Object.keys(config.tap_action).length === 1
  )
    delete yaml.tap_action;
  if (
    config.hold_action.action === "none" &&
    Object.keys(config.hold_action).length === 1
  )
    delete yaml.hold_action;
  if (
    config.double_tap_action.action === "none" &&
    Object.keys(config.double_tap_action).length === 1
  )
    delete yaml.double_tap_action;
  if (stageFlowsEqual(config.stage_flow, defaultStageFlow(config.stage_type))) {
    delete yaml.stage_flow;
  }
  if (config.cameras.length === 0) delete yaml.cameras;
  else yaml.cameras = config.cameras.map(compactCameraConfig);
  for (const [key, value] of Object.entries(yaml)) {
    if (value === undefined) delete yaml[key];
  }
  return yaml as YamlCardConfig;
}

function compactCameraConfig(camera: CameraConfig): Record<string, unknown> {
  const compact: Record<string, unknown> = { entity_id: camera.entity_id };
  if (camera.home_assistant_elements !== undefined)
    compact.home_assistant_elements = camera.home_assistant_elements;
  if (camera.additional_camera) {
    compact.additional_camera = { ...camera.additional_camera };
  }
  if (camera.connection !== "home_assistant") {
    compact.connection = camera.connection;
  }
  if (camera.frigate_fallback !== "mse") {
    compact.frigate_fallback = camera.frigate_fallback;
  }
  if (camera.frigate_stream) compact.frigate_stream = camera.frigate_stream;
  if (camera.group_name) compact.group_name = camera.group_name;
  if (camera.lights.length) {
    compact.lights = camera.lights.map((light) => ({
      entity_id: light.entity_id,
      ...(light.icon ? { icon: light.icon } : {}),
    }));
  }
  if (!camera.low_latency_hls) compact.low_latency_hls = false;
  if (camera.ptz_enabled) compact.ptz_enabled = true;
  if (camera.ptz_rotation) compact.ptz_rotation = camera.ptz_rotation;
  if (camera.start_live_unmuted_pc_tablet)
    compact.start_live_unmuted_pc_tablet = true;
  if (camera.start_live_unmuted_phone) compact.start_live_unmuted_phone = true;
  if (camera.title) compact.title = camera.title;
  if (camera.two_way_talk_enabled) compact.two_way_talk_enabled = true;
  return compact;
}
