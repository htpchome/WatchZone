import type { ReviewItem } from "./reviews";
import type {
  ActivitySensorHoldSeconds,
  CameraActivitySensors,
} from "../core/config";
import type {
  HomeAssistantApi,
  HomeAssistantUnsubscribe,
} from "../core/home-assistant";

export type ActivityUpdateKind = "events" | "reviews";

export interface ActivityUpdateNotification {
  readonly cameraName: string;
  readonly classification?: "alert" | "detection";
  readonly id?: string;
  readonly phase?: "end" | "new" | "update";
  readonly sensor?: boolean;
  readonly sensorActiveIds?: readonly string[];
  readonly review?: ReviewItem;
  readonly topic: ActivityUpdateKind;
}

export const ACTIVITY_SENSOR_HOLD_OPTIONS = [5, 10, 20, 30] as const;
export const DEFAULT_ACTIVITY_SENSOR_HOLD_SECONDS = 10;

export function normalizeActivitySensorHoldSeconds(
  value: unknown,
): ActivitySensorHoldSeconds {
  return (
    ACTIVITY_SENSOR_HOLD_OPTIONS.find((seconds) => seconds === value) ??
    DEFAULT_ACTIVITY_SENSOR_HOLD_SECONDS
  );
}

export function normalizeCameraActivitySensors(
  value: unknown,
): CameraActivitySensors {
  const source = value as Partial<CameraActivitySensors> | null;
  const alerts = normalizeActivitySensorIds(source?.alerts);
  const detections = normalizeActivitySensorIds(source?.detections);
  const alertHold = normalizeActivitySensorHoldSeconds(
    source?.alert_hold_seconds,
  );
  const detectionHold = normalizeActivitySensorHoldSeconds(
    source?.detection_hold_seconds,
  );
  return {
    alerts,
    detections: detections.filter((entityId) => !alerts.includes(entityId)),
    ...(alertHold === DEFAULT_ACTIVITY_SENSOR_HOLD_SECONDS
      ? {}
      : { alert_hold_seconds: alertHold }),
    ...(detectionHold === DEFAULT_ACTIVITY_SENSOR_HOLD_SECONDS
      ? {}
      : { detection_hold_seconds: detectionHold }),
  };
}

function normalizeActivitySensorIds(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter(
          (id) =>
            typeof id === "string" && /^binary_sensor\.[a-z0-9_]+$/.test(id),
        )
        .slice(0, 64)
    : [];
}

/** Subscribe to provider-normalized real-time camera activity. */
export async function subscribeActivityUpdates(
  api: HomeAssistantApi,
  entityId: string,
  kind: ActivityUpdateKind,
  callback: (notification: ActivityUpdateNotification) => void,
  sensors?: CameraActivitySensors | true,
): Promise<HomeAssistantUnsubscribe> {
  let unsubscribe: HomeAssistantUnsubscribe | undefined;
  try {
    unsubscribe = await api.subscribeMessage(
      callback,
      {
        type: "camera_optics/activity/subscribe",
        entity_id: entityId,
        kind,
        ...(sensors === undefined
          ? {}
          : {
              sensors:
                sensors === true
                  ? true
                  : normalizeCameraActivitySensors(sensors),
            }),
      },
      { resubscribe: true },
    );
  } catch (error) {
    if (
      typeof error !== "object" ||
      error === null ||
      !("code" in error) ||
      error.code !== "activity_unsupported"
    ) {
      throw error;
    }
  }
  return typeof unsubscribe === "function" ? unsubscribe : () => undefined;
}
