export { RecordingDayController } from "./controller";
export type { RecordingDayConfig } from "./controller";

export interface RecordingModuleConfig {
  readonly roundedCorners: boolean;
  readonly shadows: boolean;
  readonly targetModuleId: string;
}

export function validateRecordingConfig(value: unknown): RecordingModuleConfig {
  if (typeof value !== "object" || value === null)
    throw new Error("Recording module configuration must be an object.");
  const source = value as Record<string, unknown>;
  if (typeof source.targetModuleId !== "string" || !source.targetModuleId)
    throw new Error("Recording modules require a target Camera module.");
  return {
    targetModuleId: source.targetModuleId,
    roundedCorners: source.roundedCorners !== false,
    shadows: source.shadows !== false,
  };
}

export { recordingViewStyles } from "./view.styles";
