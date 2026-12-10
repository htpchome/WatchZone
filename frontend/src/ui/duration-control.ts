import { html, LitElement, nothing, type PropertyValues } from "lit";
import {
  DURATION_CONTROL_TAG,
  DURATION_CONTROL_CHANGE_EVENT,
} from "../core/constants";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import "./duration-picker";
import type { DurationPickerChangeDetail } from "./duration-picker";
import { OwnedMotion, motionDurations, motionEasings } from "./motion";
import { durationControlStyles } from "./duration-control.styles";
export interface DurationControlChangeDetail {
  readonly enabled: boolean;
  readonly value: number;
}
/** A labelled timer switch and the same reusable duration wheels for each task. */
export class DurationControl extends LitElement {
  public static properties = {
    enabled: { type: Boolean },
    value: { type: Number },
    max: { type: Number },
    disabled: { type: Boolean },
    label: { type: String },
    localize: { attribute: false },
  };
  public enabled = false;
  public value = 1;
  public max = 24 * 60;
  public disabled = false;
  public label = "";
  public localize: LocalizeFunction = englishLocalize;
  private readonly _switchMotion = new OwnedMotion();
  private readonly _knobMotion = new OwnedMotion();
  private _animateToggle = false;
  protected render() {
    return html`<label class="timer-toggle"
        ><span>${this.label}</span
        ><span class=${this.enabled ? "timer-switch enabled" : "timer-switch"}>
          <input
            type="checkbox"
            role="switch"
            .checked=${this.enabled}
            ?disabled=${this.disabled}
            @change=${this._toggle}
          /><span class="timer-knob" aria-hidden="true"></span> </span></label
      >${this.enabled ? html`<wzc-duration-picker .value=${this.value} .min=${1} .max=${this.max} .disabled=${this.disabled} .localize=${this.localize} @wzc-duration-picker-change=${this._duration}></wzc-duration-picker>` : nothing}`;
  }
  protected updated(changed: PropertyValues<this>): void {
    if (changed.has("enabled") && !this._animateToggle) {
      this._switchMotion.cancel();
      this._knobMotion.cancel();
      return;
    }
    if (!changed.has("enabled") || !this._animateToggle) return;
    this._animateToggle = false;
    const control =
      this.renderRoot.querySelector<HTMLElement>(".timer-switch")!;
    const knob = this.renderRoot.querySelector<HTMLElement>(".timer-knob")!;
    this._switchMotion.start(
      control,
      {
        backgroundColor: this.enabled
          ? "var(--wzc-color-primary)"
          : "var(--wzc-color-surface-secondary)",
        borderColor: this.enabled
          ? "var(--wzc-color-primary)"
          : "var(--wzc-color-border-control)",
      },
      { duration: motionDurations.overlay, ease: motionEasings.standard },
    );
    this._knobMotion.start(
      knob,
      {
        insetInlineStart: this.enabled ? "calc(100% - 1.1875rem)" : ".1875rem",
      },
      { duration: motionDurations.overlay, ease: motionEasings.standard },
    );
  }
  public disconnectedCallback(): void {
    this._switchMotion.cancel();
    this._knobMotion.cancel();
    this._animateToggle = false;
    super.disconnectedCallback();
  }
  private readonly _toggle = (event: Event): void => {
    this.enabled = (event.currentTarget as HTMLInputElement).checked;
    this._animateToggle = true;
    this._notify();
  };
  private readonly _duration = (
    event: CustomEvent<DurationPickerChangeDetail>,
  ): void => {
    event.stopPropagation();
    this.value = event.detail.value;
    this._notify();
  };
  private _notify(): void {
    this.dispatchEvent(
      new CustomEvent<DurationControlChangeDetail>(
        DURATION_CONTROL_CHANGE_EVENT,
        {
          bubbles: true,
          composed: true,
          detail: { enabled: this.enabled, value: this.value },
        },
      ),
    );
  }
  public static styles = durationControlStyles;
}
if (!customElements.get(DURATION_CONTROL_TAG))
  customElements.define(DURATION_CONTROL_TAG, DurationControl);
declare global {
  interface HTMLElementTagNameMap {
    [DURATION_CONTROL_TAG]: DurationControl;
  }
}
