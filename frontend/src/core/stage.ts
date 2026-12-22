export const DEFAULT_PREVIEW_STAGE_ID = "default-preview-stage";
export const DEFAULT_FULL_STAGE_ID = "default-stage";
export const DEFAULT_LANDSCAPE_STAGE_ID = "default-landscape-stage";
export const DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID =
  "default-landscape-extended-stage";
export const DEFAULT_MOBILE_FULL_STAGE_ID = "default-mobile-stage";
export const MOBILE_CAMERA_SWITCHER_STAGE_ID = "default-mobile-switcher-stage";
export const DEFAULT_CAMERA_ONLY_STAGE_ID = "standard-camera-stage";
export const DEFAULT_MINIMAL_CAMERA_STAGE_ID = "minimal-camera-stage";

export type StageType = "camera_only" | "full" | "minimal_camera_only";
export type AvailableStageType = StageType;

export function isReversibleStageLayout(id: string): boolean {
  return (
    id === DEFAULT_LANDSCAPE_STAGE_ID ||
    id === DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID
  );
}

export interface ConfiguredStageFlow {
  readonly default: readonly string[];
  readonly phone: readonly string[];
}

export function defaultStageFlow(
  stageType: AvailableStageType,
): ConfiguredStageFlow {
  if (stageType === "full") {
    return {
      default: [DEFAULT_FULL_STAGE_ID, DEFAULT_PREVIEW_STAGE_ID],
      phone: [DEFAULT_MOBILE_FULL_STAGE_ID, DEFAULT_PREVIEW_STAGE_ID],
    };
  }
  const stageId =
    stageType === "camera_only"
      ? DEFAULT_CAMERA_ONLY_STAGE_ID
      : DEFAULT_MINIMAL_CAMERA_STAGE_ID;
  return { default: [stageId], phone: [stageId] };
}

export function stageFlowsEqual(
  left: ConfiguredStageFlow,
  right: ConfiguredStageFlow,
): boolean {
  return (
    arraysEqual(left.default, right.default) &&
    arraysEqual(left.phone, right.phone)
  );
}

function arraysEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}
