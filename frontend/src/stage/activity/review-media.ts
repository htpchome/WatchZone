import { getReview, type ReviewItem } from "../../api/reviews";
import {
  activityRecordedMediaRequest,
  type ActivityMediaItem,
} from "../../core/activity-media";
import type { HomeAssistantApi } from "../../core/home-assistant";

/** Normalize Review playback metadata without coupling it to a list or player. */
export function reviewMediaItem(review: ReviewItem, cameraLabel: string) {
  return {
    id: review.id,
    cameraLabel,
    classification: review.classification,
    downloadUrl: review.download_url ?? review.clip_url,
    downloadFilename: `${review.camera}-${Math.floor(review.start_time)}.mp4`,
    startTime: review.start_time,
    endTime: review.end_time,
    mediaStartTime: review.media_start_time,
    mediaEndTime: review.media_end_time,
    objectLabels: [...review.labels, ...review.sub_labels],
    playbackSources: review.playback_sources,
    preferredTransport: review.preferred_transport,
    ...(review.score !== null ? { score: review.score } : {}),
    snapshotUrl: review.snapshot_url,
    thumbnailUrl: review.thumbnail_url,
    zones: review.zones,
  } satisfies ActivityMediaItem;
}

export async function loadReviewRecording(
  api: HomeAssistantApi,
  entityId: string,
  reviewId: string,
  cameraLabel: string,
) {
  const review = await getReview(api, entityId, reviewId);
  if (review?.id === reviewId)
    return activityRecordedMediaRequest(
      reviewMediaItem(review, cameraLabel),
      "video",
      "review",
      api,
    );
}
