import {
  APP_NAME,
  CARD_TYPE,
  DEFAULT_CARD_TITLE,
  MAX_CARD_TITLE_LENGTH,
  MAX_CAMERA_TITLE_LENGTH,
  MAX_CAMERAS,
  DEFAULT_EVENT_HISTORY_DAYS,
  MAX_EVENT_HISTORY_DAYS,
  MIN_EVENT_HISTORY_DAYS,
  MAX_LIGHTS_PER_CAMERA,
} from "./constants";
import { normalizePlainText, sanitizePlainTextInput } from "./plain-text";
import {
  DEFAULT_FULL_STAGE_ID,
  DEFAULT_MOBILE_FULL_STAGE_ID,
  DEFAULT_PREVIEW_STAGE_ID,
  defaultStageFlow,
  type AvailableStageType,
  type ConfiguredStageFlow,
} from "./stage";

export interface LinkedLightConfig {
  readonly entity_id: string;
  readonly icon?: string;
}

export type LiveConnectionType = "home_assistant" | "frigate_go2rtc";
export type FrigateFallbackTransport = "hls" | "mse";
export type PtzOverlayControl = "none" | "start_closed" | "start_open";
export type SlideTransition = "none" | "slide" | "fade";
export type SlideAdvanceSeconds = 5 | 10 | 20 | 30;
export type ActivityClassificationMode =
  "off" | "alerts" | "detections" | "both";
export type ActivityHighlightMode = ActivityClassificationMode;
export type AlertTakeoverMode = ActivityClassificationMode;
export type AdditionalCameraLayout = "side_by_side" | "stacked";
export type MinimalCameraMenuPosition = "top_left" | "top_right";
export type CardHeightMode = "auto" | "fit_viewport" | "fill_container";
export type RecordedMediaPlayerType = "draggable" | "bottom_drawer";
export type PreviewCameraLiveMode = "detection" | "alert" | "both" | "always";
export type PreviewSnapshotInterval = 5 | 10 | 30 | 60;

export interface PreviewPageConfig {
  readonly camera_groups: readonly string[] | null;
  readonly live: PreviewCameraLiveMode;
  readonly highlight: ActivityHighlightMode;
  readonly takeover: AlertTakeoverMode;
  readonly start_alert_takeover_on: boolean;
  readonly show_meta: boolean;
  readonly snapshot_interval: PreviewSnapshotInterval;
}

export const DEFAULT_PREVIEW_PAGE_CONFIG: PreviewPageConfig = {
  camera_groups: null,
  live: "alert",
  highlight: "both",
  takeover: "both",
  start_alert_takeover_on: false,
  show_meta: true,
  snapshot_interval: 10,
};

export type HomeAssistantAction =
  | "assist"
  | "open-live-view"
  | "more-info"
  | "navigate"
  | "none"
  | "perform-action"
  | "toggle"
  | "url";

export interface HomeAssistantActionConfig {
  readonly action: HomeAssistantAction;
  readonly [key: string]: unknown;
}

export interface AdditionalCameraConfig {
  readonly entity_id: string;
  readonly layout: AdditionalCameraLayout;
}

export interface CameraConfig {
  readonly additional_camera?: AdditionalCameraConfig;
  readonly connection: LiveConnectionType;
  readonly entity_id: string;
  readonly frigate_fallback: FrigateFallbackTransport;
  readonly frigate_stream?: string;
  readonly group_name?: string;
  readonly lights: readonly LinkedLightConfig[];
  readonly low_latency_hls: boolean;
  readonly ptz_enabled: boolean;
  readonly start_live_unmuted_pc_tablet: boolean;
  readonly start_live_unmuted_phone: boolean;
  readonly title: string;
  readonly two_way_talk_enabled: boolean;
}

export interface CardConfig {
  readonly card_height_mode: CardHeightMode;
  readonly card_height_mode_phone: CardHeightMode;
  readonly camera_switcher_overlay: boolean;
  readonly camera_bar_rounded_corners: boolean;
  readonly camera_bar_rounded_corners_phone: boolean;
  readonly camera_bar_shadows: boolean;
  readonly camera_bar_shadows_phone: boolean;
  readonly camera_rounded_corners: boolean;
  readonly camera_rounded_corners_phone: boolean;
  readonly camera_shadows: boolean;
  readonly camera_shadows_phone: boolean;
  readonly preview_camera_rounded_corners: boolean;
  readonly preview_camera_rounded_corners_phone: boolean;
  readonly preview_camera_shadows: boolean;
  readonly preview_camera_shadows_phone: boolean;
  readonly display_event_type_badges: boolean;
  readonly display_object_badges: boolean;
  readonly display_zone: boolean;
  readonly edge_to_edge_phone: boolean;
  readonly event_rounded_corners: boolean;
  readonly event_rounded_corners_phone: boolean;
  readonly event_shadows: boolean;
  readonly event_shadows_phone: boolean;
  readonly event_history_days: number;
  readonly alert_detection_highlight: ActivityHighlightMode;
  readonly alert_detection_thumbnail_outline: ActivityClassificationMode;
  readonly alert_detection_takeover: AlertTakeoverMode;
  readonly minimal_camera_show_fullscreen_button: boolean;
  readonly minimal_camera_menu_position: MinimalCameraMenuPosition;
  readonly minimal_camera_show_mute_button: boolean;
  readonly minimal_camera_show_pip_button: boolean;
  readonly minimal_camera_show_source_label: boolean;
  readonly preview_page: PreviewPageConfig;
  readonly ptz_overlay_control: PtzOverlayControl;
  readonly recorded_media_player_type: RecordedMediaPlayerType;
  readonly slide_transition: SlideTransition;
  readonly slide_advance_time: SlideAdvanceSeconds;
  readonly start_alert_takeover_on: boolean;
  readonly stage_flow: ConfiguredStageFlow;
  readonly stage_type: AvailableStageType;
  readonly tap_action: HomeAssistantActionConfig;
  readonly hold_action: HomeAssistantActionConfig;
  readonly double_tap_action: HomeAssistantActionConfig;
  readonly view_timelapse_on_thumbnail_hover: boolean;
  readonly cameras: readonly CameraConfig[];
  readonly mobile_data_saving?: boolean;
  readonly outer_padding?: boolean;
  readonly outer_padding_phone: boolean;
  readonly outer_shadows?: boolean;
  readonly outer_shadows_phone: boolean;
  readonly rounded_outer_corners?: boolean;
  readonly rounded_outer_corners_phone: boolean;
  readonly type: typeof CARD_TYPE;
  readonly title: string;
  readonly use_theme_video_background: boolean;
  readonly [key: string]: unknown;
}

const explicitConfigKeys = new WeakMap<object, ReadonlySet<string>>();

export function hasExplicitConfigKey(value: unknown, key: string): boolean {
  if (typeof value !== "object" || value === null) return false;
  return (explicitConfigKeys.get(value) ?? new Set(Object.keys(value))).has(
    key,
  );
}

export function normalizeCardConfig(value: unknown): CardConfig {
  if (typeof value !== "object" || value === null) {
    throw new Error(`${APP_NAME} card configuration must be an object.`);
  }
  const source = value as Record<string, unknown>;

  const rawTitle = "title" in source ? source.title : DEFAULT_CARD_TITLE;
  if (typeof rawTitle !== "string") {
    throw new Error(`${APP_NAME} card title must be a non-empty string.`);
  }
  const title = normalizeCardTitle(rawTitle);
  if (!title) {
    throw new Error(`${APP_NAME} card title must be a non-empty string.`);
  }

  const stageType = normalizeStageType(source.stage_type);
  const stageFlow = normalizeStageFlow(source.stage_flow, stageType);
  const configuredTapAction = normalizeActionConfig(
    source.tap_action,
    stageType === "minimal_camera_only" ? "open-live-view" : "more-info",
  );
  const tapAction =
    stageType === "minimal_camera_only" &&
    configuredTapAction.action === "more-info"
      ? { action: "open-live-view" as const }
      : stageType !== "minimal_camera_only" &&
          configuredTapAction.action === "open-live-view"
        ? { action: "more-info" as const }
        : configuredTapAction;
  const holdAction = normalizeActionConfig(source.hold_action, "none");
  const doubleTapAction = normalizeActionConfig(
    source.double_tap_action,
    "none",
  );

  for (const key of ["card_height_mode", "card_height_mode_phone"] as const) {
    const mode = source[key];
    if (
      mode !== undefined &&
      mode !== "auto" &&
      mode !== "fit_viewport" &&
      mode !== "fill_container"
    ) {
      throw new Error(
        `${APP_NAME} ${key} must be auto, fit_viewport, or fill_container.`,
      );
    }
  }

  for (const key of [
    "camera_bar_rounded_corners",
    "camera_bar_rounded_corners_phone",
    "camera_bar_shadows",
    "camera_bar_shadows_phone",
    "camera_rounded_corners",
    "camera_rounded_corners_phone",
    "camera_shadows",
    "camera_shadows_phone",
    "preview_camera_rounded_corners",
    "preview_camera_rounded_corners_phone",
    "preview_camera_shadows",
    "preview_camera_shadows_phone",
    "camera_switcher_overlay",
    "display_event_type_badges",
    "display_object_badges",
    "display_zone",
    "edge_to_edge_phone",
    "event_rounded_corners",
    "event_rounded_corners_phone",
    "event_shadows",
    "event_shadows_phone",
    "highlight_camera_on_activity",
    "minimal_camera_show_fullscreen_button",
    "minimal_camera_show_mute_button",
    "minimal_camera_show_pip_button",
    "minimal_camera_show_source_label",
    "start_alert_takeover_on",
    "use_theme_video_background",
    "view_timelapse_on_thumbnail_hover",
    "rounded_outer_corners",
    "rounded_outer_corners_phone",
    "outer_shadows",
    "outer_shadows_phone",
    "outer_padding",
    "outer_padding_phone",
    "mobile_data_saving",
  ] as const) {
    if (key in source && typeof source[key] !== "boolean") {
      throw new Error(`${APP_NAME} ${key} must be a boolean.`);
    }
  }

  const cameras = normalizeCameras(source);
  const eventHistoryDays = source.event_history_days;
  if (
    source.minimal_camera_menu_position !== undefined &&
    source.minimal_camera_menu_position !== "top_left" &&
    source.minimal_camera_menu_position !== "top_right"
  ) {
    throw new Error(
      `${APP_NAME} minimal_camera_menu_position must be top_left or top_right.`,
    );
  }
  if (
    eventHistoryDays !== undefined &&
    (typeof eventHistoryDays !== "number" ||
      !Number.isInteger(eventHistoryDays) ||
      eventHistoryDays < MIN_EVENT_HISTORY_DAYS ||
      eventHistoryDays > MAX_EVENT_HISTORY_DAYS)
  ) {
    throw new Error(
      `${APP_NAME} event_history_days must be an integer from ${MIN_EVENT_HISTORY_DAYS} to ${MAX_EVENT_HISTORY_DAYS}.`,
    );
  }
  if (
    source.alert_detection_highlight !== undefined &&
    source.alert_detection_highlight !== "off" &&
    source.alert_detection_highlight !== "alerts" &&
    source.alert_detection_highlight !== "detections" &&
    source.alert_detection_highlight !== "both"
  ) {
    throw new Error(
      `${APP_NAME} alert_detection_highlight must be off, alerts, detections, or both.`,
    );
  }
  if (
    source.alert_detection_thumbnail_outline !== undefined &&
    source.alert_detection_thumbnail_outline !== "off" &&
    source.alert_detection_thumbnail_outline !== "alerts" &&
    source.alert_detection_thumbnail_outline !== "detections" &&
    source.alert_detection_thumbnail_outline !== "both"
  ) {
    throw new Error(
      `${APP_NAME} alert_detection_thumbnail_outline must be off, alerts, detections, or both.`,
    );
  }
  if (
    source.alert_detection_takeover !== undefined &&
    source.alert_detection_takeover !== "off" &&
    source.alert_detection_takeover !== "alerts" &&
    source.alert_detection_takeover !== "detections" &&
    source.alert_detection_takeover !== "both"
  ) {
    throw new Error(
      `${APP_NAME} alert_detection_takeover must be off, alerts, detections, or both.`,
    );
  }
  if (
    source.ptz_overlay_control !== undefined &&
    source.ptz_overlay_control !== "none" &&
    source.ptz_overlay_control !== "start_closed" &&
    source.ptz_overlay_control !== "start_open"
  ) {
    throw new Error(
      `${APP_NAME} ptz_overlay_control must be none, start_closed, or start_open.`,
    );
  }
  if (
    source.recorded_media_player_type !== undefined &&
    source.recorded_media_player_type !== "draggable" &&
    source.recorded_media_player_type !== "bottom_drawer"
  ) {
    throw new Error(
      `${APP_NAME} recorded_media_player_type must be draggable or bottom_drawer.`,
    );
  }
  if (
    source.slide_transition !== undefined &&
    source.slide_transition !== "none" &&
    source.slide_transition !== "slide" &&
    source.slide_transition !== "fade"
  ) {
    throw new Error(
      `${APP_NAME} slide_transition must be none, slide, or fade.`,
    );
  }
  if (
    source.slide_advance_time !== undefined &&
    source.slide_advance_time !== 5 &&
    source.slide_advance_time !== 10 &&
    source.slide_advance_time !== 20 &&
    source.slide_advance_time !== 30
  ) {
    throw new Error(
      `${APP_NAME} slide_advance_time must be 5, 10, 20, or 30 seconds.`,
    );
  }
  const normalized: Record<string, unknown> = {
    ...source,
    cameras,
    preview_page: normalizePreviewPageConfig(source.preview_page),
    stage_flow: stageFlow,
    stage_type: stageType,
    tap_action: tapAction,
    hold_action: holdAction,
    double_tap_action: doubleTapAction,
    type: CARD_TYPE,
    title,
  };
  normalized.card_height_mode =
    source.card_height_mode === "fit_viewport" ||
    source.card_height_mode === "fill_container"
      ? source.card_height_mode
      : "auto";
  normalized.card_height_mode_phone =
    source.card_height_mode_phone === "fit_viewport" ||
    source.card_height_mode_phone === "fill_container"
      ? source.card_height_mode_phone
      : "auto";
  for (const legacyKey of [
    "camera_entity",
    "companion_rotate_action",
    "low_latency_hls",
    "start_live_unmuted_pc_tablet",
    "start_live_unmuted_phone",
  ]) {
    delete normalized[legacyKey];
  }
  for (const key of [
    "camera_rounded_corners_phone",
    "camera_shadows_phone",
    "camera_switcher_overlay",
    "mobile_data_saving",
    "outer_padding_phone",
    "outer_shadows_phone",
    "rounded_outer_corners_phone",
    "start_alert_takeover_on",
    "use_theme_video_background",
  ] as const) {
    normalized[key] = source[key] === true;
  }
  normalized.camera_rounded_corners = moduleAppearanceValue(
    source,
    "camera_rounded_corners",
  );
  normalized.camera_shadows = moduleAppearanceValue(source, "camera_shadows");
  for (const key of [
    "preview_camera_rounded_corners",
    "preview_camera_rounded_corners_phone",
    "preview_camera_shadows",
    "preview_camera_shadows_phone",
  ] as const)
    normalized[key] = source[key] !== false;
  normalized.camera_bar_rounded_corners =
    source.camera_bar_rounded_corners !== false;
  normalized.camera_bar_rounded_corners_phone =
    source.camera_bar_rounded_corners_phone !== false;
  normalized.camera_bar_shadows = source.camera_bar_shadows !== false;
  normalized.camera_bar_shadows_phone =
    source.camera_bar_shadows_phone !== false;
  normalized.display_event_type_badges =
    source.display_event_type_badges !== false;
  normalized.display_object_badges = source.display_object_badges !== false;
  normalized.display_zone = source.display_zone !== false;
  normalized.event_rounded_corners = source.event_rounded_corners !== false;
  normalized.event_rounded_corners_phone =
    source.event_rounded_corners_phone !== false;
  normalized.event_shadows = source.event_shadows !== false;
  normalized.event_shadows_phone = source.event_shadows_phone !== false;
  normalized.event_history_days =
    typeof eventHistoryDays === "number"
      ? eventHistoryDays
      : DEFAULT_EVENT_HISTORY_DAYS;
  normalized.alert_detection_highlight =
    source.alert_detection_highlight === "off" ||
    source.alert_detection_highlight === "alerts" ||
    source.alert_detection_highlight === "detections"
      ? source.alert_detection_highlight
      : source.highlight_camera_on_activity === false
        ? "off"
        : "both";
  normalized.alert_detection_thumbnail_outline =
    source.alert_detection_thumbnail_outline === "off" ||
    source.alert_detection_thumbnail_outline === "alerts" ||
    source.alert_detection_thumbnail_outline === "detections"
      ? source.alert_detection_thumbnail_outline
      : "both";
  delete normalized.highlight_camera_on_activity;
  normalized.minimal_camera_show_fullscreen_button =
    source.minimal_camera_show_fullscreen_button !== false;
  normalized.minimal_camera_menu_position =
    source.minimal_camera_menu_position === "top_right"
      ? "top_right"
      : "top_left";
  normalized.minimal_camera_show_mute_button =
    source.minimal_camera_show_mute_button !== false;
  normalized.minimal_camera_show_pip_button =
    source.minimal_camera_show_pip_button !== false;
  normalized.minimal_camera_show_source_label =
    source.minimal_camera_show_source_label !== false;
  if (source.alert_detection_takeover === "off")
    normalized.start_alert_takeover_on = false;
  normalized.alert_detection_takeover =
    source.alert_detection_takeover === "alerts" ||
    source.alert_detection_takeover === "detections"
      ? source.alert_detection_takeover
      : "both";
  normalized.ptz_overlay_control =
    source.ptz_overlay_control === "none" ||
    source.ptz_overlay_control === "start_closed"
      ? source.ptz_overlay_control
      : "start_open";
  normalized.recorded_media_player_type =
    source.recorded_media_player_type === "bottom_drawer"
      ? "bottom_drawer"
      : "draggable";
  normalized.slide_transition =
    source.slide_transition === "none" || source.slide_transition === "fade"
      ? source.slide_transition
      : "slide";
  normalized.slide_advance_time =
    source.slide_advance_time === 5 ||
    source.slide_advance_time === 20 ||
    source.slide_advance_time === 30
      ? source.slide_advance_time
      : 10;
  normalized.view_timelapse_on_thumbnail_hover =
    source.view_timelapse_on_thumbnail_hover !== false;
  delete normalized.edge_to_edge_non_phone;
  normalized.edge_to_edge_phone = source.edge_to_edge_phone !== false;
  normalized.rounded_outer_corners = source.rounded_outer_corners !== false;
  normalized.outer_shadows = source.outer_shadows !== false;
  normalized.outer_padding = source.outer_padding !== false;
  const config = normalized as CardConfig;
  explicitConfigKeys.set(
    config,
    explicitConfigKeys.get(value) ?? new Set(Object.keys(source)),
  );
  return config;
}

export function createDefaultCameraConfig(entityId = ""): CameraConfig {
  return {
    connection: "home_assistant",
    entity_id: entityId,
    frigate_fallback: "mse",
    lights: [],
    low_latency_hls: true,
    ptz_enabled: false,
    start_live_unmuted_pc_tablet: false,
    start_live_unmuted_phone: false,
    title: "",
    two_way_talk_enabled: false,
  };
}

export function sanitizeCardTitleInput(value: string): string {
  return sanitizePlainTextInput(value, { maxLength: MAX_CARD_TITLE_LENGTH });
}

export function normalizeCardTitle(value: string): string {
  return normalizePlainText(value, { maxLength: MAX_CARD_TITLE_LENGTH });
}

/** Keeps camera labels safe for plain-text presentation while supporting locales. */
export function sanitizeCameraTitleInput(value: string): string {
  return sanitizePlainTextInput(value, {
    allowCharacter: (character) => /[\p{L}\p{N} /]/u.test(character),
    maxLength: MAX_CAMERA_TITLE_LENGTH,
  });
}

export function normalizeCameraTitle(value: string): string {
  return sanitizeCameraTitleInput(value).trimEnd();
}

function normalizeCameras(
  source: Readonly<Record<string, unknown>>,
): readonly CameraConfig[] {
  const cameraValues = Array.isArray(source.cameras)
    ? source.cameras
    : legacyCamera(source);
  if (cameraValues.length > MAX_CAMERAS) {
    throw new Error(`${APP_NAME} supports at most ${MAX_CAMERAS} cameras.`);
  }
  const cameras = cameraValues.map((value, index) =>
    normalizeCameraConfig(value, index),
  );
  const entityIds = new Set<string>();
  for (const camera of cameras) {
    if (entityIds.has(camera.entity_id)) {
      throw new Error(`${APP_NAME} camera entities must be unique.`);
    }
    entityIds.add(camera.entity_id);
  }
  validateCameraGroups(cameras, entityIds);
  return cameras;
}

function legacyCamera(
  source: Readonly<Record<string, unknown>>,
): readonly unknown[] {
  if (!("camera_entity" in source) || source.camera_entity === undefined) {
    return [];
  }
  return [
    {
      entity_id: source.camera_entity,
      low_latency_hls: source.low_latency_hls,
      ptz_enabled: source.ptz_enabled,
      start_live_unmuted_pc_tablet: source.start_live_unmuted_pc_tablet,
      start_live_unmuted_phone: source.start_live_unmuted_phone,
      two_way_talk_enabled: source.two_way_talk_enabled,
    },
  ];
}

function normalizeCameraConfig(value: unknown, index: number): CameraConfig {
  if (typeof value !== "object" || value === null) {
    throw new Error(`${APP_NAME} camera ${index + 1} must be an object.`);
  }
  const source = value as Record<string, unknown>;
  if (
    typeof source.entity_id !== "string" ||
    !source.entity_id.trim().startsWith("camera.")
  ) {
    throw new Error(
      `${APP_NAME} camera ${index + 1} must use a camera entity.`,
    );
  }
  if (
    "frigate_fallback" in source &&
    source.frigate_fallback !== undefined &&
    source.frigate_fallback !== "mse" &&
    source.frigate_fallback !== "hls"
  ) {
    throw new Error(
      `${APP_NAME} camera ${index + 1} Frigate fallback must be mse/hls.`,
    );
  }
  const defaults = createDefaultCameraConfig(source.entity_id.trim());
  const legacyGroupTitle =
    typeof (source.additional_camera as Record<string, unknown> | undefined)
      ?.title === "string"
      ? ((source.additional_camera as Record<string, unknown>).title as string)
      : undefined;
  const lights = normalizeLights(source, index);
  if (
    "connection" in source &&
    source.connection !== undefined &&
    source.connection !== "home_assistant" &&
    source.connection !== "frigate_go2rtc"
  ) {
    throw new Error(`${APP_NAME} camera ${index + 1} connection is invalid.`);
  }
  for (const key of [
    "low_latency_hls",
    "ptz_enabled",
    "start_live_unmuted_pc_tablet",
    "start_live_unmuted_phone",
    "two_way_talk_enabled",
  ] as const) {
    if (
      key in source &&
      source[key] !== undefined &&
      typeof source[key] !== "boolean"
    ) {
      throw new Error(
        `${APP_NAME} camera ${index + 1} ${key} must be a boolean.`,
      );
    }
  }
  for (const key of ["title", "group_name"] as const) {
    if (
      key in source &&
      source[key] !== undefined &&
      typeof source[key] !== "string"
    ) {
      throw new Error(
        `${APP_NAME} camera ${index + 1} ${key} must be a string.`,
      );
    }
  }
  const hasAdditionalCamera = source.additional_camera !== undefined;
  const explicitGroupName =
    typeof source.group_name === "string" ? source.group_name : undefined;
  const groupName = hasAdditionalCamera
    ? normalizeCameraTitle(
        explicitGroupName ??
          legacyGroupTitle ??
          (typeof source.title === "string" ? source.title : ""),
      )
    : undefined;
  const cameraTitle =
    hasAdditionalCamera && explicitGroupName === undefined
      ? defaults.title
      : normalizeCameraTitle(
          typeof source.title === "string" ? source.title : defaults.title,
        );
  return {
    ...(source.additional_camera === undefined
      ? {}
      : {
          additional_camera: normalizeAdditionalCamera(
            source.additional_camera,
            index,
          ),
        }),
    connection:
      source.connection === "frigate_go2rtc"
        ? "frigate_go2rtc"
        : defaults.connection,
    entity_id: defaults.entity_id,
    frigate_fallback:
      source.frigate_fallback === "hls" ? "hls" : defaults.frigate_fallback,
    ...(typeof source.frigate_stream === "string" &&
    source.frigate_stream.trim()
      ? { frigate_stream: source.frigate_stream.trim() }
      : {}),
    ...(groupName === undefined ? {} : { group_name: groupName }),
    lights,
    low_latency_hls:
      typeof source.low_latency_hls === "boolean"
        ? source.low_latency_hls
        : defaults.low_latency_hls,
    ptz_enabled: source.ptz_enabled === true,
    start_live_unmuted_pc_tablet: source.start_live_unmuted_pc_tablet === true,
    start_live_unmuted_phone: source.start_live_unmuted_phone === true,
    title: cameraTitle,
    two_way_talk_enabled: source.two_way_talk_enabled === true,
  };
}

function normalizeAdditionalCamera(
  value: unknown,
  cameraIndex: number,
): AdditionalCameraConfig {
  if (typeof value !== "object" || value === null) {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} additional camera must be an object.`,
    );
  }
  const source = value as Record<string, unknown>;
  if (
    typeof source.entity_id !== "string" ||
    !source.entity_id.trim().startsWith("camera.")
  ) {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} additional camera must use a camera entity.`,
    );
  }
  if (source.layout !== "side_by_side" && source.layout !== "stacked") {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} additional camera layout must be side_by_side or stacked.`,
    );
  }
  return {
    entity_id: source.entity_id.trim(),
    layout: source.layout,
  };
}

function validateCameraGroups(
  cameras: readonly CameraConfig[],
  entityIds: ReadonlySet<string>,
): void {
  const groupedMembers = new Set<string>();
  const groupTitles = new Set<string>();
  for (const camera of cameras) {
    const group = camera.additional_camera;
    if (!group) continue;
    if (
      !entityIds.has(group.entity_id) ||
      group.entity_id === camera.entity_id
    ) {
      throw new Error(
        `${APP_NAME} additional cameras must reference another configured camera.`,
      );
    }
    if (
      groupedMembers.has(camera.entity_id) ||
      groupedMembers.has(group.entity_id)
    ) {
      throw new Error(`${APP_NAME} cameras may belong to only one group.`);
    }
    const secondary = cameras.find(
      ({ entity_id: entityId }) => entityId === group.entity_id,
    );
    if (secondary?.additional_camera) {
      throw new Error(
        `${APP_NAME} grouped secondary cameras cannot own a group.`,
      );
    }
    if (
      secondary?.ptz_enabled ||
      secondary?.two_way_talk_enabled ||
      secondary?.lights.length
    ) {
      throw new Error(
        `${APP_NAME} grouped secondary cameras cannot own PTZ, two-way talk, or lights.`,
      );
    }
    const normalizedTitle = camera.group_name?.trim().toLocaleLowerCase();
    if (!normalizedTitle) {
      throw new Error(`${APP_NAME} grouped cameras must have a group name.`);
    }
    if (groupTitles.has(normalizedTitle)) {
      throw new Error(`${APP_NAME} camera group titles must be unique.`);
    }
    for (const memberTitle of [camera.title, secondary?.title]) {
      if (
        memberTitle &&
        memberTitle.trim().toLocaleLowerCase() === normalizedTitle
      ) {
        throw new Error(
          `${APP_NAME} camera group titles must differ from member camera titles.`,
        );
      }
    }
    groupTitles.add(normalizedTitle);
    groupedMembers.add(camera.entity_id);
    groupedMembers.add(group.entity_id);
  }
}

function normalizeLights(
  source: Readonly<Record<string, unknown>>,
  cameraIndex: number,
): readonly LinkedLightConfig[] {
  const values =
    source.lights ??
    (Array.isArray(source.light_entity_ids)
      ? source.light_entity_ids.map((entity_id) => ({ entity_id }))
      : source.light_entity_ids);
  if (values === undefined) return [];
  if (!Array.isArray(values)) {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} lights must be an array.`,
    );
  }
  if (values.length > MAX_LIGHTS_PER_CAMERA) {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} supports at most ${MAX_LIGHTS_PER_CAMERA} lights.`,
    );
  }
  const lights = values.map((value) => {
    if (typeof value !== "object" || value === null) {
      throw new Error(
        `${APP_NAME} camera ${cameraIndex + 1} must use light entities.`,
      );
    }
    const light = value as Record<string, unknown>;
    if (
      typeof light.entity_id !== "string" ||
      !light.entity_id.trim().startsWith("light.")
    ) {
      throw new Error(
        `${APP_NAME} camera ${cameraIndex + 1} must use light entities.`,
      );
    }
    if (
      light.icon !== undefined &&
      (typeof light.icon !== "string" || !isIconName(light.icon.trim()))
    ) {
      throw new Error(
        `${APP_NAME} camera ${cameraIndex + 1} light icon is invalid.`,
      );
    }
    return {
      entity_id: light.entity_id.trim(),
      ...(typeof light.icon === "string" && light.icon.trim()
        ? { icon: light.icon.trim() }
        : {}),
    };
  });
  const ids = lights.map(({ entity_id }) => entity_id);
  if (new Set(ids).size !== ids.length) {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} light entities must be unique.`,
    );
  }
  return lights;
}

function isIconName(value: string): boolean {
  return value.length <= 128 && /^[a-z0-9_-]+:[a-z0-9-]+$/i.test(value);
}

function normalizeStageType(value: unknown): AvailableStageType {
  if (value === undefined || value === "full") return "full";
  if (value === "camera_only") return "camera_only";
  if (value === "minimal_camera_only") return "minimal_camera_only";
  throw new Error(
    `${APP_NAME} stage_type must be full, camera_only, or minimal_camera_only.`,
  );
}

function normalizeActionConfig(
  value: unknown,
  fallback: HomeAssistantAction,
): HomeAssistantActionConfig {
  if (value === undefined) return { action: fallback };
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${APP_NAME} interaction actions must be objects.`);
  }
  const source = value as Record<string, unknown>;
  const action = source.action;
  if (
    action !== "assist" &&
    action !== "open-live-view" &&
    action !== "more-info" &&
    action !== "navigate" &&
    action !== "none" &&
    action !== "perform-action" &&
    action !== "toggle" &&
    action !== "url"
  ) {
    throw new Error(`${APP_NAME} interaction action is not supported.`);
  }
  return { ...source, action } as HomeAssistantActionConfig;
}

function normalizeStageFlow(
  value: unknown,
  stageType: AvailableStageType,
): ConfiguredStageFlow {
  if (stageType !== "full") return defaultStageFlow(stageType);
  if (value === undefined) return defaultStageFlow(stageType);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${APP_NAME} stage_flow must be an object.`);
  }
  const source = value as Record<string, unknown>;
  return {
    default: normalizeStageFlowEntries(source.default, "default"),
    phone: normalizeStageFlowEntries(source.phone, "phone"),
  };
}

function normalizeStageFlowEntries(
  value: unknown,
  profile: "default" | "phone",
): readonly string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${APP_NAME} ${profile} stage flow must not be empty.`);
  }
  const ids = value.map((entry) => {
    if (typeof entry !== "string" || entry.trim().length === 0) {
      throw new Error(`${APP_NAME} stage flow IDs must be non-empty strings.`);
    }
    const id = entry.trim();
    return profile === "phone" && id === DEFAULT_FULL_STAGE_ID
      ? DEFAULT_MOBILE_FULL_STAGE_ID
      : id;
  });
  if (new Set(ids).size !== ids.length) {
    throw new Error(
      `${APP_NAME} ${profile} stage flow contains duplicate IDs.`,
    );
  }
  const defaultId =
    profile === "phone" ? DEFAULT_MOBILE_FULL_STAGE_ID : DEFAULT_FULL_STAGE_ID;
  if (ids.includes(defaultId)) {
    return [
      ...ids.filter((id) => id !== DEFAULT_PREVIEW_STAGE_ID),
      DEFAULT_PREVIEW_STAGE_ID,
    ];
  }
  if (ids.includes(DEFAULT_PREVIEW_STAGE_ID)) {
    throw new Error(
      `${APP_NAME} Preview requires the default Full Stage landing page.`,
    );
  }
  return ids;
}

type CameraAppearanceKey = "camera_rounded_corners" | "camera_shadows";

/** One-way migration from the short-lived per-camera appearance shape. */
function moduleAppearanceValue(
  source: Readonly<Record<string, unknown>>,
  key: CameraAppearanceKey,
): boolean {
  if (typeof source[key] === "boolean") return source[key];
  const firstCamera = Array.isArray(source.cameras) ? source.cameras[0] : null;
  if (typeof firstCamera !== "object" || firstCamera === null) return true;
  const legacyValue = (firstCamera as Record<string, unknown>)[key];
  if (legacyValue === undefined) return true;
  if (typeof legacyValue !== "boolean") {
    throw new Error(`${APP_NAME} ${key} must be a boolean.`);
  }
  return legacyValue;
}

export function cardConfigSignature(config: CardConfig): string {
  return JSON.stringify(config);
}

export function activeCardHeightMode(
  config: CardConfig,
  isPhone: boolean,
): CardHeightMode {
  if (config.stage_type !== "full") return "auto";
  return isPhone ? config.card_height_mode_phone : config.card_height_mode;
}

/** Physical phones always use the recorded-media drawer presentation. */
export function activeRecordedMediaPlayerType(
  config: CardConfig,
  isPhone: boolean,
): RecordedMediaPlayerType {
  return isPhone ? "bottom_drawer" : config.recorded_media_player_type;
}

export function activityClassificationModeIncludes(
  mode: ActivityClassificationMode,
  classification: "alert" | "detection",
): boolean {
  return (
    mode === "both" ||
    (mode === "alerts" && classification === "alert") ||
    (mode === "detections" && classification === "detection")
  );
}

function normalizePreviewPageConfig(value: unknown): PreviewPageConfig {
  if (value === undefined) return { ...DEFAULT_PREVIEW_PAGE_CONFIG };
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${APP_NAME} preview_page must be an object.`);
  }
  const source = value as Record<string, unknown>;
  const choices = {
    live: ["detection", "alert", "both", "always"],
    highlight: ["off", "alerts", "detections", "both"],
    takeover: ["off", "alerts", "detections", "both"],
    snapshot_interval: [5, 10, 30, 60],
  };
  for (const [key, allowed] of Object.entries(choices)) {
    if (
      source[key] !== undefined &&
      !(allowed as readonly unknown[]).includes(source[key])
    ) {
      throw new Error(`${APP_NAME} preview_page.${key} is invalid.`);
    }
  }
  for (const key of [
    "show_meta",
    "include_groups",
    "start_alert_takeover_on",
  ] as const) {
    if (source[key] !== undefined && typeof source[key] !== "boolean") {
      throw new Error(`${APP_NAME} preview_page.${key} must be a boolean.`);
    }
  }
  const selected = source.camera_groups;
  if (
    selected !== undefined &&
    selected !== null &&
    (!Array.isArray(selected) ||
      selected.length > 4224 ||
      selected.some(
        (id) =>
          typeof id !== "string" ||
          id.length > 1024 ||
          !/^(custom|provider):[A-Za-z0-9:_-]+$/.test(id),
      ))
  )
    throw new Error(
      `${APP_NAME} preview_page.camera_groups must be null or an array of group IDs.`,
    );
  return {
    camera_groups:
      selected === undefined
        ? source.include_groups === false
          ? []
          : null
        : selected === null
          ? null
          : [...new Set(selected as string[])],
    live: (source.live ?? "alert") as PreviewCameraLiveMode,
    highlight: (source.highlight ?? "both") as ActivityHighlightMode,
    takeover: (source.takeover === "off"
      ? "both"
      : (source.takeover ?? "both")) as AlertTakeoverMode,
    // Legacy modes included their initial enabled state; current configs
    // carry an explicit boolean, validated above.
    start_alert_takeover_on: (source.takeover !== "off" &&
      (source.start_alert_takeover_on ??
        source.takeover !== undefined)) as boolean,
    show_meta: source.show_meta !== false,
    snapshot_interval: (source.snapshot_interval ??
      10) as PreviewSnapshotInterval,
  };
}
