import type { ReviewItem } from "./reviews";
import type { CameraActivitySensors } from "../core/config";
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

export function normalizeCameraActivitySensors(
  value: unknown,
): CameraActivitySensors {
  const source = value as Partial<CameraActivitySensors> | null;
  const alerts = normalizeActivitySensorIds(source?.alerts);
  const detections = normalizeActivitySensorIds(source?.detections);
  return {
    alerts,
    detections: detections.filter((entityId) => !alerts.includes(entityId)),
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
