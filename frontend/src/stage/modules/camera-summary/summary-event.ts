import { html, LitElement, nothing } from "lit";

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
    return html`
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
    `;
  }
}

customElements.define(CAMERA_SUMMARY_EVENT_TAG, SummaryEvent);

export class SummaryEventList extends LitElement {
  public static properties = {
    label: { attribute: false },
    topLabel: { attribute: false },
  };
  public static styles = summaryEventListStyles;

  public label = "";
  public topLabel = "";
  private readonly _scroll = new ScrollTopVisibilityController(this, () =>
    this.renderRoot.querySelector(".event-scroll"),
  );

  public reveal(): void {
    this._scroll.reveal(this.querySelector("[data-selected]"));
  }

  protected override render() {
    return html`<div
        class="event-scroll"
        tabindex="0"
        role="region"
        aria-label=${this.label}
        @scroll=${() => this._scroll.schedule()}
      >
        <slot></slot>
      </div>
      <wzc-scroll-top
        .label=${this.topLabel}
        ?hidden=${!this._scroll.visible}
        @click=${() => this._scroll.scrollToTop()}
      ></wzc-scroll-top>`;
  }
}

customElements.define(CAMERA_SUMMARY_EVENT_LIST_TAG, SummaryEventList);
