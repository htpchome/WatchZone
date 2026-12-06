import { html, LitElement, nothing } from "lit";
import type { RecordingHour, RecordingPreview } from "../../../api/recordings";
import type { ReviewItem } from "../../../api/reviews";
import {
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
import {
  RECORDING_HISTORY_TAG,
  type RecordingHistoryRequest,
  type RecordingHistorySnapshot,
  type RecordingView,
} from "../../../core/recording-history";
import { renderIcon } from "../../../ui/icons";
import { objectIcon } from "../../../ui/icons/objects";
import {
  TIMELINE_CHANGE_EVENT,
  type TimelineChangeDetail,
} from "../../../ui/timeline";
import "../../../ui/timeline";
import { RecordingHistoryController } from "./controller";
import { recordingHistoryStyles } from "./recording-history.styles";
import "./day-list";
import { recordingRequest } from "./recording-request";

/** Inline history content; Camera owns all finite and Live media presentation. */
export class RecordingHistory extends LitElement {
  public static properties = {
    api: { attribute: false },
    localize: { attribute: false },
    request: { attribute: false },
    view: { attribute: false },
    roundedCorners: { type: Boolean, attribute: false },
    shadows: { type: Boolean, attribute: false },
    includeReview: { attribute: false },
  };
  public api?: HomeAssistantApi;
  public localize: LocalizeFunction = englishLocalize;
  public request?: RecordingHistoryRequest;
  public roundedCorners = true;
  public shadows = true;
  public includeReview?: (review: ReviewItem) => boolean;
  public view: Exclude<RecordingView, "hourly"> = "timeline";
  private _snapshot?: RecordingHistorySnapshot;
  private _continuityDate?: string;
  private _pendingPlayback?: number;
  private _initialSelectionPending = true;
  private _railRevision = 0;
  private _unsubscribe?: () => void;
  private _timestamp = 0;
  private _live = false;
  private _scrubbing = false;
  private _visibleDuration = 3600;
  private _playback?: RecordedMediaRequest;
  private _playbackHour?: RecordingHour;
  private _playbackGeneration = 0;
  private _waitingTimestamp?: number;
  private _failedPreviewPath?: string;
  private _previewRecovered = false;
  private readonly _history = new RecordingHistoryController(
    () => this.api,
    () => {
      this.request?.onReviews?.(this._history.reviews);
      if (this._scrubbing) this._updatePreview();
      this._resumePendingPlayback();
      this.requestUpdate();
    },
  );
  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      TIMELINE_CHANGE_EVENT,
      this._timelineChanged as EventListener,
    );
  }
  public disconnectedCallback(): void {
    this.removeEventListener(
      TIMELINE_CHANGE_EVENT,
      this._timelineChanged as EventListener,
    );
    queueMicrotask(() => {
      if (this.isConnected) return;
      this._unsubscribe?.();
      this._history.disconnect();
      this.request?.onPlayback(undefined);
    });
    super.disconnectedCallback();
  }
  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (!changed.has("request")) {
      if (changed.has("view")) {
        if (this.view !== "timeline") this.request?.onPlayback(undefined);
        else if (this._live) this._goLive();
        else this._syncSnapshot();
      }
      return;
    }
    if (!changed.has("view"))
      this.view = this.request?.initialView ?? "timeline";
    this._unsubscribe?.();
    this._initialSelectionPending = true;
    this._continuityDate = undefined;
    this._pendingPlayback = undefined;
    this._railRevision++;
    this._playback = undefined;
    this._playbackHour = undefined;
    this._scrubbing = false;
    this._timestamp = this.request?.initialTimestamp ?? Date.now() / 1000;
    const snapshot = this.request?.binding.snapshot();
    this._live =
      this.request?.initialTimestamp === undefined &&
      snapshot?.selectedDate ===
        homeAssistantDateKey(Date.now() / 1000, this.api?.locale);
    this._snapshot = undefined;
    this._unsubscribe = this.request?.binding.subscribe(this._syncSnapshot);
    this._syncSnapshot();
    if (this._live) this.request?.onPlayback(undefined);
  }
  protected updated(): void {
    this.style.setProperty(
      "--wzc-history-tile-radius",
      this.roundedCorners ? "var(--wzc-event-tile-radius)" : "0px",
    );
    this.style.setProperty(
      "--wzc-history-tile-shadow",
      this.shadows ? "var(--wzc-event-tile-shadow)" : "none",
    );
  }

  protected render() {
    if (!this._snapshot) return nothing;
    return this.view === "timeline"
      ? this._renderTimeline()
      : html`<wzc-recording-history-list
          .api=${this.api}
          .localize=${this.localize}
          .controller=${this._history}
          .includeReview=${this.includeReview}
          .descriptor=${{ entityId: this._snapshot.entityId, cameraLabel: this._snapshot.cameraLabel, selectedDate: this._snapshot.selectedDate, view: this.view, roundedCorners: this.roundedCorners, shadows: this.shadows }}
        ></wzc-recording-history-list>`;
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
          objectIcon: objectIcon(review?.labels ?? []),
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
          ${renderIcon("eye")}
        </button>
        <button
          class="icon-button"
          type="button"
          title=${this.localize("ptz.zoom_in")}
          aria-label=${this.localize("ptz.zoom_in")}
          ?disabled=${this._visibleDuration <= 3600}
          @click=${() => this._zoom(-3600)}
        >
          ${renderIcon("plus")}
        </button>
        <button
          class="icon-button"
          type="button"
          title=${this.localize("ptz.zoom_out")}
          aria-label=${this.localize("ptz.zoom_out")}
          ?disabled=${this._visibleDuration >= 24 * 3600}
          @click=${() => this._zoom(3600)}
        >
          ${renderIcon("minus")}
        </button>
      </div>
      ${this._history.timeline && this._history.timeline.motion_status !== "ready" ? html`<span class="timeline-note">${this.localize("recording_history.motion_unavailable")}</span>` : nothing}
    </div>`;
  }

  private readonly _syncSnapshot = (): void => {
    const snapshot = this.request?.binding.snapshot();
    if (!snapshot) return;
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
      this._failedPreviewPath = undefined;
      this._previewRecovered = false;
      this._playback = undefined;
      this._playbackHour = undefined;
      this._pendingPlayback = undefined;
      this._live = Boolean(cameraChanged);
      this._initialSelectionPending = !this._live;
      this._railRevision += 1;
      this._scrubbing = false;
      this._waitingTimestamp = undefined;
      this._timestamp = this._live ? Date.now() / 1000 : 0;
    }
    if (dayChanged) this._continuityDate = undefined;
    this._history.configure(snapshot, this._timestamp || undefined);
    if (cameraChanged && this.view === "timeline") {
      this._goLive();
      this._loadTimeline();
      return;
    }
    if (
      this.view === "timeline" &&
      !snapshot.loading &&
      this._initialSelectionPending &&
      !this._live
    ) {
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
    if (this.view === "timeline" && !this._live) this._publishPlayback();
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
      !this.isConnected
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
    this._live = false;
    this._timestamp = detail.timestamp;
    this._history.availability.ensure(this._timestamp);
    this._scrubbing = detail.phase !== "commit" && detail.phase !== "cancel";
    if (this._scrubbing) {
      this._loadTimeline();
      this._updatePreview();
    } else {
      this._playAt(this._timestamp);
    }
    this.requestUpdate();
  };

  private _updatePreview(): void {
    if (!this._scrubbing) return;
    const previews = this._history.timeline?.previews ?? [];
    const covers = (item: RecordingPreview) =>
      item.start_time <= this._timestamp && item.end_time > this._timestamp;
    const preview =
      previews.find((item) => item.kind === "video" && covers(item)) ??
      previews.find(covers);
    const usable =
      preview?.url !== this._failedPreviewPath ? preview : undefined;
    this.request?.onPlayback({
      request: this._playback,
      timestamp: this._timestamp,
      scrubbing: true,
      preview: usable,
      pending: !usable,
      onPreviewError: () => this._previewError(preview?.url),
    });
  }

  private _previewError(path?: string): void {
    if (!this._scrubbing || !path) return;
    this._failedPreviewPath = path;
    if (!this._previewRecovered) {
      this._previewRecovered = true;
      this._history.invalidateTimeline();
      this._loadTimeline();
    }
    this._updatePreview();
  }

  private _playAt(timestamp: number, retry = false): void {
    const snapshot = this._snapshot;
    if (!snapshot) return;
    this._live = false;
    this._scrubbing = false;
    this._initialSelectionPending = false;
    this._history.availability.ensure(timestamp);
    const date = homeAssistantDateKey(timestamp, this.api?.locale);
    if (!this._history.availability.hasDay(date)) {
      this._pendingPlayback = timestamp;
      this._timestamp = timestamp;
      this._playback = undefined;
      this._playbackHour = undefined;
      this._selectTimestampDay(timestamp);
      this._publishPlayback();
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
      this._publishPlayback();
      this.requestUpdate();
      this._selectTimestampDay(timestamp);
      return;
    }
    const span = hour.spans.find((item) => item.end_time > timestamp);
    this._timestamp = Math.max(timestamp, span?.start_time ?? hour.start_time);
    this._waitingTimestamp = this._timestamp;
    if (this._playbackHour === hour && this._playback && !retry) {
      // Camera owns the player and seeks the retained request to this target.
    } else {
      this._playbackHour = hour;
      this._playback = recordingRequest(
        hour,
        snapshot.entityId,
        snapshot.cameraLabel,
        this._timestamp,
        `history:${hour.id}:${++this._playbackGeneration}`,
        this._progress,
      );
    }
    this._publishPlayback();
    this.requestUpdate();
    this._selectTimestampDay(this._timestamp);
  }

  private _publishPlayback(): void {
    if (this.view === "timeline")
      this.request?.onPlayback({
        request: this._playback,
        timestamp: this._timestamp,
        scrubbing: false,
        pending: this._pendingPlayback !== undefined,
      });
  }

  private readonly _progress = (progress: RecordedMediaProgress): void => {
    if (
      !this.isConnected ||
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
    this._timestamp = progress.timestamp;
    this.request?.onPosition?.(progress.entityId, progress.timestamp);
    this.requestUpdate();
  };

  private readonly _goLive = (): void => {
    this._playback = undefined;
    this._playbackHour = undefined;
    this._scrubbing = false;
    this._pendingPlayback = undefined;
    this._timestamp = Date.now() / 1000;
    this._live = true;
    this.request?.onPlayback(undefined);
    if (!this._today()) this._selectTimestampDay(this._timestamp);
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

  public static styles = recordingHistoryStyles;
}
if (!customElements.get(RECORDING_HISTORY_TAG))
  customElements.define(RECORDING_HISTORY_TAG, RecordingHistory);
declare global {
  interface HTMLElementTagNameMap {
    [RECORDING_HISTORY_TAG]: RecordingHistory;
  }
}
