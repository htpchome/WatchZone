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

interface ActivitySubscription {
  readonly listeners: Set<(notification: ActivityUpdateNotification) => void>;
  readonly ready: Promise<HomeAssistantUnsubscribe>;
}

const activitySubscriptions = new WeakMap<
  object,
  Map<string, ActivitySubscription>
>();

/** Subscribe to provider-normalized real-time camera activity. */
export async function subscribeActivityUpdates(
  api: HomeAssistantApi,
  entityId: string,
  kind: ActivityUpdateKind,
  callback: (notification: ActivityUpdateNotification) => void,
): Promise<HomeAssistantUnsubscribe> {
  const identity = api.identity ?? api;
  let subscriptions = activitySubscriptions.get(identity);
  if (!subscriptions)
    activitySubscriptions.set(identity, (subscriptions = new Map()));
  const key = `${kind}:${entityId}`;
  let subscription = subscriptions.get(key);
  if (!subscription) {
    const listeners = new Set<
      (notification: ActivityUpdateNotification) => void
    >();
    subscription = {
      listeners,
      ready: Promise.resolve()
        .then(() =>
          api.subscribeMessage(
            (notification: ActivityUpdateNotification) => {
              for (const listener of [...listeners]) listener(notification);
            },
            {
              type: "camera_optics/activity/subscribe",
              entity_id: entityId,
              kind,
            },
            { resubscribe: true },
          ),
        )
        .then((release) =>
          typeof release === "function" ? release : () => undefined,
        ),
    };
    subscriptions.set(key, subscription);
  }
  const listener = (notification: ActivityUpdateNotification) =>
    callback(notification);
  subscription.listeners.add(listener);
  let unsubscribe: HomeAssistantUnsubscribe;
  try {
    unsubscribe = await subscription.ready;
  } catch (error) {
    subscription.listeners.delete(listener);
    if (subscriptions.get(key) === subscription) subscriptions.delete(key);
    throw error;
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    subscription.listeners.delete(listener);
    if (subscription.listeners.size > 0) return;
    if (subscriptions.get(key) === subscription) subscriptions.delete(key);
    unsubscribe();
  };
}
