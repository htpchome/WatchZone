import { html, LitElement } from "lit";
import {
  NUMBER_STEPPER_TAG,
  NUMBER_STEPPER_CHANGE_EVENT,
} from "../core/constants";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { numberStepperStyles } from "./number-stepper.styles";

/** A bounded integer input with separate touch and keyboard stepping controls. */
export class NumberStepper extends LitElement {
  static properties = {
    value: { type: Number },
    min: { type: Number },
    max: { type: Number },
    disabled: { type: Boolean },
    label: { type: String },
    localize: { attribute: false },
  };
  public value = 1;
  public min = 1;
  public max = 15;
  public disabled = false;
  public label = "";
  public localize: LocalizeFunction = englishLocalize;

  protected render() {
    const decrease = this.localize("common.decrease", { unit: this.label });
    const increase = this.localize("common.increase", { unit: this.label });
    return html`<label class="label" for="number">${this.label}</label>
      <div class="stepper">
        <button
          type="button"
          aria-label=${decrease}
          title=${decrease}
          ?disabled=${this.disabled || this.value <= this.min}
          @click=${() => this._set(this.value - 1)}
        >
          −
        </button>
        <input
          id="number"
          type="number"
          inputmode="numeric"
          step="1"
          min=${this.min}
          max=${this.max}
          .value=${String(this.value)}
          ?disabled=${this.disabled}
          @input=${this._input}
          @change=${this._commit}
          @keydown=${this._keydown}
        />
        <button
          type="button"
          aria-label=${increase}
          title=${increase}
          ?disabled=${this.disabled || this.value >= this.max}
          @click=${() => this._set(this.value + 1)}
        >
          +
        </button>
      </div>`;
  }
  private _set(value: number): void {
    if (this.disabled || value === this.value) return;
    this.value = value;
    this.dispatchEvent(
      new CustomEvent(NUMBER_STEPPER_CHANGE_EVENT, {
        bubbles: true,
        composed: true,
        detail: { value },
      }),
    );
  }
  private readonly _input = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    const value = input.valueAsNumber;
    if (Number.isInteger(value) && value >= this.min && value <= this.max)
      this._set(value);
  };
  private readonly _commit = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    const value = input.valueAsNumber;
    if (Number.isFinite(value))
      this._set(Math.min(this.max, Math.max(this.min, Math.round(value))));
    input.value = String(this.value);
  };
  private readonly _keydown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    (event.currentTarget as HTMLInputElement).value = String(this.value);
  };
  static styles = numberStepperStyles;
}
if (!customElements.get(NUMBER_STEPPER_TAG))
  customElements.define(NUMBER_STEPPER_TAG, NumberStepper);
