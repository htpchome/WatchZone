import {
  APP_NAME,
  CARD_TYPE,
  DEFAULT_CARD_HEIGHT_MODE,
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
  DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID,
  DEFAULT_LANDSCAPE_STAGE_ID,
  DEFAULT_MOBILE_FULL_STAGE_ID,
  MOBILE_CAMERA_SWITCHER_STAGE_ID,
  DEFAULT_PREVIEW_STAGE_ID,
  defaultStageFlow,
  isReversibleStageLayout,
  type AvailableStageType,
  type ConfiguredStageFlow,
} from "./stage";

export const DEFAULT_ENABLED_CARD_FLAGS = [
  "preview_camera_rounded_corners",
  "preview_camera_rounded_corners_phone",
  "preview_camera_shadows",
  "preview_camera_shadows_phone",
  "display_event_type_badges",
  "display_object_badges",
  "display_zone",
  "camera_bar_rounded_corners",
  "camera_bar_rounded_corners_phone",
  "camera_bar_shadows",
  "camera_bar_shadows_phone",
  "event_rounded_corners",
  "event_rounded_corners_phone",
  "event_shadows",
  "event_shadows_phone",
  "rounded_outer_corners",
  "outer_shadows",
  "outer_padding",
  "minimal_camera_show_fullscreen_button",
  "minimal_camera_show_mute_button",
  "minimal_camera_show_pip_button",
  "minimal_camera_show_source_label",
  "minimal_camera_show_snapshot_button",
  "view_timelapse_on_thumbnail_hover",
  "latest_ribbon_bounding_boxes",
  "edge_to_edge_phone",
] as const;

export const DEFAULT_DISABLED_CARD_FLAGS = [
  "camera_rounded_corners_phone",
  "camera_shadows_phone",
  "camera_switcher_overlay",
  "mobile_data_saving",
  "outer_padding_phone",
  "outer_shadows_phone",
  "rounded_outer_corners_phone",
  "start_alert_takeover_on",
  "use_theme_video_background",
] as const;

export interface LinkedLightConfig {
  readonly entity_id: string;
  readonly icon?: string;
}

export type LiveConnectionType = "home_assistant" | "frigate_go2rtc";
export type FrigateFallbackTransport = "hls" | "mse";
export type CameraOnlyCarousel =
  "none" | "overlay" | "side_drawer" | "bottom_drawer";
export type LiveOverlayButtonsPosition = "left" | "right";
export type LatestRibbonPosition = "none" | "above" | "below";
export type LatestRibbonData = "active_camera" | "all_cameras";
export type LatestRibbonSize = "small" | "medium" | "large";
export type PtzOverlayControl = "none" | "overlay" | "side_drawer";
export type SlideTransition = "none" | "slide" | "fade";
export type SlideAdvanceSeconds = 5 | 10 | 20 | 30;
export type ActivityClassificationMode =
  "off" | "alerts" | "detections" | "both";
export type ReviewDisplayMode = Exclude<ActivityClassificationMode, "off">;
export type ActivityHighlightMode = ActivityClassificationMode;
export type AlertTakeoverMode = ActivityClassificationMode;
export type AdditionalCameraLayout = "side_by_side" | "stacked";
export type MinimalCameraMenuPosition = "top_left" | "top_right";
export type CardHeightMode = "auto" | "fit_viewport" | "fill_container";
export type RecordedMediaPlayerType =
  "draggable" | "bottom_drawer" | "video_overlay";
export type CameraLiveMode = "detection" | "alert" | "both" | "always";
export type CameraSnapshotInterval = 5 | 10 | 30 | 60;
export const LIVE_SNAPSHOT_INTERVALS = [1, 2, 5, 10, 30] as const;
export type LiveSnapshotInterval = (typeof LIVE_SNAPSHOT_INTERVALS)[number];
export const DEFAULT_LIVE_SNAPSHOT_INTERVAL = 10;
export const PREVIEW_GRID_MAX_COLUMNS = 8;
export const PREVIEW_GRID_PHONE_MAX_COLUMNS = 2;
export const PREVIEW_GRID_NARROW_MAX_COLUMNS = 3;

export interface PreviewPageConfig {
  readonly camera_groups: readonly string[] | null;
  readonly grid_columns: number;
  readonly grid_columns_phone: number;
  readonly live: CameraLiveMode;
  readonly show_meta: boolean;
  readonly snapshot_interval: CameraSnapshotInterval;
}

export const DEFAULT_PREVIEW_PAGE_CONFIG: PreviewPageConfig = {
  camera_groups: null,
  grid_columns: 4,
  grid_columns_phone: 2,
  live: "alert",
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

export interface CameraActivitySensors {
  readonly alerts: readonly string[];
  readonly detections: readonly string[];
  readonly alert_hold_seconds?: ActivitySensorHoldSeconds;
  readonly detection_hold_seconds?: ActivitySensorHoldSeconds;
}

export type ActivitySensorHoldSeconds = 5 | 10 | 20 | 30;

export interface CameraConfig {
  readonly activity_sensors?: CameraActivitySensors;
  /** HA-owned content; validated by the lazy elements boundary before rendering. */
  readonly home_assistant_elements?: unknown;
  readonly additional_camera?: AdditionalCameraConfig;
  readonly connection: LiveConnectionType;
  readonly entity_id: string;
  readonly frigate_fallback: FrigateFallbackTransport;
  readonly frigate_stream?: string;
  readonly group_name?: string;
  readonly lights: readonly LinkedLightConfig[];
  readonly low_latency_hls: boolean;
  readonly ptz_enabled: boolean;
  readonly ptz_entity?: string;
  readonly ptz_optical_zoom: boolean;
  readonly ptz_rotation: PtzControlRotation;
  readonly start_live_unmuted_pc_tablet: boolean;
  readonly start_live_unmuted_phone: boolean;
  readonly title: string;
  readonly two_way_talk_enabled: boolean;
}

export const PTZ_CONTROL_ROTATIONS = [0, 90, 180, 270] as const;
export type PtzControlRotation = (typeof PTZ_CONTROL_ROTATIONS)[number];

export interface CardConfig {
  readonly card_height_mode: CardHeightMode;
  readonly card_height_mode_phone: CardHeightMode;
  readonly camera_switcher_overlay: boolean;
  readonly camera_switcher_style: "full" | "icon";
  readonly camera_only_carousel: CameraOnlyCarousel;
  readonly latest_ribbon_position: LatestRibbonPosition;
  readonly latest_ribbon_data: LatestRibbonData;
  readonly latest_ribbon_bounding_boxes: boolean;
  readonly latest_ribbon_size: LatestRibbonSize;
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
  readonly review_display: ReviewDisplayMode;
  readonly alert_detection_thumbnail_outline: ActivityClassificationMode;
  readonly alert_detection_takeover: AlertTakeoverMode;
  readonly minimal_camera_show_fullscreen_button: boolean;
  readonly minimal_camera_menu_position: MinimalCameraMenuPosition;
  readonly minimal_camera_live: CameraLiveMode;
  readonly minimal_camera_snapshot_interval: CameraSnapshotInterval;
  readonly minimal_camera_show_mute_button: boolean;
  readonly minimal_camera_show_pip_button: boolean;
  readonly minimal_camera_show_source_label: boolean;
  readonly minimal_camera_show_snapshot_button: boolean;
  readonly preview_page: PreviewPageConfig;
  readonly live_media_player_overlay_buttons_position: LiveOverlayButtonsPosition;
  readonly ptz_overlay_control: PtzOverlayControl;
  readonly recorded_media_player_type: RecordedMediaPlayerType;
  readonly slide_transition: SlideTransition;
  readonly slide_advance_time: SlideAdvanceSeconds;
  readonly live_snapshot_interval: LiveSnapshotInterval;
  readonly start_alert_takeover_on: boolean;
  readonly stage_flow: ConfiguredStageFlow;
  readonly reversed_stage_layouts?: readonly string[];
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

const explicitConfigKeys = new WeakMap<object, readonly string[]>();
const ACTIVITY_CLASSIFICATION_MODES = ["off", "alerts", "detections", "both"];

export function hasExplicitConfigKey(value: unknown, key: string): boolean {
  if (typeof value !== "object" || value === null) return false;
  return (explicitConfigKeys.get(value) ?? Object.keys(value)).includes(key);
}

export function normalizeCardConfig(value: unknown): CardConfig {
  if (typeof value !== "object" || value === null) {
    throw new Error(`${APP_NAME} card configuration must be an object.`);
  }
  const source = { ...(value as Record<string, unknown>) };
  if (
    source.ptz_overlay_control === "start_closed" ||
    source.ptz_overlay_control === "start_open"
  )
    source.ptz_overlay_control = "overlay";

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

  const cameras = normalizeCameras(source);
  const eventHistoryDays = source.event_history_days;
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
  for (const key of [
    "alert_detection_highlight",
    "alert_detection_thumbnail_outline",
    "alert_detection_takeover",
  ] as const) {
    if (
      source[key] !== undefined &&
      !ACTIVITY_CLASSIFICATION_MODES.includes(source[key] as string)
    )
      throw new Error(
        `${APP_NAME} ${key} must be off, alerts, detections, or both.`,
      );
  }
  const normalized: Record<string, unknown> = {
    ...source,
    cameras,
    preview_page: normalizePreviewPageConfig(source.preview_page),
    stage_flow: stageFlow,
    reversed_stage_layouts: normalizeReversedStageLayouts(
      source.reversed_stage_layouts,
    ),
    stage_type: stageType,
    tap_action: tapAction,
    hold_action: holdAction,
    double_tap_action: doubleTapAction,
    type: CARD_TYPE,
    title,
  };
  for (const key of ["card_height_mode", "card_height_mode_phone"] as const) {
    const mode =
      source[key] === undefined ? DEFAULT_CARD_HEIGHT_MODE : source[key];
    if (mode !== "auto" && mode !== "fit_viewport" && mode !== "fill_container")
      throw new Error(
        `${APP_NAME} ${key} must be auto, fit_viewport, or fill_container.`,
      );
    normalized[key] = mode;
  }
  for (const legacyKey of [
    "camera_entity",
    "companion_rotate_action",
    "low_latency_hls",
    "start_live_unmuted_pc_tablet",
    "start_live_unmuted_phone",
  ]) {
    delete normalized[legacyKey];
  }
  for (const [keys, fallback] of [
    [DEFAULT_DISABLED_CARD_FLAGS, false],
    [DEFAULT_ENABLED_CARD_FLAGS, true],
    [
      [
        "camera_rounded_corners",
        "camera_shadows",
        "highlight_camera_on_activity",
      ],
      undefined,
    ],
  ] as const) {
    for (const key of keys) {
      const supplied = source[key];
      if (key in source && typeof supplied !== "boolean")
        throw new Error(`${APP_NAME} ${key} must be a boolean.`);
      if (fallback !== undefined) normalized[key] = supplied ?? fallback;
    }
  }
  normalized.camera_rounded_corners = moduleAppearanceValue(
    source,
    "camera_rounded_corners",
  );
  normalized.camera_shadows = moduleAppearanceValue(source, "camera_shadows");
  normalized.event_history_days =
    eventHistoryDays ?? DEFAULT_EVENT_HISTORY_DAYS;
  const highlight = source.alert_detection_highlight;
  normalized.alert_detection_highlight =
    highlight === undefined || highlight === "both"
      ? source.highlight_camera_on_activity === false
        ? "off"
        : "both"
      : highlight;
  normalized.alert_detection_thumbnail_outline =
    source.alert_detection_thumbnail_outline ?? "both";
  delete normalized.highlight_camera_on_activity;
  const takeover = source.alert_detection_takeover;
  if (takeover === "off") normalized.start_alert_takeover_on = false;
  normalized.alert_detection_takeover =
    takeover === "off" ? "both" : (takeover ?? "both");
  for (const [key, fallback, choices, suffix = ""] of [
    [
      "minimal_camera_live",
      "always",
      ["detection", "alert", "both", "always"],
      null,
    ],
    ["minimal_camera_snapshot_interval", 10, [5, 10, 30, 60], null],
    [
      "minimal_camera_menu_position",
      "top_left",
      ["top_left", "top_right"],
      null,
    ],
    ["review_display", "both", ["alerts", "detections", "both"]],
    ["latest_ribbon_position", "none", ["none", "above", "below"]],
    ["latest_ribbon_data", "all_cameras", ["active_camera", "all_cameras"]],
    ["latest_ribbon_size", "medium", ["small", "medium", "large"]],
    ["camera_switcher_style", "full", ["full", "icon"]],
    ["live_media_player_overlay_buttons_position", "right", ["left", "right"]],
    ["ptz_overlay_control", "overlay", ["none", "overlay", "side_drawer"]],
    [
      "camera_only_carousel",
      "overlay",
      ["none", "overlay", "side_drawer", "bottom_drawer"],
    ],
    [
      "recorded_media_player_type",
      "draggable",
      ["draggable", "bottom_drawer", "video_overlay"],
    ],
    ["slide_transition", "slide", ["none", "slide", "fade"]],
    ["slide_advance_time", 10, [5, 10, 20, 30], " seconds"],
    [
      "live_snapshot_interval",
      DEFAULT_LIVE_SNAPSHOT_INTERVAL,
      LIVE_SNAPSHOT_INTERVALS,
      null,
    ],
  ] as const) {
    const value = source[key] === undefined ? fallback : source[key];
    if (!(choices as readonly unknown[]).includes(value)) {
      const requirement =
        suffix === null
          ? "is invalid"
          : `must be ${choices.slice(0, -1).join(", ")}, or ${choices.at(-1)}${suffix}`;
      throw new Error(`${APP_NAME} ${key} ${requirement}.`);
    }
    normalized[key] = value;
  }
  if (
    stageType === "minimal_camera_only" &&
    normalized.recorded_media_player_type === "video_overlay"
  ) {
    normalized.recorded_media_player_type = "draggable";
  }
  delete normalized.edge_to_edge_non_phone;
  const config = normalized as CardConfig;
  explicitConfigKeys.set(
    config,
    explicitConfigKeys.get(value) ?? Object.keys(source),
  );
  return config;
}

const CAMERA_BOOLEAN_DEFAULTS = {
  low_latency_hls: true,
  ptz_enabled: false,
  ptz_optical_zoom: false,
  start_live_unmuted_pc_tablet: false,
  start_live_unmuted_phone: false,
  two_way_talk_enabled: false,
};

export function createDefaultCameraConfig(entityId = ""): CameraConfig {
  return {
    connection: "home_assistant",
    entity_id: entityId,
    frigate_fallback: "mse",
    lights: [],
    ...CAMERA_BOOLEAN_DEFAULTS,
    ptz_rotation: 0,
    title: "",
  };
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
  const defaults = createDefaultCameraConfig(source.entity_id.trim());
  if (
    source.ptz_entity !== undefined &&
    (typeof source.ptz_entity !== "string" ||
      !/^camera\.[a-z0-9_]+$/.test(source.ptz_entity))
  ) {
    throw new Error(
      `${APP_NAME} camera ${index + 1} ptz_entity must be a camera entity.`,
    );
  }
  const lights = normalizeLights(source, index);
  for (const [key, choices] of [
    ["connection", ["home_assistant", "frigate_go2rtc"]],
    ["frigate_fallback", ["mse", "hls"]],
    ["ptz_rotation", PTZ_CONTROL_ROTATIONS],
  ] as const) {
    if (
      source[key] !== undefined &&
      !(choices as readonly unknown[]).includes(source[key])
    )
      throw new Error(
        `${APP_NAME} camera ${index + 1} ${key} must be ${choices.join(", ")}.`,
      );
  }
  const booleanOptions = { ...CAMERA_BOOLEAN_DEFAULTS };
  for (const key of Object.keys(
    booleanOptions,
  ) as (keyof typeof booleanOptions)[]) {
    const option = source[key];
    if (option === undefined) continue;
    if (typeof option !== "boolean") {
      throw new Error(
        `${APP_NAME} camera ${index + 1} ${key} must be a boolean.`,
      );
    }
    booleanOptions[key] = option;
  }
  for (const key of ["title", "group_name"] as const) {
    if (source[key] !== undefined && typeof source[key] !== "string") {
      throw new Error(
        `${APP_NAME} camera ${index + 1} ${key} must be a string.`,
      );
    }
  }
  const hasAdditionalCamera = source.additional_camera !== undefined;
  const legacyGroupTitle = (
    source.additional_camera as Record<string, unknown> | undefined
  )?.title;
  const explicitGroupName = source.group_name as string | undefined;
  const title = (source.title as string | undefined) ?? defaults.title;
  const groupName = hasAdditionalCamera
    ? normalizeCameraTitle(
        explicitGroupName ??
          (typeof legacyGroupTitle === "string" ? legacyGroupTitle : title),
      )
    : undefined;
  const cameraTitle =
    hasAdditionalCamera && explicitGroupName === undefined
      ? defaults.title
      : normalizeCameraTitle(title);
  return {
    activity_sensors: source.activity_sensors as
      CameraActivitySensors | undefined,
    ...(source.home_assistant_elements === undefined
      ? {}
      : { home_assistant_elements: source.home_assistant_elements }),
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
    ...booleanOptions,
    ...(typeof source.ptz_entity === "string"
      ? { ptz_entity: source.ptz_entity }
      : {}),
    ptz_rotation: (source.ptz_rotation ?? 0) as PtzControlRotation,
    title: cameraTitle,
  };
}

function normalizeAdditionalCamera(
  value: unknown,
  cameraIndex: number,
): AdditionalCameraConfig {
  if (typeof value !== "object" || value === null) {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} second lens must be an object.`,
    );
  }
  const source = value as Record<string, unknown>;
  if (
    typeof source.entity_id !== "string" ||
    !source.entity_id.trim().startsWith("camera.")
  ) {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} second lens must use a camera entity.`,
    );
  }
  if (source.layout !== "side_by_side" && source.layout !== "stacked") {
    throw new Error(
      `${APP_NAME} camera ${cameraIndex + 1} second lens layout must be side_by_side or stacked.`,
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
        `${APP_NAME} second lenses must reference another configured camera.`,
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
    ![
      "assist",
      "open-live-view",
      "more-info",
      "navigate",
      "none",
      "perform-action",
      "toggle",
      "url",
    ].includes(action as string)
  ) {
    throw new Error(`${APP_NAME} interaction action is not supported.`);
  }
  return { ...source, action } as HomeAssistantActionConfig;
}

function normalizeStageFlow(
  value: unknown,
  stageType: AvailableStageType,
): ConfiguredStageFlow {
  if (stageType !== "full" || value === undefined)
    return defaultStageFlow(stageType);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${APP_NAME} stage_flow must be an object.`);
  }
  const source = value as Record<string, unknown>;
  return {
    default: normalizeStageFlowEntries(source.default, "default"),
    phone: normalizeStageFlowEntries(source.phone, "phone"),
  };
}

function normalizeReversedStageLayouts(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (
    !Array.isArray(value) ||
    !value.every((id) => typeof id === "string" && isReversibleStageLayout(id))
  )
    throw new Error(
      `${APP_NAME} reversed_stage_layouts must contain Landscape stage IDs.`,
    );
  return value.length ? [...new Set<string>(value)].sort() : undefined;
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
  const selected = ids.find((id) => id !== DEFAULT_PREVIEW_STAGE_ID);
  if (!selected) {
    throw new Error(`${APP_NAME} Preview requires a Full Stage layout.`);
  }
  const hasPreview =
    profile === "phone"
      ? selected === DEFAULT_MOBILE_FULL_STAGE_ID ||
        selected === MOBILE_CAMERA_SWITCHER_STAGE_ID
      : selected === DEFAULT_FULL_STAGE_ID ||
        selected === DEFAULT_LANDSCAPE_STAGE_ID ||
        selected === DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID;
  if (hasPreview) return [selected, DEFAULT_PREVIEW_STAGE_ID];
  if (ids.includes(DEFAULT_PREVIEW_STAGE_ID))
    throw new Error(`${APP_NAME} Preview requires a Full Stage layout.`);
  return [selected];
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

function normalizePreviewPageConfig(value: unknown): PreviewPageConfig {
  if (value === undefined) return { ...DEFAULT_PREVIEW_PAGE_CONFIG };
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${APP_NAME} preview_page must be an object.`);
  }
  const source = value as Record<string, unknown>;
  const gridColumns = (
    key: "grid_columns" | "grid_columns_phone",
    max: number,
  ): number => {
    const columns = source[key];
    if (columns === undefined) return DEFAULT_PREVIEW_PAGE_CONFIG[key];
    if (
      typeof columns !== "number" ||
      !Number.isInteger(columns) ||
      columns < 1 ||
      columns > max
    ) {
      throw new Error(
        `${APP_NAME} preview_page.${key} must be an integer from 1 to ${max}.`,
      );
    }
    return columns;
  };
  const choices = {
    live: ["detection", "alert", "both", "always"],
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
  for (const key of ["show_meta", "include_groups"] as const) {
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
    grid_columns: gridColumns("grid_columns", PREVIEW_GRID_MAX_COLUMNS),
    grid_columns_phone: gridColumns(
      "grid_columns_phone",
      PREVIEW_GRID_PHONE_MAX_COLUMNS,
    ),
    live: (source.live ?? "alert") as CameraLiveMode,
    show_meta: source.show_meta !== false,
    snapshot_interval: (source.snapshot_interval ??
      10) as CameraSnapshotInterval,
  };
}
