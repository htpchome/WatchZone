import { html, LitElement } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";

import type { RecordingHour } from "../../../api/recordings";
import type { ReviewItem } from "../../../api/reviews";
import { ActivityFilterController } from "../../activity/activity-filter.controller";
import type { ActivityFilterContext } from "../../activity/activity-filter-context";
import {
  formatHomeAssistantDateKey,
  formatHomeAssistantEventDate,
  formatHomeAssistantTime,
  homeAssistantDateKey,
  homeAssistantDateTimeFormat,
} from "../../../core/date-time";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import { openRecordedMedia } from "../../../core/recorded-media";
import { RECORDINGS_TAG } from "../../../core/constants";
import { RECORDED_VIDEO_CLOSE_EVENT } from "../../../core/constants";
import { RECORDING_NAVIGATION_EVENT } from "../../../core/recording-history";
import type { RecordedMediaProgress } from "../../../core/recorded-media";
import type {
  RecordingHistoryBinding,
  RecordingHistoryRequest,
  RecordingNavigationIntent,
  RecordingView,
  RecordingStagePlayback,
} from "../../../core/recording-history";
import { formatRecordingDuration } from "../../../ui/recording-duration";
import { renderIcon } from "../../../ui/icons";
import "../../../ui/activity-list/media-day-header";
import "../../../ui/recording-navigation";
import { ScrollTopVisibilityController } from "../../../ui/scroll-top";
import { ToastManager } from "../../../ui/toast/manager";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { CameraSessionContext } from "../../camera-session-context";
import type { CameraPlaybackContext } from "../../camera-playback-context";
import type { MediaDateContext } from "../../media-date-context";
import { RecordingsController } from "./recordings.controller";
import { recordingsStyles } from "./recordings.styles";

const EMPTY_HISTORY_REVIEWS: readonly ReviewItem[] = [];

/** Active-camera recordings grouped into provider-normalized hourly ranges. */
export class RecordingsModule extends LitElement {
  public static properties = {
    anchor: { attribute: false },
    api: { attribute: false },
    activityFilter: { attribute: false },
    cameraSelection: { attribute: false },
    cameraSession: { attribute: false },
    localize: { attribute: false },
    mediaDate: { attribute: false },
    roundedCorners: { attribute: false, type: Boolean },
    shadows: { attribute: false, type: Boolean },
    targetModuleId: { attribute: false },
  };

  public api?: HomeAssistantApi;
  public activityFilter?: ActivityFilterContext;
  public anchor?: HTMLElement;
  public cameraSelection?: CameraSelectionContext;
  public cameraSession?: CameraSessionContext;
  public localize: LocalizeFunction = englishLocalize;
  public mediaDate?: MediaDateContext;
  public roundedCorners = true;
  public shadows = true;
  public targetModuleId = "";
  private _view: RecordingView = "hourly";
  private _playbackContext?: CameraPlaybackContext;
  private _playbackState?: RecordingStagePlayback;
  private _subscribedCameraSession?: CameraSessionContext;
  private _unsubscribeCameraSession?: () => void;
  private _presentedEntityId?: string;
  private _historyRequest?: RecordingHistoryRequest;
  private _historyReady = false;
  private _historyLoad?: Promise<void>;
  private _historyGeneration = 0;
  private _lastPosition?: { entityId: string; timestamp: number };
  private _historyReviews: readonly ReviewItem[] = EMPTY_HISTORY_REVIEWS;
  private _historyReviewsScope = "";
  private _publishedHistoryFilter?: {
    context: ActivityFilterContext;
    entityId: string;
    reviews: readonly ReviewItem[];
    available: boolean;
  };
  private readonly _filter = new ActivityFilterController(
    this,
    () => this.activityFilter,
    () => this.mediaDate,
    () => this.cameraSelection,
    () => this.targetModuleId,
    () => this.api?.locale,
    "reviews",
  );
  private readonly _historyBinding: RecordingHistoryBinding = {
    snapshot: () => ({
      entityId: this._historyEntityId,
      cameraLabel: this._recordings.activeCameraLabel ?? "",
      selectedDate:
        this._recordings.selectedDate() ??
        homeAssistantDateKey(Date.now() / 1000, this.api?.locale),
      availableDates: this._recordings.availableDates,
      hours: this._recordings.hours.filter(
        (hour) =>
          (hour.source_entity_id ?? this._recordings.activeEntityId) ===
          this._historyEntityId,
      ),
      loading: this._recordings.loading,
    }),
    subscribe: (listener) => {
      let activeEntityId = this._recordings.activeEntityId;
      return this._recordings.subscribe(() => {
        if (activeEntityId !== this._recordings.activeEntityId) {
          activeEntityId = this._recordings.activeEntityId;
          this._lastPosition = undefined;
        }
        listener();
      });
    },
    selectDate: (date) => this._recordings.selectDate(date),
  };

  private get _historyEntityId(): string {
    return this._lastPosition &&
      this._recordings.activeEntityIds.includes(this._lastPosition.entityId)
      ? this._lastPosition.entityId
      : (this._recordings.activeEntityId ?? "");
  }

  private readonly _scrollTopVisibility = new ScrollTopVisibilityController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>(".scroller"),
  );

  private readonly _toasts = new ToastManager(this);
  private readonly _recordings = new RecordingsController(
    this,
    () => ({
      api: this.api,
      cameraSelection: this.cameraSelection,
      mediaDate: this.mediaDate,
      targetModuleId: this.targetModuleId,
    }),
    () =>
      this._toasts.error(this.localize("recordings.load_failed"), {
        key: "recordings-load-failed",
      }),
  );

  protected render() {
    const hours = this._recordings.hours;
    const previousDate = this._recordings.adjacentDate(-1);
    const nextDate = this._recordings.adjacentDate(1);
    const visibleRows =
      this._recordings.loading && hours.length === 0
        ? 5
        : Math.max(3, Math.min(5, hours.length));
    return html`
      <div
        class="viewport"
        style=${styleMap({
          "--wzc-recording-list-visible-rows": String(visibleRows),
          "--wzc-recording-tile-radius": this.roundedCorners
            ? undefined
            : "0px",
          "--wzc-recording-tile-shadow": this.shadows ? undefined : "none",
        })}
      >
        <wzc-recording-navigation
          .view=${this._view}
          .dateLabel=${this._dayLabel(hours)}
          .previousDate=${previousDate}
          .nextDate=${nextDate}
          .localize=${this.localize}
          .locale=${this.api?.locale}
        ></wzc-recording-navigation>
        <div
          class="scroller"
          ?hidden=${this._view !== "hourly"}
          @scroll=${this._handleScroll}
        >
          ${
            this._recordings.loading && hours.length === 0
              ? html`<div
                  class="list"
                  aria-busy="true"
                  aria-label=${this.localize("recordings.loading")}
                >
                  ${this._skeletonHours().map((hour) =>
                    this._renderSkeletonHour(hour),
                  )}
                </div>`
              : hours.length === 0
                ? html`<div class="empty">
                    ${this.localize("recordings.empty")}
                  </div>`
                : html`<div
                    class="list"
                    aria-label=${this.localize("recordings.list")}
                  >
                    ${repeat(
                      hours,
                      ({ id }) => id,
                      (hour) => this._renderHour(hour),
                    )}
                  </div>`
          }
        </div>
        ${
          this._view !== "hourly"
            ? this._historyReady && this._historyRequest
              ? html`<wzc-recording-history
                  class="history-content"
                  .api=${this.api}
                  .localize=${this.localize}
                  .request=${this._historyRequest}
                  .view=${this._view}
                  .roundedCorners=${this.roundedCorners}
                  .shadows=${this.shadows}
                  .includeReview=${(review: ReviewItem) =>
                    this._filter.includesReview({
                      classification: review.classification,
                      labels: [...review.labels, ...review.sub_labels],
                      reviewed: review.reviewed,
                      startTime: review.start_time,
                      zones: review.zones,
                    })}
                ></wzc-recording-history>`
              : html`<div class="history-content loading" role="status">
                  ${this.localize("recordings.loading")}
                </div>`
            : null
        }
        <wzc-scroll-top
          .label=${this.localize("common.top")}
          ?hidden=${this._view !== "hourly" || !this._scrollTopVisibility.visible}
          @click=${this._scrollToTop}
        ></wzc-scroll-top>
      </div>
      <wzc-toast-region .notices=${this._toasts.notices}></wzc-toast-region>
    `;
  }

  private readonly _handleNavigation = (
    event: CustomEvent<RecordingNavigationIntent>,
  ): void => {
    event.stopPropagation();
    if (event.detail.kind === "day") {
      const date = this._recordings.adjacentDate(event.detail.direction);
      if (date) this._recordings.selectDate(date);
    } else void this._showView(event.detail.view);
  };

  protected willUpdate(): void {
    this._publishHistoryFilters();
    if (this.cameraSession === this._subscribedCameraSession) return;
    this._unsubscribeCameraSession?.();
    this._playbackContext?.release(this);
    this._subscribedCameraSession = this.cameraSession;
    this._unsubscribeCameraSession = this.cameraSession?.subscribe(() => {
      if (this._playbackState) this._presentPlayback(this._playbackState);
    });
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._handleNavigation as EventListener,
    );
    this.requestUpdate();
    if (this._view !== "hourly" && !this._historyRequest)
      void this._showView(this._view);
  }

  private async _showView(view: RecordingView): Promise<void> {
    const previousView = this._view;
    this._view = view;
    if (view === "timeline" && previousView !== "timeline")
      this.dispatchEvent(
        new CustomEvent(RECORDED_VIDEO_CLOSE_EVENT, {
          bubbles: true,
          composed: true,
        }),
      );
    const generation = ++this._historyGeneration;
    if (view === "hourly") {
      this._historyRequest = undefined;
      this._presentPlayback(undefined);
      this.requestUpdate();
      return;
    }
    if (view !== "timeline") this._presentPlayback(undefined);
    this.requestUpdate();
    if (this._historyReady && this._historyRequest) return;
    try {
      this._historyLoad ??= import("../../../features/media-viewer").then(
        (module) => module.loadRecordingHistoryPresentation(),
      );
      await this._historyLoad;
      if (!this.isConnected || generation !== this._historyGeneration) return;
      this._historyReady = true;
      const entityId = this._historyEntityId;
      const date = this._historyBinding.snapshot().selectedDate;
      const position = this._lastPosition;
      const timestamp =
        position?.entityId === entityId &&
        homeAssistantDateKey(position.timestamp, this.api?.locale) === date
          ? position.timestamp
          : undefined;
      this._historyRequest = {
        binding: this._historyBinding,
        initialTimestamp: timestamp,
        initialView: view,
        onReviews: (reviews) => {
          this._historyReviews = reviews;
          const snapshot = this._historyBinding.snapshot();
          this._historyReviewsScope = `${snapshot.entityId}:${snapshot.selectedDate}`;
          this._publishHistoryFilters();
        },
        onPlayback: (state) => this._presentPlayback(state),
        onPosition: (entityId, timestamp) => {
          if (this._recordings.activeEntityIds.includes(entityId))
            this._lastPosition = { entityId, timestamp };
        },
      };
      this.requestUpdate();
    } catch {
      if (generation !== this._historyGeneration) return;
      this._historyLoad = undefined;
      this._view = "hourly";
      this._presentPlayback(undefined);
      this._toasts.error(this.localize("recordings.load_failed"), {
        key: "recording-history-load",
      });
      this.requestUpdate();
    }
  }

  private _publishHistoryFilters(): void {
    const entityId = this._recordings.activeEntityId;
    if (!entityId || !this.activityFilter) return;
    const available = this._view === "details" || this._view === "events";
    const snapshot = this._historyBinding.snapshot();
    const reviews =
      available &&
      this._historyReviewsScope ===
        `${snapshot.entityId}:${snapshot.selectedDate}`
        ? this._historyReviews
        : EMPTY_HISTORY_REVIEWS;
    const previous = this._publishedHistoryFilter;
    if (
      previous?.context === this.activityFilter &&
      previous.entityId === entityId &&
      previous.reviews === reviews &&
      previous.available === available
    )
      return;
    this._publishedHistoryFilter = {
      context: this.activityFilter,
      entityId,
      reviews,
      available,
    };
    this.activityFilter.publishReviews(
      entityId,
      reviews.map((review) => ({
        classification: review.classification,
        id: review.id,
        labels: [...review.labels, ...review.sub_labels],
        relatedEventIds: review.related_event_ids,
        reviewed: review.reviewed,
        zones: review.zones,
      })),
      available,
    );
  }

  private _presentPlayback(state: RecordingStagePlayback | undefined): void {
    this._playbackState = this._view === "timeline" ? state : undefined;
    const context = this.cameraSession?.recordingPlayback;
    const entityId = this._historyEntityId;
    if (
      context !== this._playbackContext ||
      entityId !== this._presentedEntityId
    )
      this._playbackContext?.release(this);
    this._playbackContext = context;
    this._presentedEntityId = entityId;
    if (state && this._view === "timeline" && entityId)
      context?.present(entityId, this, state);
    else context?.release(this);
  }

  public disconnectedCallback(): void {
    this.removeEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._handleNavigation as EventListener,
    );
    // A synchronous Stage move keeps the same selection and presentation owner.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this._historyGeneration += 1;
      this._unsubscribeCameraSession?.();
      this._unsubscribeCameraSession = undefined;
      this._subscribedCameraSession = undefined;
      this._playbackState = undefined;
      this._historyRequest = undefined;
      this._historyReviews = EMPTY_HISTORY_REVIEWS;
      this._historyReviewsScope = "";
      this._publishedHistoryFilter = undefined;
      this._playbackContext?.release(this);
      this._playbackContext = undefined;
      this._presentedEntityId = undefined;
      this._view = "hourly";
    });
    super.disconnectedCallback();
  }

  private readonly _scrollToTop = (): void => {
    this._scrollTopVisibility.scrollToTop();
  };

  private readonly _handleScroll = (event: Event): void => {
    const scroller = event.currentTarget as HTMLElement;
    this._scrollTopVisibility.sync(scroller);
  };

  private _renderHour(hour: RecordingHour) {
    const title = this._title(hour);
    return html`<article class="tile">
      <button
        class="tile-player"
        data-recorded-media-opener="true"
        type="button"
        title=${this.localize("recordings.open", { title })}
        aria-label=${this.localize("recordings.open", { title })}
        @click=${() => this._open(hour, title)}
      ></button>
      <span class="movie"
        >${renderIcon("movie")}
        ${
          hour.group_position
            ? html`<span
                class="group-position"
                aria-label=${this.localize("recordings.group_camera", {
                  position: hour.group_position,
                })}
                >${hour.group_position}</span
              >`
            : null
        }</span
      >
      <span class="details">
        <span class="range">${this._range(hour)}</span>
        <span class="duration">${this._duration(hour.duration)}</span>
      </span>
      <button
        class="download"
        type="button"
        title=${this.localize("recordings.download")}
        aria-label=${this.localize("recordings.download")}
        @click=${(event: MouseEvent) => this._download(event, hour)}
      >
        <ha-icon icon="mdi:download"></ha-icon>
      </button>
    </article>`;
  }

  private _renderSkeletonHour(hour: number) {
    return html`<article class="tile skeleton" aria-hidden="true">
      <span class="movie">${renderIcon("movie")}</span>
      <span class="details">
        <span class="range">${this._skeletonRange(hour)}</span>
        <span class="duration">—</span>
      </span>
      <button class="download" type="button" disabled tabindex="-1">
        <ha-icon icon="mdi:download"></ha-icon>
      </button>
    </article>`;
  }

  private _skeletonHours(): readonly number[] {
    const today = homeAssistantDateKey(Date.now() / 1000, this.api?.locale);
    const selectedDate = this._recordings.selectedDate() ?? today;
    const latestHour =
      selectedDate === today
        ? Number(
            homeAssistantDateTimeFormat(this.api?.locale, {
              hour: "numeric",
              hourCycle: "h23",
            })
              .formatToParts(new Date(Date.now()))
              .find(({ type }) => type === "hour")?.value ?? 0,
          )
        : 23;
    return Array.from({ length: latestHour + 1 }, (_, index) => {
      return latestHour - index;
    });
  }

  private _skeletonRange(hour: number): string {
    const skeletonLocale = {
      ...this.api?.locale,
      language: this.api?.locale?.language ?? "en",
      time_zone: "UTC",
    };
    return `${formatHomeAssistantTime(
      new Date(Date.UTC(2020, 0, 1, hour)),
      skeletonLocale,
    )} – ${formatHomeAssistantTime(
      new Date(Date.UTC(2020, 0, 1, hour + 1)),
      skeletonLocale,
    )}`;
  }

  private async _download(
    event: MouseEvent,
    hour: RecordingHour,
  ): Promise<void> {
    event.stopPropagation();
    const api = this.api;
    if (!api) return;
    const separator = hour.download_url.includes("?") ? "&" : "?";
    const path = `${hour.download_url}${separator}download=true`;
    try {
      const signed = await api.callWS<{ readonly path?: string }>({
        type: "auth/sign_path",
        path,
        expires: 3600,
      });
      const anchor = document.createElement("a");
      anchor.href = api.resolveUrl(signed.path ?? path);
      anchor.download = `${hour.camera}-${Math.floor(hour.start_time)}.mp4`;
      document.body.append(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
      }
    } catch {
      this._toasts.error(this.localize("recordings.download_failed"), {
        key: "recordings-download-failed",
      });
    }
  }

  private _open(hour: RecordingHour, title: string): void {
    const entityId =
      hour.source_entity_id ?? this._recordings.activeEntityId ?? "";
    this._lastPosition = { entityId, timestamp: hour.start_time };
    const separator = hour.download_url.includes("?") ? "&" : "?";
    openRecordedMedia(this, {
      onProgress: (progress: RecordedMediaProgress) => {
        if (progress.ready && progress.entityId === entityId)
          this._lastPosition = { entityId, timestamp: progress.timestamp };
      },
      actions: {
        variants: {
          video: {
            download: {
              filename: `${hour.camera}-${Math.floor(hour.start_time)}.mp4`,
              path: `${hour.download_url}${separator}download=true`,
            },
            id: hour.id,
            kind: "video",
            preferredTransport: hour.preferred_transport,
            sources: hour.playback_sources,
          },
        },
      },
      id: hour.id,
      kind: "video",
      presentation: "recording",
      preferredTransport: hour.preferred_transport,
      sources: hour.playback_sources,
      title,
      timeline: {
        availableEndTime: hour.end_time,
        availableStartTime: hour.start_time,
        camera: hour.camera,
        endTime: hour.timeline_end_time,
        entityId:
          hour.source_entity_id ?? this._recordings.activeEntityId ?? "",
        markers: hour.markers.map((marker) => ({
          classification: marker.classification,
          endTime: marker.end_time,
          id: marker.id,
          startTime: marker.start_time,
          thumbnailUrl: marker.thumbnail_url,
        })),
        selectionEndTime: hour.selection_end_time,
        selectionSpans: hour.selection_spans.map((span) => ({
          endTime: span.end_time,
          startTime: span.start_time,
        })),
        selectionStartTime: hour.selection_start_time,
        spans: hour.spans.map((span) => ({
          endTime: span.end_time,
          mediaOffset: span.media_offset,
          startTime: span.start_time,
        })),
        startTime: hour.timeline_start_time,
      },
    });
  }

  private _title(hour: RecordingHour): string {
    const camera = this._recordings.activeCameraLabel ?? hour.camera;
    return `${camera} - ${this._range(hour)} - ${formatHomeAssistantEventDate(
      new Date(hour.start_time * 1000),
      this.api?.locale,
    )}`;
  }

  private _dayLabel(hours: readonly RecordingHour[]): string {
    const selectedDate = this._recordings.selectedDate();
    const locale = this.api?.locale;
    if (selectedDate) {
      return `${formatHomeAssistantDateKey(selectedDate, locale)} — ${this.localize(
        "navigation.recordings",
      )}`;
    }
    const date = hours[0] ? new Date(hours[0].start_time * 1000) : new Date();
    return `${formatHomeAssistantEventDate(date, locale)} — ${this.localize(
      "navigation.recordings",
    )}`;
  }

  private _range(hour: RecordingHour): string {
    return `${formatHomeAssistantTime(
      new Date(hour.start_time * 1000),
      this.api?.locale,
    )} – ${formatHomeAssistantTime(
      new Date(hour.end_time * 1000),
      this.api?.locale,
    )}`;
  }

  private _duration(seconds: number): string {
    return formatRecordingDuration(seconds, this.api?.locale, this.localize);
  }

  static styles = recordingsStyles;
}

if (!customElements.get(RECORDINGS_TAG)) {
  customElements.define(RECORDINGS_TAG, RecordingsModule);
}

declare global {
  interface HTMLElementTagNameMap {
    [RECORDINGS_TAG]: RecordingsModule;
  }
}
