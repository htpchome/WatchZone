import { createDefaultCameraConfig, type CameraConfig } from "../core/config";
import { MAX_CAMERAS } from "../core/constants";

export type AdditionalCameraSelectionIssue =
  "already_configured" | "limit_reached" | "same_as_main";

interface CameraDraftContext {
  readonly baseline?: CameraConfig;
  readonly cameraName: (entityId: string) => string;
  readonly cameras: readonly CameraConfig[];
  readonly draft?: CameraConfig;
  readonly editingCameraIndex?: number;
  readonly secondaryBaseline?: CameraConfig;
  readonly secondaryDraft?: CameraConfig;
}

export function additionalCameraSelectionIssue(
  camera: CameraConfig,
  cameras: readonly CameraConfig[],
  currentSecondaryId?: string,
): AdditionalCameraSelectionIssue | undefined {
  const entityId = camera.additional_camera?.entity_id;
  if (!entityId) return undefined;
  if (entityId === camera.entity_id) return "same_as_main";
  if (
    cameras.some(
      ({ entity_id: configuredId }) =>
        configuredId === entityId && configuredId !== currentSecondaryId,
    )
  ) {
    return "already_configured";
  }
  if (cameras.length >= MAX_CAMERAS && !currentSecondaryId) {
    return "limit_reached";
  }
  return undefined;
}

export function canCommitCameraDraft(context: CameraDraftContext): boolean {
  const { baseline, draft, secondaryBaseline, secondaryDraft } = context;
  if (!draft || !isCameraDraftValid(context)) return false;
  if (!baseline || !cameraConfigEquals(draft, baseline)) return true;
  return Boolean(
    secondaryDraft &&
    (!secondaryBaseline ||
      !cameraConfigEquals(secondaryDraft, secondaryBaseline)),
  );
}

export function createGroupedSecondaryCamera(
  main: CameraConfig,
  entityId: string,
): CameraConfig {
  return {
    ...createDefaultCameraConfig(entityId),
    frigate_fallback: main.frigate_fallback,
    low_latency_hls: main.low_latency_hls,
    start_live_unmuted_pc_tablet: main.start_live_unmuted_pc_tablet,
    start_live_unmuted_phone: main.start_live_unmuted_phone,
  };
}

export function isCameraDraftValid(context: CameraDraftContext): boolean {
  const {
    baseline,
    cameraName,
    cameras,
    draft,
    editingCameraIndex,
    secondaryDraft,
  } = context;
  if (!draft?.entity_id.startsWith("camera.")) return false;
  if (
    cameras.some(
      (camera, index) =>
        camera.entity_id === draft.entity_id && index !== editingCameraIndex,
    )
  ) {
    return false;
  }
  const group = draft.additional_camera;
  if (!group) return true;
  if (
    additionalCameraSelectionIssue(
      draft,
      cameras,
      baseline?.additional_camera?.entity_id,
    ) ||
    !draft.group_name
  ) {
    return false;
  }
  if (secondaryDraft?.entity_id !== group.entity_id) return false;
  const normalizedTitle = draft.group_name.trim().toLocaleLowerCase();
  const memberNames = [
    draft.title || cameraName(draft.entity_id),
    secondaryDraft.title || cameraName(group.entity_id),
  ];
  if (
    memberNames.some(
      (name) => name.trim().toLocaleLowerCase() === normalizedTitle,
    )
  ) {
    return false;
  }
  return !cameras.some(
    (camera, index) =>
      index !== editingCameraIndex &&
      camera.additional_camera &&
      camera.group_name?.trim().toLocaleLowerCase() === normalizedTitle,
  );
}

function cameraConfigEquals(left: CameraConfig, right: CameraConfig): boolean {
  return (
    additionalCameraEqual(left.additional_camera, right.additional_camera) &&
    JSON.stringify(left.activity_sensors) ===
      JSON.stringify(right.activity_sensors) &&
    JSON.stringify(left.home_assistant_elements) ===
      JSON.stringify(right.home_assistant_elements) &&
    left.entity_id === right.entity_id &&
    left.connection === right.connection &&
    left.frigate_fallback === right.frigate_fallback &&
    left.frigate_stream === right.frigate_stream &&
    left.group_name === right.group_name &&
    linkedLightsEqual(left.lights, right.lights) &&
    left.low_latency_hls === right.low_latency_hls &&
    left.ptz_enabled === right.ptz_enabled &&
    left.ptz_entity === right.ptz_entity &&
    left.ptz_optical_zoom === right.ptz_optical_zoom &&
    left.ptz_rotation === right.ptz_rotation &&
    left.start_live_unmuted_pc_tablet === right.start_live_unmuted_pc_tablet &&
    left.start_live_unmuted_phone === right.start_live_unmuted_phone &&
    left.title === right.title &&
    left.two_way_talk_enabled === right.two_way_talk_enabled
  );
}

function additionalCameraEqual(
  left: CameraConfig["additional_camera"],
  right: CameraConfig["additional_camera"],
): boolean {
  return left?.entity_id === right?.entity_id && left?.layout === right?.layout;
}

function linkedLightsEqual(
  left: CameraConfig["lights"],
  right: CameraConfig["lights"],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (value, index) =>
        value.entity_id === right[index]?.entity_id &&
        value.icon === right[index]?.icon,
    )
  );
}
