import { html, LitElement } from "lit";
import { live } from "lit/directives/live.js";
import { adjacentDate } from "../core/civil-day";
import { DAY_STEPPER_CHANGE_EVENT, DAY_STEPPER_TAG } from "../core/constants";
import { formatHomeAssistantDateKey } from "../core/date-time";
import type { HomeAssistantLocale } from "../core/home-assistant";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { dayStepperStyles } from "./day-stepper.styles";
import { renderIcon } from "./icons";

export interface DayStepperChangeDetail {
  readonly value: string;
}

/** Steps through civil dates and offers up to 30 days on either side for direct selection. */
export class DayStepper extends LitElement {
  static properties = {
    value: { type: String },
    max: { type: String },
    locale: { attribute: false },
    localize: { attribute: false },
  };
  static styles = dayStepperStyles;

  public value = "";
  public max = "";
  public locale?: HomeAssistantLocale;
  public localize: LocalizeFunction = englishLocalize;

  protected render() {
    if (!this.value) return;
    const options: string[] = [];
    for (let offset = 30; offset >= -30; offset--) {
      const date = adjacentDate(this.value, offset);
      if (!this.max || date <= this.max) options.push(date);
    }
    const t = this.localize;
    return html`<div class="stepper">
      <button
        type="button"
        aria-label=${t("navigation.previous")}
        @click=${() => this._select(adjacentDate(this.value, -1))}
      >
        ${renderIcon("chevronLeft")}
      </button>
      <select
        aria-label=${t("calendar.title")}
        .value=${live(this.value)}
        @change=${(event: Event) => this._select((event.currentTarget as HTMLSelectElement).value)}
      >
        ${options.map((date) => html`<option value=${date} ?selected=${date === this.value}>${formatHomeAssistantDateKey(date, this.locale)}</option>`)}
      </select>
      <button
        type="button"
        aria-label=${t("navigation.next")}
        ?disabled=${!!this.max && this.value >= this.max}
        @click=${() => this._select(adjacentDate(this.value, 1))}
      >
        ${renderIcon("chevronRight")}
      </button>
    </div>`;
  }

  private _select(value: string): void {
    if (!value || value === this.value || (this.max && value > this.max))
      return;
    this.value = value;
    this.dispatchEvent(
      new CustomEvent<DayStepperChangeDetail>(DAY_STEPPER_CHANGE_EVENT, {
        bubbles: true,
        composed: true,
        detail: { value },
      }),
    );
  }
}

if (!customElements.get(DAY_STEPPER_TAG))
  customElements.define(DAY_STEPPER_TAG, DayStepper);
