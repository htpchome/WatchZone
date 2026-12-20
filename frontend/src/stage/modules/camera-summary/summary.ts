import { homeAssistantDayStart } from "../../../core/civil-day";
import { html, LitElement, nothing } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { CAMERA_SUMMARY_TAG } from "../../../core/constants";
import { cameraLabel } from "../../../core/camera-navigation";
import {
  formatHomeAssistantDateKey,
  homeAssistantDateTimeFormat,
  homeAssistantHour12,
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
import {
  activityBadgePresentations,
  capitalizeBadgeText,
} from "../../../ui/activity-list/badge-presentations";
import { renderIcon } from "../../../ui/icons";
import { formatRecordingDuration } from "../../../ui/recording-duration";
import type { StageNavigationContext } from "../../stage-navigation-context";
import {
  SummaryActivityController,
  type SummaryActivity,
} from "./activity.controller";
import type { SummaryCamera } from "./index";
import { summaryStyles } from "./summary.styles";
import {
  adjacentDate,
  DEFAULT_ZOOM,
  MAX_ZOOM,
  ticksForWindow,
  timelineMarkers,
  timelinePosition,
  timelineWindow,
  type TimelineWindow,
} from "./timeline";

const ROWS_PER_PAGE = 50;
const CAMERA_COLORS = ["blue", "orange", "green", "purple", "emerald"] as const;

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
    _window: { state: true },
    _width: { state: true },
    _zoom: { state: true },
    _cluster: { state: true },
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
  private _window?: TimelineWindow;
  private _width = 360;
  private _zoom = DEFAULT_ZOOM;
  private _cluster?: readonly SummaryActivity[];
  private _clock?: Intl.DateTimeFormat;
  private _detailClock?: Intl.DateTimeFormat;
  private readonly _activity = new SummaryActivityController(this);
  private readonly _size = new ResizeObserver(([entry]) => {
    this._width = entry.contentRect.width;
  });

  public override connectedCallback(): void {
    super.connectedCallback();
    const plot = this.renderRoot.querySelector(".plot");
    if (plot) this._size.observe(plot);
  }

  public override disconnectedCallback(): void {
    this._size.disconnect();
    super.disconnectedCallback();
  }

  protected override firstUpdated(): void {
    const plot = this.renderRoot.querySelector(".plot");
    if (plot && this.isConnected) this._size.observe(plot);
  }

  protected override willUpdate(): void {
    const locale = this.api?.locale;
    const options = {
      hour: "numeric",
      minute: "2-digit",
      hour12: homeAssistantHour12(locale),
    } as const;
    const language =
      locale?.time_format === "system" ? undefined : locale?.language;
    this._clock = homeAssistantDateTimeFormat(locale, options, language);
    this._detailClock = homeAssistantDateTimeFormat(
      locale,
      { ...options, second: "2-digit" },
      language,
    );
    if (!this._date)
      this._date = homeAssistantDateKey(Date.now() / 1000, locale);
    const timezone = resolvedHomeAssistantTimeZone(locale);
    const key = `${this._date}:${timezone}`;
    if (this._bounds?.key !== key) {
      this._window = undefined;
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
    const cameraIds = this.cameras
      .filter(({ entityId }) => !scope || scope.includes(entityId))
      .map(({ entityId }) => entityId);
    this._activity.configure(this.api, cameraIds, this._date, timezone);
    if (!this._window && !this._activity.loading) {
      const now = Date.now() / 1000;
      const latest = this._activity.items[0];
      const anchor =
        latest?.start_time ??
        (now < this._bounds.end ? now : this._bounds.start);
      this._window = timelineWindow(this._bounds, this._zoom, anchor, 0.8);
      this._selected = latest && this._key(latest);
    }
  }

  protected override render() {
    const date = this._date;
    if (!date) return nothing;
    const today = homeAssistantDateKey(Date.now() / 1000, this.api?.locale);
    const t = this.localize;
    const items = this._activity.items;
    return html`<section aria-label=${t("summary.title")}>
      <header class="header">
        <h2>${t("summary.title")}</h2>
        <button
          class="control back"
          type="button"
          @click=${() => this.navigation?.openPreview()}
        >
          ${renderIcon("arrowLeft")} ${t("preview.title")}
        </button>
      </header>
      <div class="day-bar" role="group" aria-label=${t("calendar.title")}>
        <button
          class="control day-arrow"
          type="button"
          aria-label=${t("navigation.previous")}
          @click=${() => this._selectDate(adjacentDate(date, -1))}
        >
          ${renderIcon("chevronLeft")}
        </button>
        <span aria-live="polite"
          >${formatHomeAssistantDateKey(date, this.api?.locale)}</span
        >
        <button
          class="control day-arrow"
          type="button"
          ?disabled=${date >= today}
          aria-label=${t("navigation.next")}
          @click=${() => this._selectDate(adjacentDate(date, 1))}
        >
          ${renderIcon("chevronRight")}
        </button>
        <button
          class="control"
          type="button"
          ?disabled=${date === today}
          @click=${() => this._selectDate(today)}
        >
          ${t("picker.today")}
        </button>
      </div>
      ${this._renderTimeline()}
      <div class="list-header">
        <h3>${`${t("navigation.events")} (${items.length})`}</h3>
        ${this._activity.loading ? html`<span role="status">${t("events.loading")}</span>` : nothing}
      </div>
      ${
        this._activity.failed
          ? html`<div class="status" role="status">
              ${t("events.load_failed")}
              <button
                class="control"
                type="button"
                @click=${() => this._activity.retry()}
              >
                ${t("common.retry")}
              </button>
            </div>`
          : nothing
      }
      ${
        items.length
          ? html`<ul class="events">
              ${repeat(items.slice(0, this._rowLimit), this._key, (entry) => this._renderRow(entry))}
            </ul>`
          : !this._activity.loading && !this._activity.failed
            ? html`<p class="status">${t("summary.empty")}</p>`
            : nothing
      }
      ${
        items.length > this._rowLimit || this._activity.hasMore
          ? html`<button
              class="control more"
              type="button"
              ?disabled=${this._activity.loading}
              @click=${this._loadMore}
            >
              ${t("recording_history.load_more")}
            </button>`
          : nothing
      }
    </section>`;
  }

  private _renderTimeline() {
    const day = this._bounds!;
    const window = this._window ?? timelineWindow(day, this._zoom, day.start);
    const t = this.localize;
    const items = this._activity.items;
    const selected = items.find((entry) => this._selected === this._key(entry));
    const activeCameras = new Set(items.map(({ entityId }) => entityId));
    const markers = timelineMarkers(items, window, this._width);
    const position = (time: number) =>
      `${timelinePosition(time, window, this._width)}px`;
    const cluster = this._cluster;
    const visibleSelection =
      selected &&
      selected.start_time >= window.start &&
      selected.start_time <= window.end;
    return html`<div
      class="timeline"
      role="region"
      aria-label=${t("recordings.timeline")}
    >
      <div class="timeline-header">
        <div>
          <h3>${t("recordings.timeline")}</h3>
          <span class="time" aria-live="polite"
            >${this._time(window.start)} – ${this._time(window.end)}</span
          >
        </div>
        <div class="tools">
          <button
            class="control day-arrow"
            type="button"
            aria-label=${t("navigation.previous")}
            title=${t("navigation.previous")}
            ?disabled=${!this._window || window.start <= day.start}
            @click=${() => this._pan(-1)}
          >
            ${renderIcon("chevronLeft")}
          </button>
          <button
            class="control day-arrow"
            type="button"
            aria-label=${t("navigation.next")}
            title=${t("navigation.next")}
            ?disabled=${!this._window || window.end >= day.end}
            @click=${() => this._pan(1)}
          >
            ${renderIcon("chevronRight")}
          </button>
          <button
            class="control day-arrow"
            type="button"
            aria-label=${t("ptz.zoom_out")}
            title=${t("ptz.zoom_out")}
            ?disabled=${!this._window || this._zoom === 0}
            @click=${() => this._changeZoom(-1, visibleSelection ? selected.start_time : undefined)}
          >
            ${renderIcon("minus")}
          </button>
          <button
            class="control day-arrow"
            type="button"
            aria-label=${t("ptz.zoom_in")}
            title=${t("ptz.zoom_in")}
            ?disabled=${!this._window || this._zoom === MAX_ZOOM}
            @click=${() => this._changeZoom(1, visibleSelection ? selected.start_time : undefined)}
          >
            ${renderIcon("plus")}
          </button>
        </div>
      </div>
      ${
        activeCameras.size
          ? html`<div
              class="camera-key"
              role="group"
              aria-label=${t("exports.filter_cameras")}
            >
              ${this.cameras
                .filter(({ entityId }) => activeCameras.has(entityId))
                .map(
                  ({ entityId }) =>
                    html` <span data-color=${this._color(entityId)}
                      ><span class="camera-dot" aria-hidden="true"></span
                      >${this._name(entityId)}</span
                    >`,
                )}
            </div>`
          : nothing
      }
      <div class="plot">
        <div class="ruler" aria-hidden="true"></div>
        ${ticksForWindow(window, this._width, day.start).map(
          (time) =>
            html` <div class="tick" style=${styleMap({ left: position(time) })}>
              <span>${this._time(time)}</span>
            </div>`,
        )}
        ${
          visibleSelection
            ? html`<span
                class="playhead"
                aria-hidden="true"
                style=${styleMap({ left: position(selected.start_time) })}
              ></span>`
            : nothing
        }
        ${repeat(
          markers,
          ({ entries }) => this._key(entries[0]),
          ({ entries, position: left, lane }) => {
            const [entry] = entries;
            const grouped = entries.length > 1;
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
              data-color=${grouped ? nothing : this._color(entry.entityId)}
              style=${styleMap({ left: `${left}px`, top: `${lane * 40 + 10}px` })}
              title=${description}
              aria-label=${description}
              aria-pressed=${grouped ? nothing : String(active)}
              aria-expanded=${grouped ? String(expanded) : nothing}
              data-active=${active ? "" : nothing}
              @click=${() =>
                grouped
                  ? (this._cluster = expanded ? undefined : entries)
                  : this._selectEntry(entry)}
            >
              ${grouped ? this._count(entries.length) : renderIcon(this._markerIcon(entry))}
            </button>`;
          },
        )}
      </div>
      ${
        cluster
          ? html`<div class="selection">
              <h3>
                ${t("summary.events_near", { count: cluster.length, time: this._time(cluster[0].start_time) })}
              </h3>
              <div class="cluster-events">
                ${cluster.map(
                  (entry) =>
                    html`<button
                      class="control"
                      type="button"
                      @click=${() => this._selectEntry(entry)}
                    >
                      ${this._name(entry.entityId)} ·
                      ${this._time(entry.start_time, true)}
                    </button>`,
                )}
              </div>
            </div>`
          : selected
            ? html`<div class="selection" aria-live="polite">
                <div
                  class="event selected-detail"
                  data-color=${this._color(selected.entityId)}
                >
                  ${this._eventContent(selected)}
                </div>
              </div>`
            : nothing
      }
    </div>`;
  }

  private _markerIcon(entry: SummaryActivity) {
    if (entry.classification === "alert") return "shieldAlert";
    if (entry.labels.includes("person")) return "account";
    if (entry.labels.includes("car")) return "car";
    return "recordCircleOutline";
  }

  private _renderRow(entry: SummaryActivity) {
    const key = this._key(entry);
    return html`<li>
      <button
        class="event"
        type="button"
        data-color=${this._color(entry.entityId)}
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
    return html` <span class="camera-dot" aria-hidden="true"></span>
      <span class="detail">
        <strong>${this._name(entry.entityId)}</strong>
        <span class="time">
          ${this._time(entry.start_time, true)}
          ${entry.end_time === null ? nothing : html`– ${this._time(entry.end_time, true)}`}
        </span>
      </span>
      <span class="labels">
        ${badges.map(
          ({ label, variant, color }) =>
            html` <wzc-badge
              shape="pill"
              size="small"
              variant=${ifDefined(variant)}
              color=${ifDefined(color)}
              >${label}</wzc-badge
            >`,
        )}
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

  private _changeZoom(direction: number, selection?: number): void {
    const window = this._window!;
    const span = window.end - window.start;
    const anchor = selection ?? window.start + span / 2;
    this._zoom += direction;
    this._window = timelineWindow(
      this._bounds!,
      this._zoom,
      anchor,
      (anchor - window.start) / span,
    );
    this._cluster = undefined;
  }

  private _pan(direction: number): void {
    const { start, end } = this._window!;
    this._window = timelineWindow(
      this._bounds!,
      this._zoom,
      (start + end) / 2 + direction * (end - start) * 0.75,
    );
    this._cluster = undefined;
  }

  private _selectDate(date: string): void {
    this._date = date;
    this._selected = undefined;
    this._rowLimit = ROWS_PER_PAGE;
  }

  private readonly _loadMore = (): void => {
    if (this._activity.items.length <= this._rowLimit)
      this._activity.loadMore();
    this._rowLimit += ROWS_PER_PAGE;
  };

  private _selectEntry(entry: SummaryActivity): void {
    this._selected = this._key(entry);
    this._cluster = undefined;
    const window = this._window;
    if (
      window &&
      (entry.start_time < window.start || entry.start_time > window.end)
    )
      this._window = timelineWindow(
        this._bounds!,
        this._zoom,
        entry.start_time,
      );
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

  private _color(entityId: string): string {
    return CAMERA_COLORS[
      Math.max(
        0,
        this.cameras.findIndex((camera) => camera.entityId === entityId),
      ) % CAMERA_COLORS.length
    ];
  }

  private _time(seconds: number, exact = false): string {
    return (
      (exact ? this._detailClock : this._clock)?.format(seconds * 1000) ?? ""
    );
  }

  private _labels(entry: SummaryActivity): readonly string[] {
    return [
      ...new Set(
        [...entry.labels, ...entry.sub_labels].map((label) =>
          capitalizeBadgeText(label, this.api?.locale?.language),
        ),
      ),
    ].filter(Boolean);
  }
}

if (!customElements.get(CAMERA_SUMMARY_TAG))
  customElements.define(CAMERA_SUMMARY_TAG, CameraSummary);
