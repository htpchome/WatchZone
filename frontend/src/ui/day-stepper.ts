import { html, LitElement, nothing } from "lit";
import { live } from "lit/directives/live.js";
import { adjacentDate } from "../core/civil-day";
import { DAY_STEPPER_CHANGE_EVENT, DAY_STEPPER_TAG } from "../core/constants";
import { formatHomeAssistantDateKey } from "../core/date-time";
import type { HomeAssistantLocale } from "../core/home-assistant";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { renderOutlinedButton } from "./controls/outlined-button";
import { dayStepperStyles } from "./day-stepper.styles";
import { renderIcon } from "./icons";

export interface DayStepperChangeDetail {
  readonly value: string;
}

/** Steps through civil dates and offers a one-week window for direct selection. */
export class DayStepper extends LitElement {
  static properties = {
    value: { type: String },
    max: { type: String },
    toolbar: { type: Boolean, reflect: true },
    atToday: { attribute: false },
    locale: { attribute: false },
    localize: { attribute: false },
  };
  static styles = dayStepperStyles;

  public value = "";
  public max = "";
  public toolbar = false;
  public atToday = false;
  public locale?: HomeAssistantLocale;
  public localize: LocalizeFunction = englishLocalize;

  protected render() {
    if (!this.value) return;
    const future = adjacentDate(this.value, 3);
    const end = this.max && future > this.max ? this.max : future;
    const options = Array.from({ length: 7 }, (_, index) =>
      adjacentDate(end, -index),
    );
    const t = this.localize;
    const stepper = html`<div class="stepper">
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
    return this.toolbar
      ? html`<div class="toolbar-header">
            <slot name="header-action"></slot>
            <slot name="leading"></slot>
          </div>
          <div class="day-controls">
            ${stepper}
            ${this.max ? renderOutlinedButton(t("picker.today"), () => this._select(this.max, true), { disabled: this.atToday }) : nothing}
          </div>
          <div class="trailing"><slot></slot></div>`
      : stepper;
  }

  private _select(value: string, repeat = false): void {
    if (
      !value ||
      (!repeat && value === this.value) ||
      (this.max && value > this.max)
    )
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
