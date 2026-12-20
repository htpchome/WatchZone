import { html, LitElement, nothing, type TemplateResult } from "lit";

import { CAMERA_SUMMARY_TAG } from "../../../core/constants";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import {
  activityBadgePresentations,
  renderActivityBadge,
} from "../../../ui/activity-list/badge-presentations";
import { renderOutlinedButton } from "../../../ui/controls/outlined-button";
import { renderIcon } from "../../../ui/icons";
import { formatRecordingDuration } from "../../../ui/recording-duration";
import type { SummaryActivity } from "./activity.controller";
import { ScrollTopVisibilityController } from "../../../ui/scroll-top";
import {
  summaryEventListStyles,
  summaryEventStyles,
} from "./summary-event.styles";

const CAMERA_SUMMARY_EVENT_TAG = `${CAMERA_SUMMARY_TAG}-event`;
const CAMERA_SUMMARY_EVENT_LIST_TAG = `${CAMERA_SUMMARY_EVENT_TAG}-list`;

class SummaryEvent extends LitElement {
  public static properties = {
    entry: { attribute: false },
    locale: { attribute: false },
    name: { attribute: false },
    cameraColor: { attribute: false },
    start: { attribute: false },
    end: { attribute: false },
    labels: { attribute: false },
    localize: { attribute: false },
    onSelect: { attribute: false },
    onPlay: { attribute: false },
    pending: { attribute: false },
    selected: { attribute: false },
  };
  public static styles = summaryEventStyles;

  public entry?: SummaryActivity;
  public locale?: HomeAssistantApi["locale"];
  public name = "";
  public cameraColor = "";
  public start = "";
  public end?: string;
  public labels: readonly string[] = [];
  public localize: LocalizeFunction = englishLocalize;
  public onSelect?: () => void;
  public onPlay?: () => void;
  public pending = false;
  public selected = false;

  protected override render() {
    const entry = this.entry;
    if (!entry) return nothing;
    const t = this.localize;
    const classification = entry.classification;
    const badges = activityBadgePresentations(undefined, this.labels, {
      label: t(
        classification === "alert" ? "reviews.alert" : "reviews.detection",
      ),
      variant: classification,
    });
    return html`<div class="event-row">
      ${
        this.onSelect
          ? html`<button
              class="event-select"
              type="button"
              aria-label=${`${this.name} · ${this.start}`}
              aria-pressed=${String(this.selected)}
              @click=${this.onSelect}
            ></button>`
          : nothing
      }
      <span
        class="camera-dot"
        style=${`--wzc-summary-camera-color:${this.cameraColor}`}
        aria-hidden="true"
      ></span>
      <span class="detail">
        <strong>${this.name}</strong>
        <span class="time"
          >${this.start}${this.end ? ` – ${this.end}` : ""}</span
        >
      </span>
      <span class="labels"
        >${badges.map((badge) => renderActivityBadge(badge))}</span
      >
      ${renderOutlinedButton(renderIcon("play"), () => this.onPlay?.(), {
        className: "event-play",
        disabled: this.pending,
        label: t("media_player.play"),
      })}
      <span class="duration"
        >${
          entry.end_time === null
            ? t("reviews.progress")
            : formatRecordingDuration(
                entry.end_time - entry.start_time,
                this.locale,
                t,
              )
        }</span
      >
    </div>`;
  }
}

customElements.define(CAMERA_SUMMARY_EVENT_TAG, SummaryEvent);

export class SummaryEventList extends LitElement {
  public static properties = {
    localize: { attribute: false },
    rows: { attribute: false },
    filtered: { attribute: false },
    failed: { attribute: false },
    loading: { attribute: false },
    hasMore: { attribute: false },
  };
  public static styles = summaryEventListStyles;

  public localize: LocalizeFunction = englishLocalize;
  public rows?: TemplateResult;
  public filtered = false;
  public failed = false;
  public loading = false;
  public hasMore = false;
  public onRetry!: () => void;
  public onLoadMore!: () => void;

  private readonly _scroll = new ScrollTopVisibilityController(this, () =>
    this.renderRoot.querySelector(".event-scroll"),
  );

  public reveal(): void {
    void this.updateComplete.then(() =>
      this._scroll.reveal(this.renderRoot.querySelector("[data-selected]")),
    );
  }

  protected override render() {
    const t = this.localize;
    return html`<div
        class="event-scroll"
        tabindex="0"
        role="region"
        aria-label=${t("navigation.events")}
        @scroll=${() => this._scroll.schedule()}
      >
        ${
          this.failed
            ? html`<div class="status" role="status">
                ${t("events.load_failed")}
                ${renderOutlinedButton(t("common.retry"), this.onRetry)}
              </div>`
            : nothing
        }
        ${
          this.rows
            ? html`<div class="events" role="list">${this.rows}</div>`
            : !this.loading && !this.failed
              ? html`<p class="status">
                  ${t(this.filtered ? "summary.no_matches" : "summary.empty")}
                </p>`
              : nothing
        }
        ${
          this.hasMore
            ? renderOutlinedButton(
                t("recording_history.load_more"),
                this.onLoadMore,
                {
                  className: "more",
                  disabled: this.loading,
                },
              )
            : nothing
        }
      </div>
      <wzc-scroll-top
        .label=${t("common.top")}
        ?hidden=${!this._scroll.visible}
        @click=${() => this._scroll.scrollToTop()}
      ></wzc-scroll-top>`;
  }
}

customElements.define(CAMERA_SUMMARY_EVENT_LIST_TAG, SummaryEventList);
