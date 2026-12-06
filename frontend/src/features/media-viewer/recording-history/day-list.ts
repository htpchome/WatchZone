import { html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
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
import { recordingDayListStyles } from "./day-list.styles";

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
  };
  public api?: HomeAssistantApi;
  public localize: LocalizeFunction = englishLocalize;
  public descriptor?: RecordedMediaDayHistory;
  public controller?: RecordingHistoryController;
  public viewer = false;
  public playbackTimestamp?: number;
  public visibleRows?: number;
  public includeReview?: (review: ReviewItem) => boolean;
  private _expanded = new Set<string>();
  private readonly _owned = new RecordingHistoryController(
    () => this.api,
    () => this.requestUpdate(),
  );
  private _scope = "";
  private _hours?: readonly RecordingHour[];
  private _selection = "";
  private get history(): RecordingHistoryController {
    return this.controller ?? this._owned;
  }
  protected willUpdate(): void {
    const descriptor = this.descriptor;
    if (!descriptor) return;
    const scope = `${descriptor.entityId}:${descriptor.selectedDate}`;
    if (scope !== this._scope) {
      this._scope = scope;
      this._hours = undefined;
      this._openGeneration++;
      this._expanded.clear();
      this._selection = "";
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
    const selected = descriptor.selectedReviewId;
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
  }

  protected render() {
    return this._renderReviews();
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
        this._scope !== `${history.entityId}:${history.selectedDate}` ||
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
        history: { ...history, selectedReviewId: review.id },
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
        (review) =>
          this.descriptor?.view === "details"
            ? this._renderDetails(review)
            : this._renderEvent(review),
      )}
      ${history.reviewsLoading ? html`<p role="status">${this.localize("media_player.loading")}</p>` : nothing}
      ${!history.reviewsLoading && !reviews.length && !history.reviewsFailed ? html`<p>${this.localize("reviews.empty")}</p>` : nothing}
      ${
        history.reviewsFailed
          ? html`<p role="status">${this.localize("reviews.load_failed")}</p>
              <button type="button" @click=${() => void history.loadReviews()}>
                ${this.localize("common.retry")}
              </button>`
          : nothing
      }
      ${history.hasMore ? html`<button class="load-more" type="button" ?disabled=${history.reviewsLoading} @click=${() => void history.loadReviews()}>${this.localize("recording_history.load_more")}</button>` : nothing}
    </div>`;
  }

  private _renderEvent(review: ReviewItem) {
    const icon = objectIcon(review.labels);
    return html`<button
      class="event-tile ${review.classification} ${this.viewer && this.descriptor?.selectedReviewId === review.id ? "selected" : ""}"
      aria-current=${this.viewer && this.descriptor?.selectedReviewId === review.id ? "true" : nothing}
      data-recorded-media-opener="true"
      type="button"
      @click=${() => this._open(review, review.start_time)}
    >
      <span class="thumbnail"
        >${review.thumbnail_url ? html`<img src=${this.api?.resolveUrl(review.thumbnail_url)} alt="" loading="lazy" />` : nothing}<span
          class="duration"
          >${this._reviewDuration(review)}</span
        ></span
      >
      <span class="event-info"
        ><span class="object-icon" title=${review.labels.join(", ")}
          >${renderObjectIcon(icon)}</span
        ><strong>${this._formatTime(review.start_time)}</strong
        >${review.zones.length ? html`<span class="zones">${this.localize("media_player.zone")}: ${review.zones.join(", ")}</span>` : nothing}</span
      >
    </button>`;
  }

  private _renderDetails(review: ReviewItem) {
    const expanded = this._expanded.has(review.id);
    const details = this.history.details.get(review.id);
    const count =
      details?.objects.length ?? new Set(review.related_event_ids).size;
    const activeTime =
      this.viewer &&
      this.descriptor?.selectedReviewId === review.id &&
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
      class="detail-tile ${review.classification} ${this.viewer && this.descriptor?.selectedReviewId === review.id ? "selected" : ""}"
    >
      <button
        class="detail-heading"
        aria-current=${this.viewer && this.descriptor?.selectedReviewId === review.id ? "true" : nothing}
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
    if (review.end_time === null)
      return this.localize("media_player.in_progress");
    const seconds = Math.max(
      0,
      Math.round(review.end_time - review.start_time),
    );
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
      if (this.descriptor?.selectedReviewId !== review.id)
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

  public static styles = recordingDayListStyles;
}
if (!customElements.get(RECORDING_DAY_LIST_TAG))
  customElements.define(RECORDING_DAY_LIST_TAG, RecordingDayList);
