import { homeAssistantDayStart } from "../../../core/civil-day";
import { html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { CAMERA_SUMMARY_TAG } from "../../../core/constants";
import { cameraLabel } from "../../../core/camera-navigation";
import {
  formatHomeAssistantDateKey,
  formatHomeAssistantTime,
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
import { renderIcon } from "../../../ui/icons";
import { formatRecordingDuration } from "../../../ui/recording-duration";
import type { StageNavigationContext } from "../../stage-navigation-context";
import {
  SummaryActivityController,
  type SummaryActivity,
} from "./activity.controller";
import type { SummaryCamera } from "./index";
import { summaryStyles } from "./summary.styles";
import { adjacentDate, timelineMarkers } from "./timeline";

const ROWS_PER_PAGE = 50;
const PX_PER_HOUR = 112;
const LANE_HEIGHT = 36;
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
  private _positionedDate = "";
  private _bounds?: { key: string; start: number; end: number };
  private _plotted?: {
    bounds: object;
    items: readonly SummaryActivity[];
    markers: ReturnType<typeof timelineMarkers>;
  };
  private readonly _activity = new SummaryActivityController(this);

  protected override willUpdate(): void {
    const locale = this.api?.locale;
    if (!this._date)
      this._date = homeAssistantDateKey(Date.now() / 1000, locale);
    const timezone = resolvedHomeAssistantTimeZone(locale);
    const key = `${this._date}:${timezone}`;
    if (this._bounds?.key !== key) {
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
    if (
      this._plotted?.items !== this._activity.items ||
      this._plotted.bounds !== this._bounds
    ) {
      this._plotted = {
        bounds: this._bounds,
        items: this._activity.items,
        markers: timelineMarkers(
          this._activity.items,
          this._bounds.start,
          this._bounds.end,
          Date.now() / 1000,
        ),
      };
    }
  }

  protected override updated(): void {
    const bounds = this._bounds;
    if (
      !bounds ||
      this._positionedDate === bounds.key ||
      this._activity.loading
    )
      return;
    const viewport = this.renderRoot.querySelector<HTMLElement>(".timeline");
    if (!viewport) return;
    const target =
      this._activity.items[0]?.start_time ??
      (this._date === homeAssistantDateKey(Date.now() / 1000, this.api?.locale)
        ? Date.now() / 1000
        : bounds.start);
    const offset = (target - bounds.start) / (bounds.end - bounds.start);
    const direction = getComputedStyle(viewport).direction === "rtl" ? -1 : 1;
    viewport.scrollLeft =
      direction *
      Math.max(0, offset * viewport.scrollWidth - viewport.clientWidth * 0.75);
    this._positionedDate = bounds.key;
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
    const bounds = this._bounds;
    if (!bounds || !this._plotted) return nothing;
    const { start, end } = bounds;
    const markers = this._plotted.markers;
    const span = end - start;
    const trackWidth = (span / 3600) * PX_PER_HOUR;
    const lanes = markers.reduce(
      (count, { lane }) => Math.max(count, lane + 1),
      1,
    );
    const ticks = Array.from(
      { length: Math.ceil(span / 7200) },
      (_, i) => i * 7200,
    );
    return html`<div
      class="timeline"
      role="region"
      tabindex="0"
      aria-label=${this.localize("recordings.timeline")}
    >
      <div
        class="track"
        style=${styleMap({ inlineSize: `${trackWidth}px`, minBlockSize: `${lanes * LANE_HEIGHT + 30}px` })}
      >
        ${ticks.map(
          (offset) =>
            html`<span
              class="tick"
              aria-hidden="true"
              style=${styleMap({ insetInlineStart: `${(offset / span) * 100}%` })}
            >
              ${this._time(start + offset)}
            </span>`,
        )}
        ${repeat(
          markers,
          ({ entry }) => this._key(entry),
          ({ entry, offset, width, lane }) => {
            const key = this._key(entry);
            const name = this._name(entry.entityId);
            const description = [
              name,
              this._time(entry.start_time),
              ...this._labels(entry),
            ].join(", ");
            const compact = (width / 100) * trackWidth < 56;
            return html`<button
              class=${compact ? "bubble compact" : "bubble"}
              type="button"
              data-bubble=${key}
              data-color=${this._color(entry.entityId)}
              style=${styleMap({ insetInlineStart: `${offset}%`, inlineSize: `${width}%`, insetBlockStart: `${lane * LANE_HEIGHT + 4}px` })}
              title=${description}
              aria-label=${description}
              aria-pressed=${String(this._selected === key)}
              @click=${() => this._selectEntry(entry, "row")}
            >
              ${renderIcon(entry.classification === "alert" ? "shieldAlert" : "events")}
              ${compact ? nothing : html`<span>${name}</span>`}
            </button>`;
          },
        )}
      </div>
    </div>`;
  }

  private _renderRow(entry: SummaryActivity) {
    const key = this._key(entry);
    const classification = this.localize(
      entry.classification === "alert" ? "reviews.alert" : "reviews.detection",
    );
    return html`<li>
      <button
        class="event"
        type="button"
        data-row=${key}
        data-color=${this._color(entry.entityId)}
        aria-pressed=${String(this._selected === key)}
        @click=${() => this._selectEntry(entry, "bubble")}
      >
        <span class="camera-dot" aria-hidden="true"></span>
        <span class="detail">
          <strong>${this._name(entry.entityId)}</strong>
          <span class="time">
            ${this._time(entry.start_time)}
            ${entry.end_time === null ? nothing : html`– ${this._time(entry.end_time)}`}
          </span>
        </span>
        <span class="labels">
          <span
            class="label classification"
            data-classification=${entry.classification}
            >${classification}</span
          >
          ${this._labels(entry).map((label) => html`<span class="label">${label}</span>`)}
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
        >
      </button>
    </li>`;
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

  private _selectEntry(entry: SummaryActivity, target: "row" | "bubble"): void {
    const key = this._key(entry);
    this._selected = key;
    if (target === "row") {
      const index = this._activity.items.indexOf(entry);
      this._rowLimit = Math.max(
        this._rowLimit,
        Math.ceil((index + 1) / ROWS_PER_PAGE) * ROWS_PER_PAGE,
      );
    }
    void this.updateComplete.then(() => {
      if (this._selected !== key || !this.isConnected) return;
      this.renderRoot
        .querySelector(`[data-${target}="${CSS.escape(key)}"]`)
        ?.scrollIntoView({
          block: "nearest",
          inline: "nearest",
        });
    });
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

  private _time(seconds: number): string {
    return formatHomeAssistantTime(new Date(seconds * 1000), this.api?.locale);
  }

  private _labels(entry: SummaryActivity): readonly string[] {
    return [...new Set([...entry.labels, ...entry.sub_labels])];
  }
}

if (!customElements.get(CAMERA_SUMMARY_TAG))
  customElements.define(CAMERA_SUMMARY_TAG, CameraSummary);
