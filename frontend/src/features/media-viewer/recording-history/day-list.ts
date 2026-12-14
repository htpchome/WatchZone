import { renderEmptyState } from "../../../ui/empty-state";
import { ScopedToastManager } from "../../../ui/toast/scoped-manager";
import { html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import type { EventItem } from "../../../api/events";
import {
  activityRecordedMediaRequest,
  activityPreviewMediaRequest,
} from "../../../core/activity-media";
import type { RecordingHour } from "../../../api/recordings";
import { listRecordings } from "../../../api/recordings";
import { resolvedHomeAssistantTimeZone } from "../../../core/date-time";
import { recordingRequest } from "./recording-request";
import type { ReviewItem, ReviewTrackingEvent } from "../../../api/reviews";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { RECORDING_HISTORY_LIST_TAG } from "../../../core/recording-history";
import {
  openRecordedMedia,
  type RecordedMediaDayHistory,
} from "../../../core/recorded-media";
import {
  homeAssistantDateTimeFormat,
  homeAssistantHour12,
} from "../../../core/date-time";
import { homeAssistantNumberFormat } from "../../../core/number-format";
import { renderIcon } from "../../../ui/icons";
import { objectIcon, renderObjectIcon } from "../../../ui/icons/objects";
import { RecordingHistoryController } from "./controller";
import { recordingHistoryListStyles } from "../../../ui/recording-history-list.styles";

const RECORDING_DAY_LIST_TAG = RECORDING_HISTORY_LIST_TAG;
/** One selected-day list, shared by inline views and both existing viewer shells. */
export class RecordingDayList extends LitElement {
  public static properties = {
    api: { attribute: false },
    localize: { attribute: false },
    descriptor: { attribute: false },
    controller: { attribute: false },
    viewer: { type: Boolean },
    playbackTimestamp: { attribute: false },
    visibleRows: { attribute: false },
    includeReview: { attribute: false },
    onReviews: { attribute: false },
    events: { attribute: false },
    eventsLoading: { attribute: false },
    eventsFailed: { attribute: false },
    eventsHasMore: { attribute: false },
    loadEvents: { attribute: false },
    eventEntityId: { attribute: false },
    eventCameraLabel: { attribute: false },
    retryEventMedia: { attribute: false },
  };
  public api?: HomeAssistantApi;
  public localize: LocalizeFunction = englishLocalize;
  public descriptor?: RecordedMediaDayHistory;
  public controller?: RecordingHistoryController;
  public viewer = false;
  public playbackTimestamp?: number;
  public visibleRows?: number;
  public includeReview?: (review: ReviewItem) => boolean;
  public onReviews?: (reviews: readonly ReviewItem[]) => void;
  public events?: readonly EventItem[];
  public eventsLoading = false;
  public eventsFailed = false;
  public eventsHasMore = false;
  public loadEvents?: () => void;
  public eventEntityId?: (event: EventItem) => string | undefined;
  public eventCameraLabel?: (event: EventItem) => string | undefined;
  public retryEventMedia?: (event: EventItem, url: string) => void;
  private readonly _failedImages = new Set<string>();
  private _expanded = new Set<string>();
  private readonly _owned = new RecordingHistoryController(
    () => this.api,
    () => {
      if (this.descriptor?.view === "details")
        this.onReviews?.(this._owned.reviews);
      this.requestUpdate();
    },
  );
  private _scope = "";
  private _reportedFailure = false;
  private readonly _toasts = new ScopedToastManager(this, () => this._scope);
  private _hours?: readonly RecordingHour[];
  private _selection = "";
  private get history(): RecordingHistoryController {
    return this.controller ?? this._owned;
  }
  public connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  protected willUpdate(): void {
    if (!this.isConnected) return;
    const descriptor = this.descriptor;
    if (!descriptor) return;
    const scope = `${descriptor.view}:${descriptor.entityId}:${descriptor.selectedDate}`;
    if (scope !== this._scope) {
      this._scope = scope;
      this._reportedFailure = false;
      this._hours = undefined;
      this._openGeneration++;
      this._expanded.clear();
      this._selection = "";
      this._failedImages.clear();
    }
    if (descriptor.view === "events") {
      const imageKeys = new Set(
        (this.events ?? this._owned.events).flatMap((event) =>
          [event.thumbnail_url, event.snapshot_url]
            .filter(Boolean)
            .map((url) => `${event.id}:${url}`),
        ),
      );
      for (const key of this._failedImages)
        if (!imageKeys.has(key)) this._failedImages.delete(key);
      if (this.events === undefined) {
        this._owned.configureEvents({
          entityId: descriptor.entityId,
          cameraLabel: descriptor.cameraLabel,
          selectedDate: descriptor.selectedDate,
          availableDates: [],
          hours: [],
          loading: false,
        });
        if (
          this.viewer &&
          descriptor.selectedItemId &&
          !this._owned.events.some(
            ({ id }) => id === descriptor.selectedItemId,
          ) &&
          this._owned.eventsHasMore &&
          !this._owned.eventsLoading &&
          !this._owned.eventsFailed
        )
          void this._owned.loadEvents();
      }
      return;
    }
    if (!this.controller)
      this._owned.configure({
        entityId: descriptor.entityId,
        cameraLabel: descriptor.cameraLabel,
        selectedDate: descriptor.selectedDate,
        availableDates: [],
        hours: [],
        loading: false,
      });
    const selected = descriptor.selectedItemId;
    if (this.viewer && selected && selected !== this._selection) {
      const review = this.history.reviews.find((item) => item.id === selected);
      if (review) {
        this._selection = selected;
        this._expanded.clear();
        this._expanded.add(selected);
        void this.history.loadDetails(review);
      } else if (
        this.history.hasMore &&
        !this.history.reviewsLoading &&
        !this.history.reviewsFailed
      )
        void this.history.loadReviews();
    }
  }
  public disconnectedCallback(): void {
    this._openGeneration++;
    this._owned.disconnect();
    super.disconnectedCallback();
  }
  protected updated(): void {
    this.style.setProperty(
      "--wzc-history-tile-radius",
      this.descriptor?.roundedCorners === false
        ? "0px"
        : "var(--wzc-event-tile-radius)",
    );
    this.style.setProperty(
      "--wzc-history-tile-shadow",
      this.descriptor?.shadows === false
        ? "none"
        : "var(--wzc-event-tile-shadow)",
    );
    if (this.viewer) return;
    const failed =
      this.descriptor?.view === "events"
        ? this.events === undefined && this._owned.eventsFailed
        : this.history.reviewsFailed;
    if (failed && !this._reportedFailure)
      this._toasts.error(
        this.localize(
          this.descriptor?.view === "events"
            ? "events.load_failed"
            : "reviews.load_failed",
        ),
        { key: "history-load-failed" },
      );
    this._reportedFailure = failed;
  }

  protected render() {
    return html`${this.descriptor?.view === "events" ? this._renderEvents() : this._renderReviews()}
      <wzc-toast-region .notices=${this._toasts.notices}></wzc-toast-region>`;
  }
  private _openGeneration = 0;
  private _opening = false;
  private _openFailed = false;
  private async _open(review: ReviewItem, timestamp: number): Promise<void> {
    const history = this.descriptor,
      api = this.api;
    if (!history || !api) return;
    const generation = ++this._openGeneration;
    this._opening = true;
    this._openFailed = false;
    this.requestUpdate();
    try {
      let hours = this._hours ?? this.history.availability.hours();
      if (!hours.length)
        hours = (
          await listRecordings(api, history.entityId, {
            selectedDate: history.selectedDate,
            timezone: resolvedHomeAssistantTimeZone(api.locale),
          })
        ).hours;
      if (
        generation !== this._openGeneration ||
        this._scope !==
          `${history.view}:${history.entityId}:${history.selectedDate}` ||
        !this.isConnected
      )
        return;
      this._hours = hours;
      const hour = hours.find(
        (item) =>
          (!item.source_entity_id ||
            item.source_entity_id === history.entityId) &&
          item.spans.some(
            (span) => timestamp >= span.start_time && timestamp < span.end_time,
          ),
      );
      if (!hour) throw new Error("No recording at selected time");
      openRecordedMedia(this, {
        ...recordingRequest(
          hour,
          history.entityId,
          history.cameraLabel,
          timestamp,
          `history:${hour.id}:${hour.revision}`,
        ),
        history: { ...history, selectedItemId: review.id },
      });
    } catch {
      if (generation === this._openGeneration) this._openFailed = true;
    } finally {
      if (generation === this._openGeneration) {
        this._opening = false;
        this.requestUpdate();
      }
    }
  }
  private _renderReviews() {
    const history = this.history;
    const reviews = this.includeReview
      ? history.reviews.filter(this.includeReview)
      : history.reviews;
    return html`<div
      class="review-list ${this.descriptor?.view === "details" ? "details" : ""}"
      style=${styleMap({ "max-block-size": this.visibleRows === undefined ? undefined : `calc(${this.visibleRows} * var(--wzc-history-row-height) + ${this.visibleRows - 1} * var(--wzc-history-row-gap) + 0.75rem)` })}
    >
      ${this._opening ? html`<p role="status">${this.localize("media_player.loading")}</p>` : nothing}
      ${this._openFailed ? html`<p role="status">${this.localize("media_player.unavailable")}</p>` : nothing}
      ${repeat(
        reviews,
        (review) => review.id,
        (review) => this._renderDetails(review),
      )}
      ${history.reviewsLoading ? html`<p role="status">${this.localize("media_player.loading")}</p>` : nothing}
      ${!history.reviewsLoading && !reviews.length ? renderEmptyState(history.reviewsFailed ? undefined : this.localize("reviews.empty"), this.descriptor) : nothing}
      ${
        history.reviewsFailed && this.viewer
          ? html`<p role="status">${this.localize("reviews.load_failed")}</p>
              <button type="button" @click=${() => void history.loadReviews()}>
                ${this.localize("common.retry")}
              </button>`
          : nothing
      }
      ${history.hasMore ? html`<button class="load-more" type="button" ?disabled=${history.reviewsLoading} @click=${() => void history.loadReviews()}>${this.localize("recording_history.load_more")}</button>` : nothing}
    </div>`;
  }

  private _renderEvents() {
    const events = this.events ?? this._owned.events;
    const loading =
      this.events === undefined
        ? this._owned.eventsLoading
        : this.eventsLoading;
    const hasMore =
      this.events === undefined
        ? this._owned.eventsHasMore
        : this.eventsHasMore;
    return html`<div
      class="review-list"
      style=${styleMap({ "max-block-size": this.visibleRows === undefined ? undefined : `calc(${this.visibleRows} * var(--wzc-history-row-height) + ${this.visibleRows - 1} * var(--wzc-history-row-gap) + 0.75rem)` })}
    >
      ${repeat(
        events,
        (event) => event.id,
        (event) => this._renderEvent(event),
      )}
      ${loading ? html`<p role="status">${this.localize("media_player.loading")}</p>` : nothing}
      ${!loading && !events.length ? renderEmptyState((this.events === undefined ? this._owned.eventsFailed : this.eventsFailed) ? undefined : this.localize("events.empty"), this.descriptor) : nothing}
      ${
        this._owned.eventsFailed && this.viewer
          ? html`<p role="status">${this.localize("events.load_failed")}</p>
              <button
                type="button"
                @click=${() => void this._owned.loadEvents()}
              >
                ${this.localize("common.retry")}
              </button>`
          : nothing
      }
      ${hasMore ? html`<button class="load-more" type="button" ?disabled=${loading} @click=${() => (this.loadEvents ? this.loadEvents() : void this._owned.loadEvents())}>${this.localize("recording_history.load_more")}</button>` : nothing}
    </div>`;
  }

  private _renderEvent(event: EventItem) {
    const labels = [event.label, ...(event.sub_label ? [event.sub_label] : [])];
    const imageUrl = [event.thumbnail_url, event.snapshot_url].find(
      (url) => url && !this._failedImages.has(`${event.id}:${url}`),
    );
    return html`<button
      class="event-tile ${this.viewer && this.descriptor?.selectedItemId === event.id ? "selected" : ""}"
      aria-current=${this.viewer && this.descriptor?.selectedItemId === event.id ? "true" : nothing}
      data-event-id=${event.id}
      data-recorded-media-opener="true"
      type="button"
      @click=${() => this._openEvent(event)}
    >
      <span class="thumbnail">
        <span class="placeholder" aria-hidden="true"
          >${renderIcon("camera")}</span
        >
        ${imageUrl ? html`<img src=${this.api?.resolveUrl(imageUrl) ?? imageUrl} alt="" loading="lazy" @error=${() => this._imageFailed(event, imageUrl)} />` : nothing}
        <span class="duration"
          >${this._duration(event.start_time, event.end_time)}</span
        >
      </span>
      <span class="event-info">
        <span class="object-icon" title=${labels.join(", ")}
          >${renderObjectIcon(objectIcon(labels))}</span
        >
        <strong>${this._formatTime(event.start_time)}</strong>
        ${event.zones.length ? html`<span class="zones">${this.localize("media_player.zone")}: ${event.zones.join(", ")}</span>` : nothing}
      </span>
    </button>`;
  }

  private _openEvent(event: EventItem): void {
    const history = this.descriptor;
    if (!history) return;
    const item = {
      cameraLabel: this.eventCameraLabel?.(event) ?? history.cameraLabel,
      downloadUrl: event.clip_url,
      downloadFilename: `${event.camera}-${Math.floor(event.start_time)}.mp4`,
      endTime: event.end_time,
      id: event.id,
      objectLabels: [
        event.label,
        ...(event.sub_label ? [event.sub_label] : []),
      ],
      playbackSources: event.playback_sources,
      preferredTransport: event.preferred_transport,
      ...(event.score !== null ? { score: event.score } : {}),
      snapshotUrl: event.snapshot_url,
      startTime: event.start_time,
      thumbnailUrl: event.thumbnail_url,
      zones: event.zones,
    };
    const request =
      activityRecordedMediaRequest(
        item,
        event.playback_sources.length ? "video" : "snapshot",
        "event",
        this.api,
      ) ?? activityPreviewMediaRequest(item, "event", this.api);
    if (request)
      openRecordedMedia(this, {
        ...request,
        presentation: "recording",
        history: {
          ...history,
          cameraLabel: item.cameraLabel,
          entityId: this.eventEntityId?.(event) ?? history.entityId,
          selectedItemId: event.id,
        },
      });
  }

  private _imageFailed(event: EventItem, url: string): void {
    this._failedImages.add(`${event.id}:${url}`);
    this.retryEventMedia?.(event, url);
    this.requestUpdate();
  }

  private _renderDetails(review: ReviewItem) {
    const expanded = this._expanded.has(review.id);
    const details = this.history.details.get(review.id);
    const count =
      details?.objects.length ?? new Set(review.related_event_ids).size;
    const activeTime =
      this.viewer &&
      this.descriptor?.selectedItemId === review.id &&
      this.playbackTimestamp !== undefined
        ? details?.objects
            .flatMap((object) => object.events)
            .reduce<number | undefined>(
              (active, event) =>
                event.timestamp <= this.playbackTimestamp! &&
                (active === undefined || event.timestamp > active)
                  ? event.timestamp
                  : active,
              undefined,
            )
        : undefined;
    return html`<article
      class="detail-tile ${review.classification} ${this.viewer && this.descriptor?.selectedItemId === review.id ? "selected" : ""}"
    >
      <button
        class="detail-heading"
        aria-current=${this.viewer && this.descriptor?.selectedItemId === review.id ? "true" : nothing}
        data-recorded-media-opener="true"
        type="button"
        aria-expanded=${this.viewer ? String(expanded) : nothing}
        @click=${() => this._toggleDetails(review)}
      >
        <span class="severity"></span
        ><span
          ><strong
            >${this._formatTime(review.start_time)}<span
              class="object-icon"
              title=${review.labels.join(", ")}
              >${renderObjectIcon(objectIcon(review.labels))}</span
            ></strong
          >
          <span
            >${this.localize(count === 1 ? "reviews.tracking_object_count_one" : "reviews.tracking_object_count", { count: homeAssistantNumberFormat(this.api?.locale).format(count) })}
            · ${this._reviewDuration(review)}</span
          ></span
        >${renderIcon(expanded ? "chevronDown" : "chevronRight")}
      </button>
      ${
        expanded
          ? html`<div class="tracking">
              ${this.history.detailsLoading.has(review.id) ? html`<p role="status">${this.localize("reviews.tracking_loading")}</p>` : nothing}
              ${
                this.history.detailsFailed.has(review.id)
                  ? html`<p role="status">
                        ${this.localize("reviews.tracking_load_failed")}
                      </p>
                      <button
                        type="button"
                        @click=${() => void this.history.loadDetails(review)}
                      >
                        ${this.localize("common.retry")}
                      </button>`
                  : nothing
              }
              ${details?.objects.map(
                (object) =>
                  html`<section>
                    <h3>
                      ${object.label}${object.sub_label ? ` · ${object.sub_label}` : ""}
                    </h3>
                    ${object.events.map((event) => html`<button class="tracking-event ${event.timestamp === activeTime ? "playing" : ""}" aria-current=${event.timestamp === activeTime ? "time" : nothing} type="button" @click=${() => this._open(review, event.timestamp)}><span>${this._trackingLabel(event, object.label)}${event.score !== null ? html`<span class="tracking-score" title=${this.localize("reviews.tracking_score")}> · ${homeAssistantNumberFormat(this.api?.locale, { style: "percent", maximumFractionDigits: 0 }).format(event.score)}</span>` : nothing}</span><time>${this._formatTime(event.timestamp)}</time></button>`)}
                  </section>`,
              )}
              ${details && !details.objects.length ? html`<p>${this.localize("reviews.tracking_empty")}</p>` : nothing}
            </div>`
          : nothing
      }
    </article>`;
  }

  private _reviewDuration(review: ReviewItem): string {
    return this._duration(review.start_time, review.end_time);
  }

  private _duration(startTime: number, endTime: number | null): string {
    if (endTime === null) return this.localize("media_player.in_progress");
    const seconds = Math.max(0, Math.round(endTime - startTime));
    const minutes = homeAssistantNumberFormat(this.api?.locale, {
      useGrouping: false,
    }).format(Math.floor(seconds / 60));
    const remainder = homeAssistantNumberFormat(this.api?.locale, {
      minimumIntegerDigits: 2,
      useGrouping: false,
    }).format(seconds % 60);
    return `${minutes}:${remainder}`;
  }

  private _trackingLabel(event: ReviewTrackingEvent, label: string): string {
    return this.localize(`reviews.tracking_${event.kind}`, {
      label,
      zones: event.zones.join(", "),
    });
  }

  private _toggleDetails(review: ReviewItem): void {
    if (!this.viewer) {
      this._open(review, review.start_time);
      return;
    }
    if (this._expanded.has(review.id)) this._expanded.delete(review.id);
    else {
      this._expanded.clear();
      this._expanded.add(review.id);
      void this.history.loadDetails(review);
      if (this.descriptor?.selectedItemId !== review.id)
        void this._open(review, review.start_time);
    }
    this.requestUpdate();
  }

  private readonly _formatTime = (timestamp: number): string =>
    homeAssistantDateTimeFormat(
      this.api?.locale,
      {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        hour12: homeAssistantHour12(this.api?.locale),
      },
      this.api?.locale?.time_format === "system"
        ? undefined
        : this.api?.locale?.language,
    ).format(new Date(timestamp * 1000));

  public static styles = recordingHistoryListStyles;
}
if (!customElements.get(RECORDING_DAY_LIST_TAG))
  customElements.define(RECORDING_DAY_LIST_TAG, RecordingDayList);
