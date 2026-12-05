import { html, LitElement } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";

import type { RecordingHour } from "../../../api/recordings";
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
import {
  RECORDING_HISTORY_CLOSE_EVENT,
  RECORDING_NAVIGATION_EVENT,
} from "../../../core/recording-history";
import type { RecordedMediaProgress } from "../../../core/recorded-media";
import type {
  RecordingHistoryBinding,
  RecordingHistoryRequest,
  RecordingNavigationIntent,
  RecordingView,
} from "../../../core/recording-history";
import { formatRecordingDuration } from "../../../ui/recording-duration";
import { renderIcon } from "../../../ui/icons";
import "../../../ui/activity-list/media-day-header";
import "../../../ui/recording-navigation";
import { ScrollTopVisibilityController } from "../../../ui/scroll-top";
import { ToastManager } from "../../../ui/toast/manager";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { CameraSessionContext } from "../../camera-session-context";
import type { MediaDateContext } from "../../media-date-context";
import { RecordingsController } from "./recordings.controller";
import { recordingsStyles } from "./recordings.styles";

/** Active-camera recordings grouped into provider-normalized hourly ranges. */
export class RecordingsModule extends LitElement {
  public static properties = {
    anchor: { attribute: false },
    api: { attribute: false },
    cameraSelection: { attribute: false },
    cameraSession: { attribute: false },
    localize: { attribute: false },
    mediaDate: { attribute: false },
    roundedCorners: { attribute: false, type: Boolean },
    shadows: { attribute: false, type: Boolean },
    targetModuleId: { attribute: false },
  };

  public api?: HomeAssistantApi;
  public anchor?: HTMLElement;
  public cameraSelection?: CameraSelectionContext;
  public cameraSession?: CameraSessionContext;
  public localize: LocalizeFunction = englishLocalize;
  public mediaDate?: MediaDateContext;
  public roundedCorners = true;
  public shadows = true;
  public targetModuleId = "";
  private _historyRequest?: RecordingHistoryRequest;
  private _historyReady = false;
  private _historyLoad?: Promise<void>;
  private _historyGeneration = 0;
  private _lastPosition?: { entityId: string; timestamp: number };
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
    subscribe: (listener) => this._recordings.subscribe(listener),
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
          .view=${"hourly"}
          .dateLabel=${this._dayLabel(hours)}
          .previousDate=${previousDate}
          .nextDate=${nextDate}
          .localize=${this.localize}
          .locale=${this.api?.locale}
        ></wzc-recording-navigation>
        <div class="scroller" @scroll=${this._handleScroll}>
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
        <wzc-scroll-top
          .label=${this.localize("common.top")}
          ?hidden=${!this._scrollTopVisibility.visible}
          @click=${this._scrollToTop}
        ></wzc-scroll-top>
      </div>
      ${
        this._historyReady && this._historyRequest
          ? html`<wzc-recording-history
              .api=${this.api}
              .localize=${this.localize}
              .request=${this._historyRequest}
            ></wzc-recording-history>`
          : null
      }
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
    } else if (event.detail.view !== "hourly")
      void this._openHistory(event.detail.view);
  };

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._handleNavigation as EventListener,
    );
    this.addEventListener(
      RECORDING_HISTORY_CLOSE_EVENT,
      this._closeHistory as EventListener,
    );
  }

  private async _openHistory(
    view: Exclude<RecordingView, "hourly">,
  ): Promise<void> {
    const entityId = this._historyEntityId;
    const anchor = this.anchor;
    if (!entityId || !anchor?.isConnected) return;
    const generation = ++this._historyGeneration;
    const timestamp =
      this._lastPosition?.entityId === entityId
        ? this._lastPosition.timestamp
        : undefined;
    this._recordings.selectDate(
      homeAssistantDateKey(timestamp ?? Date.now() / 1000, this.api?.locale),
    );
    try {
      this._historyLoad ??= import("../../../features/media-viewer").then(
        (module) => module.loadRecordingHistoryPresentation(),
      );
      await this._historyLoad;
      if (!this.isConnected || generation !== this._historyGeneration) return;
      this.dispatchEvent(
        new CustomEvent(RECORDED_VIDEO_CLOSE_EVENT, {
          bubbles: true,
          composed: true,
        }),
      );
      this._historyReady = true;
      this._historyRequest = {
        anchor,
        binding: this._historyBinding,
        initialTimestamp: timestamp,
        initialView: view,
        livePort: {
          attach: (host) =>
            this.cameraSession?.livePresentation?.present(
              this._historyEntityId,
              host,
            ),
          subscribe: (listener) => {
            let registry = this.cameraSession?.livePresentation;
            let unsubscribeRegistry = registry?.subscribe(listener);
            const unsubscribeSession = this.cameraSession?.subscribe(() => {
              const next = this.cameraSession?.livePresentation;
              if (registry !== next) {
                unsubscribeRegistry?.();
                registry = next;
                unsubscribeRegistry = registry?.subscribe(listener);
              }
              listener();
            });
            return () => {
              unsubscribeRegistry?.();
              unsubscribeSession?.();
            };
          },
        },
        onPosition: (entityId, timestamp) => {
          this._lastPosition = { entityId, timestamp };
        },
      };
      this.requestUpdate();
    } catch {
      this._historyLoad = undefined;
      this._toasts.error(this.localize("recordings.load_failed"), {
        key: "recording-history-load",
      });
    }
  }

  private readonly _closeHistory = (
    event: CustomEvent<{ entityId: string; timestamp?: number }>,
  ): void => {
    event.stopPropagation();
    if (event.detail.timestamp !== undefined)
      this._lastPosition = {
        entityId: event.detail.entityId,
        timestamp: event.detail.timestamp,
      };
    else this._lastPosition = undefined;
    this._historyRequest = undefined;
    this._historyGeneration += 1;
    this.requestUpdate();
  };

  public disconnectedCallback(): void {
    this.removeEventListener(
      RECORDING_NAVIGATION_EVENT,
      this._handleNavigation as EventListener,
    );
    this.removeEventListener(
      RECORDING_HISTORY_CLOSE_EVENT,
      this._closeHistory as EventListener,
    );
    this._historyGeneration += 1;
    this._historyRequest = undefined;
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
