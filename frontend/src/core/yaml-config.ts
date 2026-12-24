import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  DEFAULT_LIVE_SNAPSHOT_INTERVAL,
  DEFAULT_DISABLED_CARD_FLAGS,
  DEFAULT_ENABLED_CARD_FLAGS,
  type CameraConfig,
  type CardConfig,
} from "./config";
import {
  CARD_TYPE,
  DEFAULT_CARD_HEIGHT_MODE,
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
    card_height_mode: DEFAULT_CARD_HEIGHT_MODE,
    card_height_mode_phone: DEFAULT_CARD_HEIGHT_MODE,
    event_history_days: DEFAULT_EVENT_HISTORY_DAYS,
    review_display: "both",
    alert_detection_highlight: "both",
    alert_detection_thumbnail_outline: "both",
    minimal_camera_live: "always",
    minimal_camera_snapshot_interval: 10,
    minimal_camera_menu_position: "top_left",
    alert_detection_takeover: "both",
    live_media_player_overlay_buttons_position: "right",
    ptz_overlay_control: "overlay",
    camera_only_carousel: "overlay",
    latest_ribbon_position: "none",
    latest_ribbon_data: "all_cameras",
    latest_ribbon_size: "medium",
    recorded_media_player_type: "draggable",
    camera_switcher_style: "full",
    slide_transition: "slide",
    slide_advance_time: DEFAULT_SLIDE_ADVANCE_SECONDS,
    live_snapshot_interval: DEFAULT_LIVE_SNAPSHOT_INTERVAL,
    stage_type: "full",
  }))
    if (config[key] === value) delete yaml[key];
  for (const key of DEFAULT_DISABLED_CARD_FLAGS)
    if (!config[key]) delete yaml[key];
  for (const key of [
    "camera_rounded_corners",
    "camera_shadows",
    ...DEFAULT_ENABLED_CARD_FLAGS,
  ] as const)
    if (config[key] !== false) delete yaml[key];
  const preview = Object.fromEntries(
    Object.entries(config.preview_page).filter(
      ([key, value]) =>
        value !==
        DEFAULT_PREVIEW_PAGE_CONFIG[
          key as keyof typeof DEFAULT_PREVIEW_PAGE_CONFIG
        ],
    ),
  );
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
  if (camera.activity_sensors)
    compact.activity_sensors = camera.activity_sensors;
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
  if (camera.ptz_entity) compact.ptz_entity = camera.ptz_entity;
  if (camera.ptz_optical_zoom) compact.ptz_optical_zoom = true;
  if (camera.ptz_rotation) compact.ptz_rotation = camera.ptz_rotation;
  if (camera.start_live_unmuted_pc_tablet)
    compact.start_live_unmuted_pc_tablet = true;
  if (camera.start_live_unmuted_phone) compact.start_live_unmuted_phone = true;
  if (camera.title) compact.title = camera.title;
  if (camera.two_way_talk_enabled) compact.two_way_talk_enabled = true;
  return compact;
}
