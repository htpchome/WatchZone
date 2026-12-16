import type { ActivityClassificationMode } from "../../core/config";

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
