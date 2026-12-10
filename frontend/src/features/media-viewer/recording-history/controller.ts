import { listEvents, type EventItem } from "../../../api/events";
import {
  listRecordingTimeline,
  type RecordingTimelineWindow,
} from "../../../api/recordings";
import {
  getReviewTrackingDetails,
  listReviews,
  type ReviewItem,
  type ReviewTrackingDetails,
} from "../../../api/reviews";
import { resolvedHomeAssistantTimeZone } from "../../../core/date-time";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import type { RecordingHistorySnapshot } from "../../../core/recording-history";
import { RecordingAvailabilityWindow } from "./availability";

/** Owns bounded history queries; the calling Recordings module still owns the day. */
export class RecordingHistoryController {
  public readonly availability: RecordingAvailabilityWindow;
  public timeline?: RecordingTimelineWindow;
  public reviews: readonly ReviewItem[] = [];
  public events: readonly EventItem[] = [];
  public eventsLoading = false;
  public eventsFailed = false;
  public eventsHasMore = false;
  private _eventsBefore?: number;
  public reviewsLoading = false;
  public reviewsFailed = false;
  public hasMore = false;
  public details = new Map<string, ReviewTrackingDetails>();
  public detailsLoading = new Set<string>();
  public detailsFailed = new Set<string>();
  private _scope = "";
  private _generation = 0;
  private _timelineGeneration = 0;
  private _timelineKey = "";
  private _timelineBusy = false;
  private _pendingTimeline?: Parameters<typeof listRecordingTimeline>[2] & {
    entityId: string;
    generation: number;
  };
  private _before?: number;
  private _snapshot?: RecordingHistorySnapshot;

  public constructor(
    private readonly _api: () => HomeAssistantApi | undefined,
    private readonly _changed: () => void,
  ) {
    this.availability = new RecordingAvailabilityWindow(
      this._api,
      this._changed,
    );
  }

  public configure(
    snapshot: RecordingHistorySnapshot,
    timestamp?: number,
  ): void {
    this.availability.configure(snapshot, timestamp);
    this._snapshot = snapshot;
    const scope = `${snapshot.entityId}:${snapshot.selectedDate}`;
    if (scope === this._scope) return;
    this._generation += 1;
    this._timelineGeneration += 1;
    this._scope = scope;
    this._timelineKey = "";
    this._pendingTimeline = undefined;
    this.timeline = undefined;
    this.reviews = [];
    this.reviewsFailed = false;
    this.reviewsLoading = false;
    this.hasMore = false;
    this._before = undefined;
    this.details.clear();
    this.detailsLoading.clear();
    this.detailsFailed.clear();
    void this.loadReviews();
  }

  public configureEvents(snapshot: RecordingHistorySnapshot): void {
    this._snapshot = snapshot;
    const scope = `events:${snapshot.entityId}:${snapshot.selectedDate}`;
    if (scope === this._scope) return;
    this._scope = scope;
    this._generation++;
    this.events = [];
    this.eventsLoading = false;
    this.eventsFailed = false;
    this.eventsHasMore = false;
    this._eventsBefore = undefined;
    void this.loadEvents();
  }

  public async loadEvents(): Promise<void> {
    const api = this._api(),
      snapshot = this._snapshot;
    if (!api || !snapshot || this.eventsLoading) return;
    const generation = this._generation;
    this.eventsLoading = true;
    this.eventsFailed = false;
    this._changed();
    try {
      const page = await listEvents(api, snapshot.entityId, {
        selectedDate: snapshot.selectedDate,
        timezone: resolvedHomeAssistantTimeZone(api.locale),
        historyDays: 1,
        before: this._eventsBefore,
        limit: 50,
      });
      if (generation !== this._generation) return;
      this.events = [
        ...new Map(
          [...this.events, ...page.items].map((event) => [event.id, event]),
        ).values(),
      ];
      this.eventsHasMore = page.hasMore;
      this._eventsBefore = page.nextBefore;
    } catch {
      if (generation === this._generation) this.eventsFailed = true;
    } finally {
      if (generation === this._generation) {
        this.eventsLoading = false;
        this._changed();
      }
    }
  }

  public async loadReviews(): Promise<void> {
    const api = this._api(),
      snapshot = this._snapshot;
    if (!api || !snapshot || this.reviewsLoading) return;
    const generation = this._generation;
    this.reviewsLoading = true;
    this.reviewsFailed = false;
    this._changed();
    try {
      const page = await listReviews(api, snapshot.entityId, {
        selectedDate: snapshot.selectedDate,
        timezone: resolvedHomeAssistantTimeZone(api.locale),
        historyDays: 1,
        before: this._before,
        limit: 50,
      });
      if (generation !== this._generation) return;
      this.reviews = [
        ...new Map(
          [...this.reviews, ...page.items].map((item) => [item.id, item]),
        ).values(),
      ];
      this.hasMore = page.hasMore;
      this._before = page.nextBefore;
    } catch {
      if (generation === this._generation) this.reviewsFailed = true;
    } finally {
      if (generation === this._generation) {
        this.reviewsLoading = false;
        this._changed();
      }
    }
  }

  public async loadTimeline(
    startTime: number,
    endTime: number,
    scaleSeconds: number,
    previewTime: number,
  ): Promise<void> {
    const api = this._api(),
      snapshot = this._snapshot;
    if (!api || !snapshot || endTime <= startTime) return;
    // MP4 preview metadata spans hours; only the recent image index follows the pointer.
    const frameBucket = Math.floor(previewTime / 240);
    const key = `${this._scope}:${startTime}:${endTime}:${scaleSeconds}:${frameBucket}`;
    if (key === this._timelineKey) return;
    this._timelineKey = key;
    this._pendingTimeline = {
      entityId: snapshot.entityId,
      generation: ++this._timelineGeneration,
      startTime,
      endTime,
      scaleSeconds,
      previewTime,
    };
    if (this._timelineBusy) return;
    this._timelineBusy = true;
    try {
      while (this._pendingTimeline) {
        const pending = this._pendingTimeline;
        this._pendingTimeline = undefined;
        try {
          const timeline = await listRecordingTimeline(
            api,
            pending.entityId,
            pending,
          );
          if (pending.generation === this._timelineGeneration) {
            this.timeline = timeline;
            this._changed();
          }
        } catch {
          if (pending.generation === this._timelineGeneration) {
            this.timeline = {
              motion_status: "error",
              preview_status: "error",
              motion: [],
              previews: [],
            };
            this._changed();
          }
        }
      }
    } finally {
      this._timelineBusy = false;
    }
  }

  public async loadDetails(review: ReviewItem): Promise<void> {
    const api = this._api(),
      snapshot = this._snapshot;
    if (
      !api ||
      !snapshot ||
      this.detailsLoading.has(review.id) ||
      this.details.has(review.id)
    )
      return;
    const generation = this._generation;
    this.detailsLoading.add(review.id);
    this.detailsFailed.delete(review.id);
    this._changed();
    try {
      const details = await getReviewTrackingDetails(
        api,
        snapshot.entityId,
        review.id,
      );
      if (generation === this._generation) this.details.set(review.id, details);
    } catch {
      if (generation === this._generation) this.detailsFailed.add(review.id);
    } finally {
      if (generation === this._generation) {
        this.detailsLoading.delete(review.id);
        this._changed();
      }
    }
  }

  public invalidateTimeline(): void {
    this._timelineKey = "";
  }

  public disconnect(): void {
    this.availability.disconnect();
    this._scope = "";
    this._timelineKey = "";
    this._generation += 1;
    this._timelineGeneration += 1;
    this._pendingTimeline = undefined;
  }
}
