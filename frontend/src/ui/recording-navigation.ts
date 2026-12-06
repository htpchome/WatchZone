import { html, LitElement } from "lit";
import {
  RECORDING_NAVIGATION_EVENT,
  RECORDING_NAVIGATION_TAG,
} from "../core/recording-history";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import type { HomeAssistantLocale } from "../core/home-assistant";
import { formatHomeAssistantDateKey } from "../core/date-time";
import type {
  RecordingNavigationIntent,
  RecordingView,
} from "../core/recording-history";
import { renderIcon } from "./icons";
import { recordingNavigationStyles } from "./recording-navigation.styles";
import { tabStyles } from "./tab.styles";

/** Shared recording view/day controls; selection remains with the caller. */
export class RecordingNavigation extends LitElement {
  public static properties = {
    view: { type: String },
    dateLabel: { type: String },
    previousDate: { attribute: false },
    nextDate: { attribute: false },
    localize: { attribute: false },
    locale: { attribute: false },
  };

  public view: RecordingView = "hourly";
  public dateLabel = "";
  public previousDate?: string;
  public nextDate?: string;
  public localize: LocalizeFunction = englishLocalize;
  public locale?: HomeAssistantLocale;

  protected render() {
    return html`<nav aria-label=${this.localize("navigation.recordings")}>
        ${this._day(-1, this.previousDate)}
        <div
          class="views"
          role="tablist"
          aria-label=${this.localize("navigation.recordings")}
        >
          ${(["hourly", "timeline", "details", "events"] as const).map(
            (view) => html`
              <button
                class="tab"
                type="button"
                role="tab"
                aria-selected=${this.view === view}
                @click=${() => this._emit({ kind: "view", view })}
              >
                ${this.localize(view === "events" ? "navigation.events" : `recordings.${view}`)}
              </button>
            `,
          )}
        </div>
        ${this._day(1, this.nextDate)}
      </nav>
      <div class="date" role="heading" aria-level="3">${this.dateLabel}</div>`;
  }

  private _day(direction: -1 | 1, date?: string) {
    const label = this.localize(
      direction === -1 ? "recordings.previous_day" : "recordings.next_day",
      { date: date ? formatHomeAssistantDateKey(date, this.locale) : "" },
    );
    return html`<button
      class="day"
      type="button"
      title=${label}
      aria-label=${label}
      ?disabled=${!date}
      @click=${() => this._emit({ kind: "day", direction })}
    >
      <span class="day-content" aria-hidden="true"
        ><span class="day-circle" aria-hidden="true"
          >${renderIcon(direction === -1 ? "chevronLeft" : "chevronRight")}</span
        >
        <span class="day-label"
          >${this.localize(direction === -1 ? "navigation.previous" : "navigation.next")}</span
        ></span
      >
    </button>`;
  }

  private _emit(detail: RecordingNavigationIntent): void {
    this.dispatchEvent(
      new CustomEvent(RECORDING_NAVIGATION_EVENT, {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  public static styles = [tabStyles, recordingNavigationStyles];
}

if (!customElements.get(RECORDING_NAVIGATION_TAG))
  customElements.define(RECORDING_NAVIGATION_TAG, RecordingNavigation);

declare global {
  interface HTMLElementTagNameMap {
    [RECORDING_NAVIGATION_TAG]: RecordingNavigation;
  }
}
