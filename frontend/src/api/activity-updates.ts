import type { ReviewItem } from "./reviews";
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
  readonly review?: ReviewItem;
  readonly topic: ActivityUpdateKind;
}

/** Subscribe to provider-normalized real-time camera activity. */
export async function subscribeActivityUpdates(
  api: HomeAssistantApi,
  entityId: string,
  kind: ActivityUpdateKind,
  callback: (notification: ActivityUpdateNotification) => void,
): Promise<HomeAssistantUnsubscribe> {
  let unsubscribe: HomeAssistantUnsubscribe | undefined;
  try {
    unsubscribe = await api.subscribeMessage(
      callback,
      {
        type: "camera_optics/activity/subscribe",
        entity_id: entityId,
        kind,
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
