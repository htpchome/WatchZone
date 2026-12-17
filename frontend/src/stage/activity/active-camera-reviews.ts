import { activityClassificationModeIncludes } from "./classification";
import type { ReactiveControllerHost } from "lit";
import { listReviews, type ReviewItem } from "../../api/reviews";
import { type ReviewDisplayMode } from "../../core/config";
import { resolvedHomeAssistantTimeZone } from "../../core/date-time";
import type { HomeAssistantApi } from "../../core/home-assistant";
import type { CameraSelectionContext } from "../camera-selection-context";
import { ActiveCameraActivityController } from "./active-camera-activity.controller";

interface ReviewActivityContext {
  readonly api?: HomeAssistantApi;
  readonly allCameras?: boolean;
  readonly cameraSelection?: CameraSelectionContext;
  readonly classification: ReviewDisplayMode;
  readonly historyDays: number;
  readonly minimumPageSize?: number;
  readonly selectedDate?: string;
  readonly targetModuleId: string;
}

export function activeCameraReviews(
  host: ReactiveControllerHost,
  context: () => ReviewActivityContext,
  onError: () => void,
): ActiveCameraActivityController<ReviewItem> {
  const includes = (review: ReviewItem) =>
    activityClassificationModeIncludes(
      context().classification,
      review.classification,
    );
  const activity: ActiveCameraActivityController<ReviewItem> =
    new ActiveCameraActivityController(
      host,
      () => {
        const { classification, ...scope } = context();
        return {
          ...scope,
          classification:
            classification === "alerts"
              ? "alert"
              : classification === "detections"
                ? "detection"
                : undefined,
          timezone: resolvedHomeAssistantTimeZone(scope.api?.locale),
        };
      },
      listReviews,
      onError,
      "reviews",
      ({ review }) =>
        review &&
        (includes(review) || activity.items.some(({ id }) => id === review.id))
          ? review
          : undefined,
      ({ activeReviews }) => (activeReviews ?? []).filter(includes),
      reconcileReview,
    );
  return activity;
}

function reconcileReview(
  current: ReviewItem,
  incoming: ReviewItem,
): ReviewItem {
  if (current.end_time === null) return incoming;
  // A stale list response can arrive after the end notification. A later
  // summary of that same completion can also lack the detail already loaded.
  if (
    incoming.end_time === null ||
    (incoming.end_time === current.end_time &&
      !incoming.playback_sources.length &&
      current.playback_sources.length)
  )
    return current;
  return incoming;
}
