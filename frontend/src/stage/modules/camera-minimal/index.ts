import { elementEntityIds } from "../../../ui/home-assistant-elements";
import {
  CAMERA_MINIMAL_MODULE_TYPE,
  CAMERA_MINIMAL_TAG,
} from "../../../core/constants";
import { cameraImageUrl } from "../../../core/home-assistant";
import type {
  ActivityHighlightMode,
  CameraLiveMode,
  CameraActivitySensors,
  CameraSnapshotInterval,
  FrigateFallbackTransport,
  HomeAssistantActionConfig,
  LiveConnectionType,
  MinimalCameraMenuPosition,
} from "../../../core/config";
import type { ModuleDefinition } from "../../placeable";
import type { CameraMinimalModule } from "./camera-minimal";

export interface CameraMinimalModuleConfig {
  readonly camera: {
    readonly activitySensors?: CameraActivitySensors;
    readonly connection: LiveConnectionType;
    readonly entityId: string;
    readonly homeAssistantElements?: unknown;
    readonly frigateFallback: FrigateFallbackTransport;
    readonly frigateStream?: string;
    readonly lowLatencyHls: boolean;
    readonly startUnmutedPcTablet: boolean;
    readonly startUnmutedPhone: boolean;
    readonly title: string;
  };
  readonly doubleTapAction: HomeAssistantActionConfig;
  readonly activityHighlightMode: ActivityHighlightMode;
  readonly holdAction: HomeAssistantActionConfig;
  readonly menuPosition: MinimalCameraMenuPosition;
  readonly liveMode: CameraLiveMode;
  readonly snapshotInterval: CameraSnapshotInterval;
  readonly showFullscreenButton: boolean;
  readonly showMuteButton: boolean;
  readonly showPictureInPictureButton: boolean;
  readonly showSourceLabel: boolean;
  readonly showSnapshotButton: boolean;
  readonly tapAction: HomeAssistantActionConfig;
}

let definitionPromise: Promise<void> | undefined;

export const moduleDefinition: ModuleDefinition<CameraMinimalModuleConfig> = {
  contextKeys: [],
  type: CAMERA_MINIMAL_MODULE_TYPE,
  validateConfig: validateMinimalCameraConfig,
  getEntityIds: ({ camera }) => [
    camera.entityId,
    ...elementEntityIds(camera.homeAssistantElements),
  ],
  define() {
    return (definitionPromise ??= import("./camera-minimal").then(
      () => undefined,
    ));
  },
  createElement() {
    return document.createElement(CAMERA_MINIMAL_TAG);
  },
  updateElement(element, config, context) {
    const camera = element as CameraMinimalModule;
    camera.positioningPreview = context.cameraPositioningPreview === true;
    camera.api = context.api;
    camera.hass = context.hass;
    if (context.localize) camera.localize = context.localize;
    camera.available = Boolean(context.hass?.states[config.camera.entityId]);
    camera.camera = {
      ...config.camera,
      posterUrl: cameraImageUrl(context.hass, config.camera.entityId),
    };
    camera.doubleTapAction = config.doubleTapAction;
    camera.activityHighlightMode = config.activityHighlightMode;
    camera.holdAction = config.holdAction;
    camera.menuPosition = config.menuPosition;
    camera.liveMode = camera.positioningPreview ? "always" : config.liveMode;
    camera.snapshotInterval = config.snapshotInterval;
    camera.showFullscreenButton = config.showFullscreenButton;
    camera.showMuteButton = config.showMuteButton;
    camera.showPictureInPictureButton = config.showPictureInPictureButton;
    camera.showSourceLabel = config.showSourceLabel;
    camera.showSnapshotButton = config.showSnapshotButton;
    camera.tapAction = config.tapAction;
  },
};

function validateMinimalCameraConfig(
  value: unknown,
): CameraMinimalModuleConfig {
  if (typeof value !== "object" || value === null) {
    throw new Error("Minimal camera configuration is required.");
  }
  const source = value as Partial<CameraMinimalModuleConfig>;
  if (
    typeof source.camera !== "object" ||
    source.camera === null ||
    typeof source.camera.entityId !== "string"
  ) {
    throw new Error("Minimal camera requires one camera entity.");
  }
  for (const [name, setting] of [
    ["showFullscreenButton", source.showFullscreenButton],
    ["showMuteButton", source.showMuteButton],
    ["showPictureInPictureButton", source.showPictureInPictureButton],
    ["showSourceLabel", source.showSourceLabel],
    ["showSnapshotButton", source.showSnapshotButton],
  ] as const) {
    if (typeof setting !== "boolean") {
      throw new Error(`Minimal camera requires a ${name} setting.`);
    }
  }
  if (
    source.activityHighlightMode !== "off" &&
    source.activityHighlightMode !== "alerts" &&
    source.activityHighlightMode !== "detections" &&
    source.activityHighlightMode !== "both"
  ) {
    throw new Error(
      "Minimal camera requires a valid activityHighlightMode setting.",
    );
  }
  if (
    !["always", "detection", "alert", "both"].includes(
      String(source.liveMode),
    ) ||
    ![5, 10, 30, 60].includes(source.snapshotInterval as number)
  )
    throw new Error(
      "Minimal camera requires valid liveMode and snapshotInterval settings.",
    );
  if (
    source.menuPosition !== "top_left" &&
    source.menuPosition !== "top_right"
  ) {
    throw new Error("Minimal camera requires a valid menuPosition setting.");
  }
  return value as CameraMinimalModuleConfig;
}
