import { html, LitElement, type PropertyValues } from "lit";

import { listEvents, type EventItem } from "../../../api/events";
import { listReviews, type ReviewItem } from "../../../api/reviews";
import {
  formatHomeAssistantDateKey,
  homeAssistantDateKey,
  resolvedHomeAssistantTimeZone,
} from "../../../core/date-time";
import {
  ActiveCameraActivityController,
  ActivityFilterController,
  type ActivityFilterContext,
} from "../../activity";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { MediaDateContext } from "../../media-date-context";
import {
  DEFAULT_EVENT_HISTORY_DAYS,
  RECORDING_EVENTS_TAG,
} from "../../../core/constants";
import type {
  HomeAssistantApi,
  HomeAssistantLocale,
} from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import "../../../ui/activity-list/media-day-header";
import { ToastManager } from "../../../ui/toast/manager";
import { recordingEventsStyles } from "./recording-events.styles";

/** Active-camera event list with authoritative refresh reconciliation. */
export class RecordingEventsModule extends LitElement {
  public static properties = {
    api: { attribute: false },
    activityFilter: { attribute: false },
    cameraSelection: { attribute: false },
    historyDays: { attribute: false },
    localize: { attribute: false },
    mediaDate: { attribute: false },
    mediaDateOwner: { attribute: false },
    roundedCorners: { attribute: false, type: Boolean },
    shadows: { attribute: false, type: Boolean },
    targetModuleId: { attribute: false },
  };

  public api?: HomeAssistantApi;
  public activityFilter?: ActivityFilterContext;
  public cameraSelection?: CameraSelectionContext;
  public historyDays = DEFAULT_EVENT_HISTORY_DAYS;
  public localize: LocalizeFunction = englishLocalize;
  public mediaDate?: MediaDateContext;
  public mediaDateOwner?: object;
  public roundedCorners = true;
  public shadows = true;
  public targetModuleId = "";

  private _dateOwnerEntityId?: string;
  private readonly _toasts = new ToastManager(this);
  private _publishedActivity?: readonly EventItem[];
  private _publishedEntityId?: string;
  private _publishedFilter?: ActivityFilterContext;
  private _publishedReviewActivity?: readonly ReviewItem[];
  private _reviewFacetScope = "";
  private _reviewFacetsEnabled = false;
  private _reviewFacetsFailed = false;
  private _publishedDateEntityId?: string;
  private _publishedDateContext?: MediaDateContext;
  private readonly _filter = new ActivityFilterController(
    this,
    () => this.activityFilter,
    () => this.mediaDate,
    () => this.cameraSelection,
    () => this.targetModuleId,
    () => this.api?.locale,
    "events",
  );
  private readonly _activity = new ActiveCameraActivityController<EventItem>(
    this,
    () => ({
      api: this.api,
      cameraSelection: this.cameraSelection,
      historyDays: this.historyDays,
      selectedDate: this._selectedDate(),
      timezone: resolvedHomeAssistantTimeZone(this.api?.locale),
      targetModuleId: this.targetModuleId,
    }),
    listEvents,
    () =>
      this._toasts.error(this.localize("events.load_failed"), {
        key: "events-load-failed",
      }),
    "events",
  );
  private readonly _reviewActivity =
    new ActiveCameraActivityController<ReviewItem>(
      this,
      () => ({
        api: this._needsReviewFacets() ? this.api : undefined,
        cameraSelection: this._needsReviewFacets()
          ? this.cameraSelection
          : undefined,
        historyDays: this.historyDays,
        selectedDate: this._selectedDate(),
        timezone: resolvedHomeAssistantTimeZone(this.api?.locale),
        targetModuleId: this._needsReviewFacets() ? this.targetModuleId : "",
      }),
      listReviews,
      () => {
        if (!this._reviewFacetsFailed) {
          this._toasts.error(this.localize("reviews.load_failed"), {
            key: "event-review-facets-failed",
          });
        }
        this._reviewFacetsFailed = true;
      },
      "reviews",
      (notification) => notification.review,
      (state) => state.activeReviews ?? [],
    );

  public connectedCallback(): void {
    this._reviewFacetScope = "";
    this._reviewFacetsEnabled = false;
    super.connectedCallback();
  }

  public disconnectedCallback(): void {
    this._clearPublishedDates();
    const context = this.mediaDate;
    queueMicrotask(() => {
      if (!this.isConnected && !this.mediaDateOwner)
        context?.releaseTemporary(this);
    });
    super.disconnectedCallback();
  }

  protected update(changed: PropertyValues<this>): void {
    if (!this.isConnected) {
      super.update(changed);
      return;
    }
    const entityId = this._activity.activeEntityId;
    if (entityId && entityId !== this._dateOwnerEntityId) {
      if (this._dateOwnerEntityId)
        this.mediaDate?.releaseTemporary(this.mediaDateOwner ?? this);
      this._dateOwnerEntityId = entityId;
    }
    if (entityId)
      this.mediaDate?.adoptTemporary(entityId, this.mediaDateOwner ?? this);
    const reviewFacetsEnabled = this._needsReviewFacets();
    const reviewFacetScope = `${this._activity.activeEntityIds.join(",")}:${this._selectedDate()}:${resolvedHomeAssistantTimeZone(this.api?.locale)}`;
    if (
      reviewFacetScope !== this._reviewFacetScope ||
      (reviewFacetsEnabled && !this._reviewFacetsEnabled)
    ) {
      this._reviewFacetScope = reviewFacetScope;
      this._reviewFacetsFailed = false;
      this._publishedReviewActivity = undefined;
      if (entityId) this.activityFilter?.publishReviews(entityId, []);
    }
    this._reviewFacetsEnabled = reviewFacetsEnabled;
    if (
      entityId &&
      this.activityFilter &&
      (this._publishedActivity !== this._activity.items ||
        this._publishedEntityId !== entityId ||
        this._publishedFilter !== this.activityFilter)
    ) {
      this._publishedActivity = this._activity.items;
      this._publishedEntityId = entityId;
      this._publishedFilter = this.activityFilter;
      this.activityFilter.publishEvents(
        entityId,
        this._activity.items.map((event) => ({
          id: event.id,
          labels: [event.label, ...(event.sub_label ? [event.sub_label] : [])],
          zones: event.zones,
        })),
      );
    }
    if (
      entityId &&
      this.activityFilter &&
      this._reviewActivity.activeEntityId === entityId &&
      this._publishedReviewActivity !== this._reviewActivity.items
    ) {
      this._publishedReviewActivity = this._reviewActivity.items;
      this.activityFilter.publishReviews(
        entityId,
        this._reviewActivity.items
          .filter(
            (review) =>
              homeAssistantDateKey(review.start_time, this.api?.locale) ===
              this._selectedDate(),
          )
          .map((review) => ({
            classification: review.classification,
            id: review.id,
            labels: [...review.labels, ...review.sub_labels],
            relatedEventIds: review.related_event_ids,
            reviewed: review.reviewed,
            zones: review.zones,
          })),
      );
    }
    this._publishAvailableDates();
    super.update(changed);
  }

  protected updated(): void {
    // Review groups and individual events have independent page boundaries.
    // Complete this one day's membership only while a filter requires it.
    if (
      this._needsReviewFacets() &&
      !this._reviewFacetsFailed &&
      !this._reviewActivity.loading &&
      this._reviewActivity.hasMore
    ) {
      void this._reviewActivity.loadMore();
    }
  }

  private _needsReviewFacets(): boolean {
    return (
      this._filter.state.classification !== "all" ||
      this._filter.state.reviewStatus !== "all"
    );
  }

  private _publishAvailableDates(): void {
    const entityId = this._activity.activeEntityId;
    const context = this.mediaDate;
    if (
      this._publishedDateContext &&
      this._publishedDateEntityId &&
      (this._publishedDateContext !== context ||
        this._publishedDateEntityId !== entityId)
    ) {
      this._publishedDateContext.clearAvailableDates(
        this._publishedDateEntityId,
        this,
      );
    }
    this._publishedDateContext = context;
    this._publishedDateEntityId = entityId;
    if (!context || !entityId) return;
    context.publishAvailableDates(
      entityId,
      this,
      activityDates(this._activity.items, this.api?.locale),
    );
  }

  private _clearPublishedDates(): void {
    if (this._publishedDateContext && this._publishedDateEntityId) {
      this._publishedDateContext.clearAvailableDates(
        this._publishedDateEntityId,
        this,
      );
    }
    this._publishedDateContext = undefined;
    this._publishedDateEntityId = undefined;
  }

  private _selectedDate(): string {
    return (
      this.mediaDate?.selectedDate(this._activity.activeEntityId ?? "") ??
      homeAssistantDateKey(Date.now() / 1000, this.api?.locale)
    );
  }

  protected render() {
    const entityId = this._activity.activeEntityId;
    const facetsLoading =
      this._needsReviewFacets() &&
      !this._reviewFacetsFailed &&
      (this._reviewActivity.loading || this._reviewActivity.hasMore);
    const items = (facetsLoading ? [] : this._activity.items).filter((event) =>
      this._filter.includesEvent({
        id: event.id,
        labels: [event.label, ...(event.sub_label ? [event.sub_label] : [])],
        startTime: event.start_time,
        zones: event.zones,
      }),
    );
    const descriptor = entityId
      ? {
          entityId,
          cameraLabel: this._activity.activeCameraLabel ?? "",
          selectedDate: this._selectedDate(),
          view: "events" as const,
          roundedCorners: this.roundedCorners,
          shadows: this.shadows,
        }
      : undefined;
    return html`<div class="viewport">
        <wzc-media-day-header
          .label=${formatHomeAssistantDateKey(this._selectedDate(), this.api?.locale)}
        ></wzc-media-day-header>
        <wzc-recording-history-list
          class="history-content"
          .api=${this.api}
          .localize=${this.localize}
          .descriptor=${descriptor}
          .events=${items}
          .eventsLoading=${this._activity.loading || facetsLoading}
          .eventsHasMore=${this._activity.hasMore}
          .eventEntityId=${this._eventEntityId}
          .eventCameraLabel=${this._eventCameraLabel}
          .retryEventMedia=${this._retryEventMedia}
          .loadEvents=${this._loadMore}
        ></wzc-recording-history-list>
      </div>
      <wzc-toast-region .notices=${this._toasts.notices}></wzc-toast-region> `;
  }

  private readonly _eventEntityId = (event: EventItem): string | undefined =>
    this._activity.entityIdFor(event.id);
  private readonly _eventCameraLabel = (event: EventItem): string | undefined =>
    this._activity.cameraLabelFor(event.id) ?? this._activity.activeCameraLabel;
  private readonly _retryEventMedia = (event: EventItem, url: string): void =>
    this._activity.retryMedia(event, url);

  private readonly _loadMore = (): void => {
    void this._activity.loadMore();
    if (this._needsReviewFacets()) void this._reviewActivity.loadMore();
  };

  static styles = recordingEventsStyles;
}

if (!customElements.get(RECORDING_EVENTS_TAG)) {
  customElements.define(RECORDING_EVENTS_TAG, RecordingEventsModule);
}

function activityDates(
  items: readonly EventItem[],
  locale: HomeAssistantLocale | undefined,
): readonly string[] {
  return [
    ...new Set(
      items.map(({ start_time }) => homeAssistantDateKey(start_time, locale)),
    ),
  ].sort();
}

declare global {
  interface HTMLElementTagNameMap {
    [RECORDING_EVENTS_TAG]: RecordingEventsModule;
  }
}
