import { RECORDED_MEDIA_PROGRESS_EVENT } from "../../../core/recorded-media";
import {
  RECORDING_HISTORY_CLOSE_EVENT,
  RECORDING_HISTORY_TAG,
  RECORDING_NAVIGATION_EVENT,
} from "../../../core/recording-history";
import { html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";

import type { RecordingHour } from "../../../api/recordings";
import type { ReviewItem, ReviewTrackingEvent } from "../../../api/reviews";
import { RECORDED_MEDIA_ERROR_EVENT } from "../../../core/constants";
import {
  formatHomeAssistantDateKey,
  homeAssistantDateTimeFormat,
  homeAssistantHour12,
  homeAssistantDateKey,
} from "../../../core/date-time";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import type {
  RecordedMediaProgress,
  RecordedMediaRequest,
} from "../../../core/recorded-media";
import type {
  LivePresentationLease,
  RecordingHistoryRequest,
  RecordingHistorySnapshot,
  RecordingNavigationIntent,
  RecordingView,
} from "../../../core/recording-history";
import { renderIcon } from "../../../ui/icons";
import { formatRecordingDuration } from "../../../ui/recording-duration";
import { homeAssistantNumberFormat } from "../../../core/number-format";
import { OwnedMotion, reducedMotionRequested } from "../../../ui/motion";
import {
  TIMELINE_CHANGE_EVENT,
  type TimelineChangeDetail,
} from "../../../ui/timeline";
import "../../../ui/timeline";
import "../../../ui/recording-navigation";
import { RecordedVideoPlayer } from "../recorded-video-player";
import "../recorded-video-player";
import { muteLiveForRecordedPlayback } from "../live-audio-mute";
import { RecordingHistoryController } from "./controller";
import { RecordingHistoryPreview } from "./preview";
import { recordingHistoryStyles } from "./recording-history.styles";
import { RecordingHistoryShellController } from "./shell.controller";

/** Recording history presentation; day ownership stays with the opening module. */
export class RecordingHistory extends LitElement {
  public static properties = {
    api: { attribute: false },
    localize: { attribute: false },
    request: { attribute: false },
  };
  public api?: HomeAssistantApi;
  public localize: LocalizeFunction = englishLocalize;
  public request?: RecordingHistoryRequest;

  private _snapshot?: RecordingHistorySnapshot;
  private _continuityDate?: string;
  private _pendingPlayback?: number;
  private _initialSelectionPending = true;
  private _railRevision = 0;
  private _unsubscribe?: () => void;
  private _view: Exclude<RecordingView, "hourly"> = "timeline";
  private _timestamp = 0;
  private _live = false;
  private _scrubbing = false;
  private _visibleDuration = 3600;
  private _playback?: RecordedMediaRequest;
  private _playbackHour?: RecordingHour;
  private _playbackGeneration = 0;
  private _waitingTimestamp?: number;
  private _showPreview = false;
  private _previewTimestamp?: number;
  private _previewLoading = false;
  private _previewFailed = false;
  private _previewPath?: string;
  private _failedPreviewPath?: string;
  private _previewRecovered = false;
  private _playbackFailed = false;
  private _expanded = new Set<string>();
  private _liveLease?: LivePresentationLease;
  private _liveMuteRelease?: () => void;
  private _liveAttempted = false;
  private _liveTimedOut = false;
  private _liveDeadlineStarted = false;
  private _liveTimer?: number;
  private _unsubscribeLive?: () => void;
  private _closed = false;
  private _opener?: HTMLElement;
  private readonly _spinner = new OwnedMotion();
  private _spinnerElement?: HTMLElement;
  private _toolLayoutObserver?: ResizeObserver;
  private _observedBody?: HTMLElement;
  private _observedTools?: HTMLElement;
  private _toolRows = 3;
  private readonly _shell = new RecordingHistoryShellController(this, {
    anchor: () => this.request?.anchor,
    heightLabel: (percent) =>
      this.localize("camera.stage_height_value", { percent }),
  });
  private readonly _history = new RecordingHistoryController(
    () => this.api,
    () => {
      if (this._scrubbing) this._updatePreview();
      this._resumePendingPlayback();
      this.requestUpdate();
    },
  );
  private readonly _preview = new RecordingHistoryPreview(
    () => this.api,
    () =>
      this.renderRoot.querySelector<HTMLCanvasElement>("canvas") ?? undefined,
    (state) => {
      this._previewLoading = state.loading;
      this._previewFailed = state.failed ?? false;
      if (state.failed && this._scrubbing) {
        this._failedPreviewPath = this._previewPath;
        if (!this._previewRecovered) {
          this._previewRecovered = true;
          this._history.invalidateTimeline();
          this._loadTimeline();
        }
      }
      if (state.timestamp !== undefined)
        this._previewTimestamp = state.timestamp;
      this.requestUpdate();
    },
  );

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._navigate as EventListener,
    );
    this.addEventListener(
      TIMELINE_CHANGE_EVENT,
      this._timelineChanged as EventListener,
    );
    this.addEventListener(
      RECORDED_MEDIA_PROGRESS_EVENT,
      this._progress as EventListener,
    );
    this.addEventListener(RECORDED_MEDIA_ERROR_EVENT, this._mediaError);
    this._opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : undefined;
  }

  public disconnectedCallback(): void {
    this._releaseLiveMute();
    this._toolLayoutObserver?.disconnect();
    this._toolLayoutObserver = undefined;
    this._observedBody = undefined;
    this._observedTools = undefined;
    this.removeEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._navigate as EventListener,
    );
    this.removeEventListener(
      TIMELINE_CHANGE_EVENT,
      this._timelineChanged as EventListener,
    );
    this.removeEventListener(
      RECORDED_MEDIA_PROGRESS_EVENT,
      this._progress as EventListener,
    );
    this.removeEventListener(RECORDED_MEDIA_ERROR_EVENT, this._mediaError);
    this._unsubscribe?.();
    this._preview.disconnect();
    this._history.disconnect();
    this._releaseLive();
    this._spinner.cancel();
    if (this._opener?.isConnected) this._opener.focus();
    super.disconnectedCallback();
  }

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (!changed.has("request")) return;
    this._unsubscribe?.();
    this._releaseLive();
    this._shell.reset();
    this._closed = false;
    this._initialSelectionPending = true;
    this._continuityDate = undefined;
    this._pendingPlayback = undefined;
    this._railRevision += 1;
    this._view = this.request?.initialView ?? "timeline";
    this._timestamp = this.request?.initialTimestamp ?? Date.now() / 1000;
    this._live = this.request?.initialTimestamp === undefined;
    this._snapshot = undefined;
    this._unsubscribe = this.request?.binding.subscribe(this._syncSnapshot);
    this._syncSnapshot();
    if (this._live) this._goLive();
  }

  protected updated(): void {
    if (!this._live && !this._closed)
      this._liveMuteRelease ??= muteLiveForRecordedPlayback(this);
    else this._releaseLiveMute();
    this._shell.update();
    if (!this._closed) {
      this._shell.prepare();
      if (!this._live) void this._shell.reveal();
    }
    this._observeToolLayout();
    if (this._live && !this._liveAttempted && !this._closed) {
      const host = this.renderRoot.querySelector<HTMLElement>(".live-host");
      if (host) {
        this._waitForLive();
        this._liveAttempted = true;
        this._liveLease = this.request?.livePort?.attach(host);
        if (this._liveLease) {
          this._clearLiveDeadline();
          this._liveTimedOut = false;
          void this._revealLive(this._liveLease);
        } else void this._shell.reveal();
        this.requestUpdate();
      }
    }
    const spinner =
      this.renderRoot.querySelector<HTMLElement>(".spinner") ?? undefined;
    if (spinner !== this._spinnerElement) {
      this._spinner.cancel();
      this._spinnerElement = spinner;
      if (spinner && !reducedMotionRequested())
        this._spinner.start(
          spinner,
          { transform: ["rotate(0deg)", "rotate(360deg)"] },
          { duration: 0.8, ease: "linear", repeat: Infinity },
        );
    }
  }

  private _releaseLiveMute(): void {
    this._liveMuteRelease?.();
    this._liveMuteRelease = undefined;
  }

  private async _revealLive(lease: LivePresentationLease): Promise<void> {
    await lease.ready;
    if (
      this._closed ||
      !this._live ||
      this._liveLease !== lease ||
      !lease.active
    )
      return;
    await Promise.all([this._shell.reveal(), lease.transition("target")]);
  }

  private _observeToolLayout(): void {
    const body =
      this.renderRoot.querySelector<HTMLElement>(".body") ?? undefined;
    if (body !== this._observedBody) {
      this._toolLayoutObserver?.disconnect();
      this._observedBody = body;
      if (body && typeof ResizeObserver !== "undefined") {
        this._toolLayoutObserver = new ResizeObserver((entries) => {
          for (const entry of entries)
            this._syncToolRows(entry.contentRect.height);
        });
        this._toolLayoutObserver.observe(body);
      }
    }
    const tools =
      this.renderRoot.querySelector<HTMLElement>(".timeline-tools") ??
      undefined;
    if (tools !== this._observedTools) {
      this._observedTools = tools;
      if (body && tools)
        this._syncToolRows(body.getBoundingClientRect().height);
    }
  }

  private _syncToolRows(height: number): void {
    const tools = this._observedTools;
    if (!tools) return;
    const buttonHeight =
      tools.querySelector("button")?.getBoundingClientRect().height ?? 44;
    const style = getComputedStyle(tools);
    const gap = Number.parseFloat(style.rowGap) || 0;
    const padding =
      (Number.parseFloat(style.paddingBlockStart) || 0) +
      (Number.parseFloat(style.paddingBlockEnd) || 0);
    const rows = Math.max(
      1,
      Math.min(3, Math.floor((height - padding + gap) / (buttonHeight + gap))),
    );
    if (rows === this._toolRows) return;
    this._toolRows = rows;
    this.style.setProperty("--wzc-history-tool-rows", String(rows));
  }

  protected render() {
    const snapshot = this._snapshot;
    if (!snapshot) return nothing;
    const dates = [...snapshot.availableDates].sort();
    const previous = dates
      .filter((date) => date < snapshot.selectedDate)
      .at(-1);
    const next = dates.find((date) => date > snapshot.selectedDate);
    return html`<dialog
      popover="manual"
      role="dialog"
      aria-modal="false"
      tabindex="-1"
      aria-labelledby="history-title"
      @cancel=${this._close}
      @keydown=${this._handleShellKeyDown}
      @click=${this._backdropClick}
    >
      <div class="sheet">
        <header>
          <button
            class="icon-button"
            type="button"
            title=${this.localize("common.close")}
            aria-label=${this.localize("common.close")}
            @click=${this._close}
          >
            ${renderIcon("close")}
          </button>
          <h2 id="history-title">${snapshot.cameraLabel}</h2>
          <span></span>
        </header>
        <div class=${`media ${this._live ? "live" : "recorded"}`}>
          <div class="live-host" ?hidden=${!this._live}></div>
          ${this._live && !this._liveLease ? html`<div class="media-notice" role="status">${this._liveTimedOut ? html`${this.localize("media_player.unavailable")}<button type="button" @click=${this._retryLive}>${this.localize("common.retry")}</button>` : html`<span class="spinner" aria-hidden="true"></span>${this.localize("media_player.loading")}`}</div>` : nothing}
          ${!this._live && this._playback ? html`<wzc-recorded-video-player .api=${this.api} .localize=${this.localize} .request=${this._playback} .hideRecordingTools=${true}></wzc-recorded-video-player>` : nothing}
          <div class="preview" ?hidden=${this._live || !this._showPreview}>
            <canvas></canvas>
            ${this._previewTimestamp !== undefined ? html`<span class="frame-time">${this._formatTime(this._previewTimestamp)}</span>` : nothing}
            ${this._previewLoading ? html`<span class="preview-status" role="status"><span class="spinner" aria-hidden="true"></span>${this.localize("media_player.loading")}</span>` : nothing}
            ${this._previewFailed ? html`<span class="preview-status" role="status">${this.localize("recording_history.preview_unavailable")}</span>` : nothing}
          </div>
          ${!this._live && !this._playback && !this._showPreview ? html`<div class="media-notice">${this.localize(snapshot.loading ? "recordings.loading" : "recording_history.no_recording")}</div>` : nothing}
          ${this._playbackFailed ? html`<div class="media-notice" role="status">${this.localize("media_player.load_failed")}<button type="button" @click=${() => this._playAt(this._timestamp, true)}>${this.localize("common.retry")}</button></div>` : nothing}
          <button
            class="media-resize-handle"
            type="button"
            role="slider"
            title=${this.localize("camera.stage_resize_title")}
            aria-label=${this.localize("camera.stage_height")}
            aria-orientation="vertical"
            aria-valuenow=${String(this._shell.resize.heightPercentage)}
            aria-valuetext=${this.localize("camera.stage_height_value", { percent: this._shell.resize.heightPercentage })}
            @pointerdown=${this._shell.resize.handlePointerDown}
            @pointermove=${this._shell.resize.handlePointerMove}
            @pointerup=${this._shell.resize.handlePointerUp}
            @pointercancel=${this._shell.resize.handlePointerCancel}
            @lostpointercapture=${this._shell.resize.handleLostPointerCapture}
            @dblclick=${this._shell.resize.handleDoubleClick}
            @keydown=${this._shell.resize.handleKeyDown}
          >
            ${renderIcon("chevronDown")}
          </button>
        </div>
        <div class="history-panel">
          <wzc-recording-navigation
            .view=${this._view}
            .dateLabel=${formatHomeAssistantDateKey(this._scrubbing ? homeAssistantDateKey(this._timestamp, this.api?.locale) : snapshot.selectedDate, this.api?.locale)}
            .locale=${this.api?.locale}
            .previousDate=${previous}
            .nextDate=${next}
            .localize=${this.localize}
          ></wzc-recording-navigation>
          <div class="body">
            ${this._view === "timeline" ? this._renderTimeline() : this._renderReviews()}
          </div>
        </div>
      </div>
    </dialog>`;
  }

  private _renderTimeline() {
    const snapshot = this._snapshot!;
    const bounds = this._bounds();
    const reviews = this._history.reviews;
    const markers = this._selectedHours()
      .flatMap((hour) => hour.markers)
      .map((marker) => {
        const review = reviews.find((item) => item.id === marker.id);
        return {
          id: marker.id,
          timestamp: marker.start_time,
          endTime: marker.end_time,
          classification: marker.classification,
          icon: this._objectIcon(review?.labels ?? []),
          label:
            review?.labels.join(", ") ||
            this.localize(`reviews.${marker.classification}`),
        };
      });
    return html`<div class="timeline-layout">
      <wzc-timeline
        .startTime=${bounds.start}
        .endTime=${bounds.end}
        .timestamp=${this._timestamp}
        .live=${this._live}
        .contextKey=${`${snapshot.entityId}:${this._railRevision}`}
        .liveAvailable=${true}
        .visibleDuration=${this._visibleDuration}
        .spans=${this._selectedHours().flatMap((hour) => hour.spans.map((span) => ({ startTime: span.start_time, endTime: span.end_time })))}
        .motion=${(this._history.timeline?.motion ?? []).map((sample) => ({ timestamp: sample.start_time, value: sample.level / 100 }))}
        .markers=${markers}
        .formatTime=${this._formatTime}
        .label=${this.localize("recordings.timeline")}
        .liveLabel=${this.localize("recording_history.live")}
        .disabled=${snapshot.loading && snapshot.availableDates.length === 0}
      ></wzc-timeline>
      <div class="timeline-tools">
        <button
          class="icon-button"
          type="button"
          title=${this.localize("camera.live")}
          aria-label=${this.localize("camera.live")}
          @click=${this._goLive}
        >
          ${renderIcon("arrowUp")}
        </button>
        <button
          class="icon-button"
          type="button"
          title=${this.localize("ptz.zoom_in")}
          aria-label=${this.localize("ptz.zoom_in")}
          ?disabled=${this._visibleDuration <= 3600}
          @click=${() => this._zoom(-3600)}
        >
          +
        </button>
        <button
          class="icon-button"
          type="button"
          title=${this.localize("ptz.zoom_out")}
          aria-label=${this.localize("ptz.zoom_out")}
          ?disabled=${this._visibleDuration >= 24 * 3600}
          @click=${() => this._zoom(3600)}
        >
          −
        </button>
      </div>
      ${this._history.timeline && this._history.timeline.motion_status !== "ready" ? html`<span class="timeline-note">${this.localize("recording_history.motion_unavailable")}</span>` : nothing}
    </div>`;
  }

  private _renderReviews() {
    const history = this._history;
    return html`<div class="review-list">
      ${repeat(
        history.reviews,
        (review) => review.id,
        (review) =>
          this._view === "details"
            ? this._renderDetails(review)
            : this._renderEvent(review),
      )}
      ${history.reviewsLoading ? html`<p role="status">${this.localize("media_player.loading")}</p>` : nothing}
      ${!history.reviewsLoading && !history.reviews.length && !history.reviewsFailed ? html`<p>${this.localize("reviews.empty")}</p>` : nothing}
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
    const icon = this._objectIcon(review.labels);
    return html`<button
      class="event-tile ${review.classification}"
      type="button"
      @click=${() => this._playAt(review.start_time)}
    >
      ${review.thumbnail_url ? html`<img src=${this.api?.resolveUrl(review.thumbnail_url)} alt="" loading="lazy" />` : nothing}
      <span class="event-info"
        ><strong
          >${icon ? html`<span class="object-icon">${renderIcon(icon)}</span>` : nothing}${this._formatTime(review.start_time)}</strong
        ><span>${review.labels.join(", ")}</span
        ><span>${this._reviewDuration(review)}</span
        >${review.zones.length ? html`<span>${review.zones.join(", ")}</span>` : nothing}</span
      >
    </button>`;
  }

  private _renderDetails(review: ReviewItem) {
    const expanded = this._expanded.has(review.id);
    const details = this._history.details.get(review.id);
    const count =
      details?.objects.length ?? new Set(review.related_event_ids).size;
    return html`<article class="detail-tile ${review.classification}">
      <button
        class="detail-heading"
        type="button"
        aria-expanded=${String(expanded)}
        @click=${() => this._toggleDetails(review)}
      >
        <span class="severity"></span
        ><span
          ><strong>${this._formatTime(review.start_time)}</strong
          ><span>${review.labels.join(", ")}</span>
          <span
            >${this.localize(count === 1 ? "reviews.tracking_object_count_one" : "reviews.tracking_object_count", { count: homeAssistantNumberFormat(this.api?.locale).format(count) })}
            · ${this._reviewDuration(review)}</span
          ></span
        >${renderIcon(expanded ? "chevronDown" : "chevronRight")}
      </button>
      ${
        expanded
          ? html`<div class="tracking">
              ${this._history.detailsLoading.has(review.id) ? html`<p role="status">${this.localize("reviews.tracking_loading")}</p>` : nothing}
              ${
                this._history.detailsFailed.has(review.id)
                  ? html`<p role="status">
                        ${this.localize("reviews.tracking_load_failed")}
                      </p>
                      <button
                        type="button"
                        @click=${() => void this._history.loadDetails(review)}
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
                    ${object.events.map((event) => html`<button class="tracking-event" type="button" @click=${() => this._playAt(event.timestamp)}><span>${this._trackingLabel(event, object.label)}${event.score !== null ? html`<span class="tracking-score" title=${this.localize("reviews.tracking_score")}> · ${homeAssistantNumberFormat(this.api?.locale, { style: "percent", maximumFractionDigits: 0 }).format(event.score)}</span>` : nothing}</span><time>${this._formatTime(event.timestamp)}</time></button>`)}
                  </section>`,
              )}
              ${details && !details.objects.length ? html`<p>${this.localize("reviews.tracking_empty")}</p>` : nothing}
            </div>`
          : nothing
      }
    </article>`;
  }

  private _reviewDuration(review: ReviewItem): string {
    return review.end_time === null
      ? this.localize("media_player.in_progress")
      : formatRecordingDuration(
          review.end_time - review.start_time,
          this.api?.locale,
          this.localize,
        );
  }

  private _trackingLabel(event: ReviewTrackingEvent, label: string): string {
    return this.localize(`reviews.tracking_${event.kind}`, {
      label,
      zones: event.zones.join(", "),
    });
  }

  private _objectIcon(
    labels: readonly string[],
  ): "car" | "account" | undefined {
    if (
      labels.some((label) =>
        ["car", "bus", "truck", "motorcycle"].includes(label),
      )
    )
      return "car";
    return labels.includes("person") ? "account" : undefined;
  }

  private _toggleDetails(review: ReviewItem): void {
    if (this._expanded.has(review.id)) this._expanded.delete(review.id);
    else {
      this._expanded.add(review.id);
      void this._history.loadDetails(review);
    }
    this.requestUpdate();
  }

  private readonly _syncSnapshot = (): void => {
    const snapshot = this.request?.binding.snapshot();
    if (!snapshot || this._closed) return;
    const previous = this._snapshot;
    const cameraChanged = previous && previous.entityId !== snapshot.entityId;
    const dayChanged =
      previous && previous.selectedDate !== snapshot.selectedDate;
    const continuity =
      !cameraChanged &&
      dayChanged &&
      this._continuityDate === snapshot.selectedDate;
    this._snapshot = snapshot;
    if (cameraChanged || (dayChanged && !continuity)) {
      if (cameraChanged) this._continuityDate = undefined;
      this._releaseLive();
      this._preview.disconnect();
      this._previewTimestamp = undefined;
      this._failedPreviewPath = undefined;
      this._previewRecovered = false;
      this._showPreview = false;
      this._playback = undefined;
      this._playbackHour = undefined;
      this._pendingPlayback = undefined;
      this._expanded.clear();
      this._initialSelectionPending = true;
      this._railRevision += 1;
      if (!this._today()) this._live = false;
      if (!this._live) this._timestamp = 0;
    }
    if (dayChanged) this._continuityDate = undefined;
    this._history.configure(snapshot, this._timestamp || undefined);
    if (!snapshot.loading && this._initialSelectionPending && !this._live) {
      this._initialSelectionPending = false;
      const hours = snapshot.hours.filter(
        (hour) =>
          !hour.source_entity_id || hour.source_entity_id === snapshot.entityId,
      );
      if (hours.length) {
        const start = Math.min(...hours.map((hour) => hour.start_time));
        const end = Math.max(...hours.map((hour) => hour.end_time));
        const sameDay =
          this._timestamp &&
          homeAssistantDateKey(this._timestamp, this.api?.locale) ===
            snapshot.selectedDate;
        this._timestamp = sameDay
          ? Math.max(start, Math.min(this._timestamp, end - 1))
          : end - 1;
        this._playAt(this._timestamp);
      }
    }
    this._resumePendingPlayback();
    this._loadTimeline();
    this.requestUpdate();
  };

  private _selectedHours(): readonly RecordingHour[] {
    return this._history.availability.hours();
  }

  private _bounds(): { start: number; end: number } {
    return this._history.availability.bounds();
  }

  private _selectTimestampDay(timestamp: number): void {
    const date = homeAssistantDateKey(timestamp, this.api?.locale);
    if (this._snapshot?.selectedDate === date) return;
    this._continuityDate = date;
    this.request?.binding.selectDate(date);
  }

  private _resumePendingPlayback(): void {
    const timestamp = this._pendingPlayback;
    if (
      timestamp === undefined ||
      this._live ||
      this._scrubbing ||
      this._closed
    )
      return;
    const date = homeAssistantDateKey(timestamp, this.api?.locale);
    if (!this._history.availability.hasDay(date)) return;
    this._pendingPlayback = undefined;
    this._playAt(timestamp);
  }

  private _today(): boolean {
    return (
      this._snapshot?.selectedDate ===
      homeAssistantDateKey(Date.now() / 1000, this.api?.locale)
    );
  }

  private _loadTimeline(): void {
    if (!this._snapshot?.availableDates.length) return;
    const bounds = this._bounds();
    const target = Math.max(
      bounds.start,
      Math.min(bounds.end, this._timestamp),
    );
    // Hour alignment avoids a new metadata request on every pointer movement.
    const halfWindow = Math.min(12 * 3600, this._visibleDuration / 2 + 3600);
    const start = Math.max(
      bounds.start,
      Math.floor((target - halfWindow) / 3600) * 3600,
    );
    const end = Math.min(
      bounds.end,
      Math.ceil((target + halfWindow) / 3600) * 3600,
    );
    void this._history.loadTimeline(
      start,
      end,
      Math.max(5, Math.round(this._visibleDuration / 100)),
      target,
    );
  }

  private readonly _timelineChanged = (
    event: CustomEvent<TimelineChangeDetail>,
  ): void => {
    event.stopPropagation();
    const detail = event.detail;
    if (detail.phase === "start") {
      this._previewRecovered = false;
      this._failedPreviewPath = undefined;
    }
    if (detail.live) {
      this._goLive();
      return;
    }
    this._releaseLive();
    this._live = false;
    this._timestamp = detail.timestamp;
    this._history.availability.ensure(this._timestamp);
    this._scrubbing = detail.phase !== "commit" && detail.phase !== "cancel";
    if (this._scrubbing) {
      this._player()?.pause();
      this._showPreview = true;
      this._loadTimeline();
      this._updatePreview();
    } else {
      this._preview.cancel();
      this._previewLoading = false;
      this._playAt(this._timestamp);
    }
    this.requestUpdate();
  };

  private _updatePreview(): void {
    if (!this._scrubbing) return;
    const previews = this._history.timeline?.previews ?? [];
    const preview =
      previews.find(
        (item) =>
          item.kind === "video" &&
          item.start_time <= this._timestamp &&
          item.end_time > this._timestamp,
      ) ??
      previews.find(
        (item) =>
          item.start_time <= this._timestamp && item.end_time > this._timestamp,
      );
    if (preview && preview.url !== this._failedPreviewPath) {
      this._previewPath = preview.url;
      void this._preview.show(preview, this._timestamp);
    } else {
      this._preview.cancel();
      this._previewLoading = false;
      this._previewFailed = true;
    }
  }

  private _playAt(timestamp: number, retry = false): void {
    const snapshot = this._snapshot;
    if (!snapshot) return;
    this._releaseLive();
    this._live = false;
    this._scrubbing = false;
    this._preview.cancel();
    this._playbackFailed = false;
    this._initialSelectionPending = false;
    this._history.availability.ensure(timestamp);
    const date = homeAssistantDateKey(timestamp, this.api?.locale);
    if (!this._history.availability.hasDay(date)) {
      this._pendingPlayback = timestamp;
      this._timestamp = timestamp;
      this._playback = undefined;
      this._playbackHour = undefined;
      this._showPreview = false;
      this._selectTimestampDay(timestamp);
      this.requestUpdate();
      return;
    }
    this._pendingPlayback = undefined;
    const hours = this._selectedHours();
    const hour =
      hours.find((item) =>
        item.spans.some(
          (span) => timestamp >= span.start_time && timestamp < span.end_time,
        ),
      ) ??
      [...hours]
        .sort((a, b) => a.start_time - b.start_time)
        .find((item) => item.end_time > timestamp);
    if (!hour) {
      this._timestamp = timestamp;
      this._playback = undefined;
      this._playbackHour = undefined;
      this._showPreview = false;
      this.requestUpdate();
      this._selectTimestampDay(timestamp);
      return;
    }
    const span = hour.spans.find((item) => item.end_time > timestamp);
    this._timestamp = Math.max(timestamp, span?.start_time ?? hour.start_time);
    this._waitingTimestamp = this._timestamp;
    if (this._playbackHour === hour && this._playback && !retry) {
      this._player()?.seekToTimestamp(this._timestamp);
      this._player()?.play();
    } else {
      this._playbackHour = hour;
      this._playback = {
        id: `history:${hour.id}:${++this._playbackGeneration}`,
        kind: "video",
        presentation: "recording",
        title: snapshot.cameraLabel,
        sources: hour.playback_sources,
        preferredTransport: hour.preferred_transport,
        initialTimestamp: this._timestamp,
        timeline: {
          entityId: snapshot.entityId,
          camera: hour.camera,
          startTime: hour.timeline_start_time,
          endTime: hour.timeline_end_time,
          availableStartTime: hour.start_time,
          availableEndTime: hour.end_time,
          selectionStartTime: hour.selection_start_time,
          selectionEndTime: hour.selection_end_time,
          markers: [],
          selectionSpans: hour.selection_spans.map((item) => ({
            startTime: item.start_time,
            endTime: item.end_time,
          })),
          spans: hour.spans.map((item) => ({
            startTime: item.start_time,
            endTime: item.end_time,
            mediaOffset: item.media_offset,
          })),
        },
      };
    }
    this.requestUpdate();
    this._selectTimestampDay(this._timestamp);
  }

  private readonly _progress = (
    event: CustomEvent<RecordedMediaProgress>,
  ): void => {
    const progress = event.detail;
    if (
      this._scrubbing ||
      this._live ||
      progress.requestId !== this._playback?.id ||
      !progress.ready
    )
      return;
    if (
      this._waitingTimestamp !== undefined &&
      Math.abs(progress.timestamp - this._waitingTimestamp) > 2
    )
      return;
    this._waitingTimestamp = undefined;
    this._showPreview = false;
    this._timestamp = progress.timestamp;
    this.request?.onPosition?.(progress.entityId, progress.timestamp);
    this.requestUpdate();
  };

  private readonly _mediaError = (event: Event): void => {
    event.stopPropagation();
    this._playbackFailed = true;
    this._showPreview = false;
    this.requestUpdate();
  };

  private _player(): RecordedVideoPlayer | undefined {
    return (
      this.renderRoot.querySelector<RecordedVideoPlayer>(
        "wzc-recorded-video-player",
      ) ?? undefined
    );
  }

  private readonly _goLive = (): void => {
    if (this._liveLease && !this._liveLease.active) this._releaseLive();
    this._preview.cancel();
    this._player()?.pause();
    this._playback = undefined;
    this._playbackHour = undefined;
    this._showPreview = false;
    this._playbackFailed = false;
    this._scrubbing = false;
    this._pendingPlayback = undefined;
    this._timestamp = Date.now() / 1000;
    this._live = true;
    if (!this._today()) this._selectTimestampDay(this._timestamp);
    this.requestUpdate();
  };

  private _releaseLive(): Promise<boolean> {
    this._stopWaitingForLive();
    const lease = this._liveLease;
    this._liveLease = undefined;
    this._liveAttempted = false;
    this._liveTimedOut = false;
    this._liveDeadlineStarted = false;
    return lease?.release() ?? Promise.resolve(true);
  }

  private _waitForLive(): void {
    this._unsubscribeLive ??= this.request?.livePort?.subscribe?.(() => {
      if (
        !this.isConnected ||
        !this._live ||
        this._liveLease?.active ||
        this._closed
      )
        return;
      const lease = this._liveLease;
      this._liveLease = undefined;
      if (lease) {
        lease.release();
        this._stopWaitingForLive();
        this._liveTimedOut = false;
      }
      this._liveAttempted = false;
      this.requestUpdate();
    });
    if (this._liveDeadlineStarted) return;
    this._liveDeadlineStarted = true;
    this._liveTimer = window.setTimeout(() => {
      this._liveTimer = undefined;
      this._liveTimedOut = true;
      this.requestUpdate();
    }, 10_000);
  }

  private _clearLiveDeadline(): void {
    if (this._liveTimer !== undefined) window.clearTimeout(this._liveTimer);
    this._liveTimer = undefined;
    this._liveDeadlineStarted = false;
  }

  private _stopWaitingForLive(): void {
    this._clearLiveDeadline();
    this._unsubscribeLive?.();
    this._unsubscribeLive = undefined;
  }

  private readonly _retryLive = (): void => {
    this._releaseLive();
    this.requestUpdate();
  };

  private _zoom(change: number): void {
    this._visibleDuration = Math.max(
      3600,
      Math.min(24 * 3600, this._visibleDuration + change),
    );
    this._loadTimeline();
    this.requestUpdate();
  }

  private readonly _navigate = (
    event: CustomEvent<RecordingNavigationIntent>,
  ): void => {
    event.stopPropagation();
    const intent = event.detail;
    if (intent.kind === "view") {
      if (intent.view === "hourly") this._close();
      else {
        this._view = intent.view;
        this.requestUpdate();
      }
      return;
    }
    const snapshot = this._snapshot;
    if (!snapshot) return;
    const dates = [...snapshot.availableDates].sort();
    const date =
      intent.direction < 0
        ? dates.filter((value) => value < snapshot.selectedDate).at(-1)
        : dates.find((value) => value > snapshot.selectedDate);
    if (date) {
      this._continuityDate = undefined;
      this._releaseLive();
      this._live = false;
      this.request?.binding.selectDate(date);
    }
  };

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

  private readonly _backdropClick = (event: MouseEvent): void => {
    if (event.target === event.currentTarget) this._close();
  };

  private readonly _handleShellKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") void this._close(event);
  };

  private readonly _close = async (event?: Event): Promise<void> => {
    event?.preventDefault();
    if (this._closed) return;
    const request = this.request;
    this._closed = true;
    this._preview.disconnect();
    this._player()?.pause();
    const lease = this._liveLease;
    const [closed] = await Promise.all([
      this._shell.close(),
      lease?.active ? lease.transition("source") : Promise.resolve(true),
    ]);
    if (!closed || request !== this.request) return;
    await this._releaseLive();
    if (request !== this.request || !this._closed) return;
    this._shell.finishClose();
    this._releaseLiveMute();
    this.dispatchEvent(
      new CustomEvent(RECORDING_HISTORY_CLOSE_EVENT, {
        bubbles: true,
        composed: true,
        detail: {
          timestamp: this._live ? undefined : this._timestamp,
          entityId: this._snapshot?.entityId,
          view: this._view,
        },
      }),
    );
  };

  public static styles = recordingHistoryStyles;
}

if (!customElements.get(RECORDING_HISTORY_TAG))
  customElements.define(RECORDING_HISTORY_TAG, RecordingHistory);

declare global {
  interface HTMLElementTagNameMap {
    [RECORDING_HISTORY_TAG]: RecordingHistory;
  }
}
