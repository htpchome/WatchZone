export { RecordingDayController } from "./controller";
export type { RecordingDayConfig } from "./controller";

export interface RecordingModuleConfig {
  readonly roundedCorners: boolean;
  readonly shadows: boolean;
  readonly targetModuleId: string;
  readonly presentation?: "thumbnail";
}

export function validateRecordingConfig(value: unknown): RecordingModuleConfig {
  if (typeof value !== "object" || value === null)
    throw new Error("Recording module configuration must be an object.");
  const source = value as Record<string, unknown>;
  if (typeof source.targetModuleId !== "string" || !source.targetModuleId)
    throw new Error("Recording modules require a target Camera module.");
  if (
    source.presentation !== undefined &&
    source.presentation !== "thumbnail"
  ) {
    throw new Error(
      "Recording module presentation must be thumbnail when supplied.",
    );
  }
  return {
    ...(source.presentation === "thumbnail"
      ? { presentation: "thumbnail" as const }
      : {}),
    targetModuleId: source.targetModuleId,
    roundedCorners: source.roundedCorners !== false,
    shadows: source.shadows !== false,
  };
}

export { recordingViewStyles } from "./view.styles";
