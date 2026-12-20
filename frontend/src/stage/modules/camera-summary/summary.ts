import { adjacentDate, homeAssistantDayStart } from "../../../core/civil-day";
import { html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import {
  CAMERA_SUMMARY_TAG,
  DAY_STEPPER_CHANGE_EVENT,
} from "../../../core/constants";
import { cameraLabel } from "../../../core/camera-navigation";
import {
  homeAssistantTimeFormatter,
  homeAssistantDateKey,
  resolvedHomeAssistantTimeZone,
} from "../../../core/date-time";
import type {
  HomeAssistant,
  HomeAssistantApi,
} from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import "../../../ui/badge";
import type { DayStepperChangeDetail } from "../../../ui/day-stepper";
import {
  activityBadgePresentations,
  capitalizeActivityLabels,
  renderActivityBadge,
} from "../../../ui/activity-list/badge-presentations";
import { renderOutlinedButton } from "../../../ui/controls/outlined-button";
import { renderIcon } from "../../../ui/icons";
import {
  renderTimelineTicks,
  renderTimelineTimeMarkers,
} from "../../../ui/timeline/time-markers";
import { horizontalTimelineTicks } from "../../../ui/timeline/geometry";
import { formatRecordingDuration } from "../../../ui/recording-duration";
import {
  ACTIVITY_FILTER_CAMERAS_CHANGE_EVENT,
  type ActivityFilterCamerasChangeDetail,
} from "../../activity/activity-filter";
import {
  ActivityFilterContext,
  activityFilterSelectionChanged,
  activityReviewFacet,
  hasActivityFilters,
  reviewMatchesActivityFilters,
} from "../../activity/activity-filter-context";
import type { StageNavigationContext } from "../../stage-navigation-context";
import {
  SummaryActivityController,
  type SummaryActivity,
} from "./activity.controller";
import type { SummaryCamera } from "./index";
import { summaryStyles } from "./summary.styles";
import {
  DEFAULT_ZOOM,
  MAX_ZOOM,
  isPersonLabel,
  timelineTrackWidth,
  timelineMarkers,
  timelinePosition,
  timelineWindow,
  type TimelineWindow,
} from "./timeline";
import { TimelineDrag } from "./timeline-drag";

const ROWS_PER_PAGE = 50;
const CAMERA_COLORS = [
  "blue",
  "orange",
  "green",
  "purple",
  "pink",
  "cyan",
  "yellow",
  "red",
  "indigo",
  "emerald",
  "amber",
  "rose",
  "neutral",
] as const;

export class CameraSummary extends LitElement {
  public static properties = {
    api: { attribute: false },
    hass: { attribute: false },
    cameras: { attribute: false },
    navigation: { attribute: false },
    localize: { attribute: false },
    _date: { state: true },
    _selected: { state: true },
    _rowLimit: { state: true },
    _center: { state: true },
    _width: { state: true },
    _zoom: { state: true },
    _cluster: { state: true },
    _hiddenCameras: { state: true },
  };
  public static styles = summaryStyles;

  public api?: HomeAssistantApi;
  public hass?: HomeAssistant;
  public cameras: readonly SummaryCamera[] = [];
  public navigation?: StageNavigationContext;
  public localize: LocalizeFunction = englishLocalize;
  private _date?: string;
  private _selected?: string;
  private _rowLimit = ROWS_PER_PAGE;
  private _bounds?: TimelineWindow & { key: string };
  private _center?: number;
  private _today = "";
  private _now?: number;
  private _clockTimer?: number;
  private _width = 360;
  private _zoom = DEFAULT_ZOOM;
  private _cluster?: readonly SummaryActivity[];
  private _hiddenCameras = new Set<string>();
  private _cameraIds: readonly string[] = [];
  private readonly _drag = new TimelineDrag();
  private readonly _filters = new ActivityFilterContext();
  private _unsubscribeFilter?: () => void;
  private _facetDate?: string;
  private _publishedItems?: readonly SummaryActivity[];
  private _publishedHidden?: ReadonlySet<string>;
  private _clocks!: [Intl.DateTimeFormat, Intl.DateTimeFormat];
  private readonly _activity = new SummaryActivityController(this);
  private readonly _size = new ResizeObserver(([entry]) => {
    this._width = entry.contentRect.width;
  });

  public override connectedCallback(): void {
    super.connectedCallback();
    this._clockTimer = window.setInterval(() => {
      if (this._now !== undefined && !document.hidden) this.requestUpdate();
    }, 15000);
    this.addEventListener(DAY_STEPPER_CHANGE_EVENT, this._changeDay);
    this.addEventListener(
      ACTIVITY_FILTER_CAMERAS_CHANGE_EVENT,
      this._changeCameras,
    );
    let previous = this._filters.stateFor(CAMERA_SUMMARY_TAG);
    this._unsubscribeFilter = this._filters.subscribe(
      CAMERA_SUMMARY_TAG,
      (state) => {
        if (activityFilterSelectionChanged(previous, state))
          this._cluster = undefined;
        previous = state;
        this.requestUpdate();
      },
    );
    this._observePlot();
  }

  public override disconnectedCallback(): void {
    this.removeEventListener(DAY_STEPPER_CHANGE_EVENT, this._changeDay);
    this.removeEventListener(
      ACTIVITY_FILTER_CAMERAS_CHANGE_EVENT,
      this._changeCameras,
    );
    this._unsubscribeFilter?.();
    this._unsubscribeFilter = undefined;
    this._drag.end();
    this._size.disconnect();
    window.clearInterval(this._clockTimer);
    super.disconnectedCallback();
  }

  protected override firstUpdated(): void {
    this._observePlot();
  }

  private _observePlot(): void {
    const plot = this.renderRoot.querySelector(".plot");
    if (plot && this.isConnected) this._size.observe(plot);
  }

  protected override willUpdate(): void {
    const locale = this.api?.locale;
    this._clocks = [
      homeAssistantTimeFormatter(locale),
      homeAssistantTimeFormatter(locale, true),
    ];
    const now = Date.now() / 1000;
    const today = homeAssistantDateKey(now, locale);
    if (
      !this._date ||
      (this._date === this._today && this._center === Infinity)
    )
      this._date = today;
    this._today = today;
    this._now = this._date === today ? now : undefined;
    const timezone = resolvedHomeAssistantTimeZone(locale);
    const key = `${this._date}:${timezone}`;
    if (this._bounds?.key !== key) {
      this._drag.end();
      this._center = undefined;
      this._zoom = DEFAULT_ZOOM;
      this._cluster = undefined;
      this._selected = undefined;
      this._bounds = {
        key,
        start: homeAssistantDayStart(this._date, locale),
        end: homeAssistantDayStart(adjacentDate(this._date, 1), locale),
      };
    }
    const scope = this.navigation?.summaryCameraIds;
    this._cameraIds = this.cameras
      .filter(({ entityId }) => !scope || scope.includes(entityId))
      .map(({ entityId }) => entityId);
    this._activity.configure(this.api, this._cameraIds, this._date, timezone);
    this._publishFacets();
    if (this._center === undefined && !this._activity.status().loading) {
      const latest = this._visibleItems()[0];
      this._center =
        this._now === undefined
          ? midpoint(
              timelineWindow(
                this._bounds,
                this._zoom,
                latest?.start_time ?? this._bounds.start,
                0.8,
              ),
            )
          : Infinity;
      this._selected = latest && this._key(latest);
    }
  }

  private get _window(): TimelineWindow {
    const day = this._bounds!;
    return timelineWindow(
      day,
      this._zoom,
      this._center ?? (this._now === undefined ? day.start : Infinity),
      0.5,
      this._now,
    );
  }

  protected override updated(): void {
    const { loading, failed, hasMore } = this._activity.status(
      this._hiddenCameras,
    );
    if (
      hasMore &&
      !loading &&
      !failed &&
      (this._facetDate === this._date ||
        hasActivityFilters(this._filters.stateFor(CAMERA_SUMMARY_TAG)))
    )
      this._activity.loadMore(this._hiddenCameras);
  }

  private _publishFacets(): void {
    const items = this._activity.items;
    if (
      items === this._publishedItems &&
      this._hiddenCameras === this._publishedHidden
    )
      return;
    this._publishedItems = items;
    this._publishedHidden = this._hiddenCameras;
    this._filters.publishReviews(
      CAMERA_SUMMARY_TAG,
      items
        .filter(({ entityId }) => !this._hiddenCameras.has(entityId))
        .map((entry) => ({
          ...activityReviewFacet(entry),
          id: this._key(entry),
        })),
    );
  }

  protected override render() {
    const date = this._date;
    if (!date) return nothing;
    const t = this.localize;
    const items = this._visibleItems();
    const { loading, failed, hasMore } = this._activity.status(
      this._hiddenCameras,
    );
    return html`<section aria-label=${t("summary.title")}>
      <header class="header">
        ${renderOutlinedButton(
          html`${renderIcon("arrowLeft")} ${t("preview.title")}`,
          () => this.navigation?.openPreview(),
        )}
        <h2>
          <ha-icon
            icon="mdi:timeline-clock-outline"
            aria-hidden="true"
          ></ha-icon
          >${t("summary.title")}
        </h2>
      </header>
      <wzc-day-stepper
        role="group"
        aria-label=${t("calendar.title")}
        toolbar
        .value=${date}
        .max=${this._today}
        .atToday=${this._center === Infinity}
        .locale=${this.api?.locale}
        .localize=${t}
      >
        <wzc-activity-filter
          .filterContext=${this._filters}
          .filterScopeId=${CAMERA_SUMMARY_TAG}
          .onOpen=${this._browseFacets}
          .locale=${this.api?.locale}
          .localize=${t}
          .cameraOptions=${this._cameraIds.map((entityId) => ({ entityId, label: this._name(entityId) }))}
          .hiddenCameras=${this._hiddenCameras}
        ></wzc-activity-filter>
      </wzc-day-stepper>
      ${this._renderTimeline(items)}
      <div class="list-header">
        <h3>${`${t("navigation.events")} (${this._count(items.length)})`}</h3>
        ${loading ? html`<span role="status">${t("events.loading")}</span>` : nothing}
      </div>
      <div
        class="event-scroll"
        tabindex="0"
        role="region"
        aria-label=${t("navigation.events")}
      >
        ${
          failed
            ? html`<div class="status" role="status">
                ${t("events.load_failed")}
                ${renderOutlinedButton(t("common.retry"), () => this._activity.retry(this._hiddenCameras))}
              </div>`
            : nothing
        }
        ${
          items.length
            ? html`<ul class="events">
                ${repeat(items.slice(0, this._rowLimit), this._key, (entry) => this._renderRow(entry))}
              </ul>`
            : !loading && !failed
              ? html`<p class="status">
                  ${t(
                    this._hiddenCameras.size ||
                      hasActivityFilters(
                        this._filters.stateFor(CAMERA_SUMMARY_TAG),
                      )
                      ? "summary.no_matches"
                      : "summary.empty",
                  )}
                </p>`
              : nothing
        }
        ${
          items.length > this._rowLimit || hasMore
            ? renderOutlinedButton(
                t("recording_history.load_more"),
                this._loadMore,
                { className: "more", disabled: loading },
              )
            : nothing
        }
      </div>
    </section>`;
  }

  private _renderTimeline(items: readonly SummaryActivity[]) {
    const day = this._bounds!;
    const window = this._window;
    const now = this._now;
    const end = Math.min(now ?? day.end, window.end);
    const ready = this._center !== undefined;
    const t = this.localize;
    const selected = items.find((entry) => this._selected === this._key(entry));
    const { markers, lanes } = timelineMarkers(items, window, this._width, now);
    const position = (time: number) =>
      `${timelinePosition(time, window, this._width)}px`;
    const cluster = this._cluster?.filter((entry) => items.includes(entry));
    const selectedTime = selected?.start_time ?? Infinity;
    const focus =
      selectedTime >= window.start && selectedTime <= end
        ? selectedTime
        : undefined;
    const markedTime = focus ?? midpoint(window);
    return html`<div
      class="timeline"
      role="region"
      aria-label=${t("recordings.timeline")}
    >
      <div class="timeline-header">
        <div>
          <h3>${t("recordings.timeline")}</h3>
          <span class="time" aria-live="polite"
            >${this._time(Math.max(day.start, window.start))} –
            ${this._time(end)}</span
          >
        </div>
        <div class="tools">
          ${this._timelineButton("chevronLeft", "navigation.previous", !ready || window.start <= day.start, () => this._pan(-1))}
          ${this._timelineButton("chevronRight", "navigation.next", !ready || (now === undefined ? window.end >= day.end : this._center === Infinity), () => this._pan(1))}
          ${this._timelineButton("minus", "ptz.zoom_out", !ready || this._zoom === 0, () => this._changeZoom(-1, focus))}
          ${this._timelineButton("plus", "ptz.zoom_in", !ready || this._zoom === MAX_ZOOM, () => this._changeZoom(1, focus))}
        </div>
      </div>
      ${
        this._cameraIds.length
          ? html`<div
              class="camera-key"
              role="group"
              aria-label=${t("exports.filter_cameras")}
            >
              ${repeat(
                this._cameraIds,
                (entityId) => entityId,
                (entityId) =>
                  html` <button
                    class="camera-filter"
                    type="button"
                    aria-pressed=${String(!this._hiddenCameras.has(entityId))}
                    @click=${() => this._toggleCamera(entityId)}
                  >
                    ${this._cameraDot(entityId)}${this._name(entityId)}
                  </button>`,
              )}
            </div>`
          : nothing
      }
      <div
        class="plot"
        data-dashboard-swipe-horizontal
        @pointerdown=${this._startDrag}
        @pointermove=${this._moveDrag}
        @pointerup=${this._drag.end}
        @pointercancel=${this._drag.end}
        @lostpointercapture=${this._drag.end}
        @pointerleave=${this._drag.leave}
      >
        ${renderTimelineTicks(
          horizontalTimelineTicks(
            window,
            Math.max(2, timelineTrackWidth(this._width) / 66),
            day.start,
            end,
          ),
          (time) => this._time(time),
          position,
          "left",
        )}
        ${renderTimelineTimeMarkers(
          `${now !== undefined ? `${t("picker.today")} · ` : ""}${this._time(markedTime, true)}`,
          now !== undefined && now <= window.end
            ? { position: position(now), label: t("summary.now") }
            : undefined,
          position(markedTime),
        )}
        <div class="marker-scroll" style=${`--wzc-summary-lanes:${lanes}`}>
          ${repeat(
            markers,
            ({ entries }) => this._key(entries[0]),
            ({ entries, position: left, lane }) => {
              const [entry] = entries;
              const grouped = entries.length > 1;
              const cameraIds = [
                ...new Set(entries.map(({ entityId }) => entityId)),
              ];
              const description = grouped
                ? t("summary.events_near", {
                    count: entries.length,
                    time: this._time(entry.start_time),
                  })
                : [
                    this._name(entry.entityId),
                    this._time(entry.start_time, true),
                    ...this._labels(entry),
                  ].join(", ");
              const expanded = grouped && cluster?.[0] === entry;
              const active =
                expanded ||
                entries.some((item) => this._selected === this._key(item));
              return html`<button
                class="bubble"
                type="button"
                data-classification=${entry.classification}
                style=${`left:${left}px;--wzc-summary-lane:${lane}`}
                title=${description}
                aria-label=${description}
                aria-pressed=${grouped ? nothing : String(active)}
                aria-expanded=${grouped ? String(expanded) : nothing}
                ?data-active=${active}
                @click=${() =>
                  grouped
                    ? (this._cluster = expanded ? undefined : entries)
                    : this._selectEntry(entry)}
              >
                ${grouped ? this._count(entries.length) : renderIcon(this._markerIcon(entry))}
                <span class="bubble-dots" aria-hidden="true">
                  ${cameraIds.slice(0, 3).map((entityId) => this._cameraDot(entityId))}
                </span>
              </button>`;
            },
          )}
        </div>
      </div>
      ${
        cluster?.length || selected
          ? html` <div
              class="selection"
              aria-live=${cluster?.length ? nothing : "polite"}
            >
              ${
                cluster?.length
                  ? html`<h3>
                        ${t("summary.events_near", { count: cluster.length, time: this._time(cluster[0].start_time) })}
                      </h3>
                      <div class="cluster-events">
                        ${cluster.map((entry) =>
                          renderOutlinedButton(
                            html`${this._cameraDot(entry.entityId)}${this._name(entry.entityId)}
                            · ${this._time(entry.start_time, true)}`,
                            () => this._selectEntry(entry),
                          ),
                        )}
                      </div>`
                  : html`<div class="event selected-detail">
                      ${this._eventContent(selected!)}
                    </div>`
              }
            </div>`
          : nothing
      }
    </div>`;
  }

  private _markerIcon(entry: SummaryActivity) {
    if (entry.classification === "alert") return "shieldAlert";
    if (entry.labels.some(isPersonLabel)) return "account";
    if (entry.labels.includes("car")) return "car";
    return "recordCircleOutline";
  }

  private _renderRow(entry: SummaryActivity) {
    const key = this._key(entry);
    return html`<li>
      <button
        class="event"
        type="button"
        aria-pressed=${String(this._selected === key)}
        @click=${() => this._selectEntry(entry)}
      >
        ${this._eventContent(entry)}
      </button>
    </li>`;
  }

  private _eventContent(entry: SummaryActivity) {
    const classification = this.localize(
      entry.classification === "alert" ? "reviews.alert" : "reviews.detection",
    );
    const badges = activityBadgePresentations(undefined, this._labels(entry), {
      label: classification,
      variant: entry.classification,
    });
    return html` ${this._cameraDot(entry.entityId)}
      <span class="detail">
        <strong>${this._name(entry.entityId)}</strong>
        <span class="time">
          ${this._time(entry.start_time, true)}
          ${entry.end_time === null ? nothing : html`– ${this._time(entry.end_time, true)}`}
        </span>
      </span>
      <span class="labels">
        ${badges.map((badge) => renderActivityBadge(badge))}
      </span>
      <span class="duration"
        >${
          entry.end_time === null
            ? this.localize("reviews.progress")
            : formatRecordingDuration(
                entry.end_time - entry.start_time,
                this.api?.locale,
                this.localize,
              )
        }</span
      >`;
  }

  private _timelineButton(
    icon: Parameters<typeof renderIcon>[0],
    key: Parameters<LocalizeFunction>[0],
    disabled: boolean,
    click: () => void,
  ) {
    return renderOutlinedButton(renderIcon(icon), click, {
      className: "day-arrow",
      disabled,
      label: this.localize(key),
    });
  }

  private _changeZoom(direction: number, selection?: number): void {
    const window = this._window;
    this._zoom += direction;
    if (this._center !== Infinity) {
      const anchor = selection ?? midpoint(window);
      this._centerTimeline(
        midpoint(
          timelineWindow(
            this._bounds!,
            this._zoom,
            anchor,
            (anchor - window.start) / (window.end - window.start),
            this._now,
          ),
        ),
      );
    }
    this._cluster = undefined;
  }

  private readonly _startDrag = (event: PointerEvent): void => {
    if (this._center !== undefined && this._zoom > 0)
      this._drag.start(event, this._window);
  };

  private readonly _moveDrag = (event: PointerEvent): void => {
    const center = this._drag.move(event);
    if (center !== undefined) this._centerTimeline(center);
  };

  private _pan(direction: number): void {
    const { start, end } = this._window;
    this._centerTimeline((start + end) / 2 + direction * (end - start) * 0.75);
  }

  private _centerTimeline(center: number): void {
    this._center =
      center >= (this._now ?? Infinity) - 0.001 ? Infinity : center;
    this._cluster = undefined;
  }

  private readonly _changeDay = (event: Event): void =>
    this._selectDate(
      (event as CustomEvent<DayStepperChangeDetail>).detail.value,
    );

  private readonly _changeCameras = (event: Event): void => {
    const { entityId, showAll } = (
      event as CustomEvent<ActivityFilterCamerasChangeDetail>
    ).detail;
    if (entityId) this._toggleCamera(entityId);
    else this._hiddenCameras = new Set(showAll ? [] : this._cameraIds);
  };

  private readonly _browseFacets = (): void => {
    this._facetDate = this._date;
    this.requestUpdate();
  };

  private _selectDate(date: string): void {
    if (date === this._date) this._centerTimeline(Infinity);
    this._date = date;
    this._selected = undefined;
    this._rowLimit = ROWS_PER_PAGE;
  }

  private _visibleItems(): readonly SummaryActivity[] {
    const filters = this._filters.stateFor(CAMERA_SUMMARY_TAG);
    const filtering = hasActivityFilters(filters);
    return this._activity.items.filter(
      (entry) =>
        !this._hiddenCameras.has(entry.entityId) &&
        (!filtering ||
          reviewMatchesActivityFilters(activityReviewFacet(entry), filters)),
    );
  }

  private _toggleCamera(entityId: string): void {
    const hidden = new Set(this._hiddenCameras);
    if (!hidden.delete(entityId)) hidden.add(entityId);
    this._hiddenCameras = hidden;
    this._cluster = undefined;
    if (
      !this._visibleItems().some((entry) => this._key(entry) === this._selected)
    )
      this._selected = undefined;
    this._rowLimit = ROWS_PER_PAGE;
  }

  private readonly _loadMore = (): void => {
    if (this._visibleItems().length <= this._rowLimit)
      this._activity.loadMore(this._hiddenCameras);
    this._rowLimit += ROWS_PER_PAGE;
  };

  private _selectEntry(entry: SummaryActivity): void {
    this._selected = this._key(entry);
    this._cluster = undefined;
    const window = this._window;
    if (entry.start_time < window.start || entry.start_time > window.end)
      this._centerTimeline(entry.start_time);
  }

  private _count(value: number): string {
    return value.toLocaleString(this.api?.locale?.language);
  }

  private readonly _key = (entry: SummaryActivity): string =>
    `${entry.entityId}:${entry.id}`;

  private _name(entityId: string): string {
    const camera = this.cameras.find(
      (candidate) => candidate.entityId === entityId,
    );
    return cameraLabel(this.hass, entityId, camera?.title);
  }

  private _cameraDot(entityId: string) {
    const index = Math.max(
      0,
      this.cameras.findIndex((camera) => camera.entityId === entityId),
    );
    const palette = CAMERA_COLORS[index];
    const color = palette
      ? `var(--wzc-badge-${palette}-background)`
      : `oklch(64% 0.16 ${(index * 137.508) % 360})`;
    return html`<span
      class="camera-dot"
      style=${`--wzc-summary-camera-color:${color}`}
      aria-hidden="true"
    ></span>`;
  }

  private _time(seconds: number, exact = false): string {
    return this._clocks[exact ? 1 : 0].format(seconds * 1000);
  }

  private _labels(entry: SummaryActivity): readonly string[] {
    return [
      ...new Set(
        capitalizeActivityLabels(
          [...entry.labels, ...entry.sub_labels],
          this.api?.locale?.language,
        ),
      ),
    ].filter(Boolean);
  }
}

const midpoint = (window: TimelineWindow): number =>
  (window.start + window.end) / 2;

if (!customElements.get(CAMERA_SUMMARY_TAG))
  customElements.define(CAMERA_SUMMARY_TAG, CameraSummary);
