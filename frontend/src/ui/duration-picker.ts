import { html, LitElement, type PropertyValues } from "lit";
import {
  DURATION_PICKER_CHANGE_EVENT,
  DURATION_PICKER_TAG,
} from "../core/constants";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { motionDurations, motionEasings, OwnedMotion } from "./motion";
import { durationPickerStyles } from "./duration-picker.styles";
import { renderIcon } from "./icons";

type Unit = "hours" | "minutes";
export interface DurationPickerChangeDetail {
  /** Duration in whole minutes. No clock, date, or provider semantics. */
  readonly value: number;
}

/** Compact duration wheels with direct entry, stepping and pointer dragging. */
export class DurationPicker extends LitElement {
  public static properties = {
    value: { type: Number },
    min: { type: Number },
    max: { type: Number },
    disabled: { type: Boolean, reflect: true },
    localize: { attribute: false },
  };
  /** Public values and bounds are whole minutes. */
  public value = 0;
  public min = 0;
  public max = 24 * 60;
  public disabled = false;
  public localize: LocalizeFunction = englishLocalize;

  private _editing?: { unit: Unit; text: string };
  private _drag?: {
    unit: Unit;
    pointerId: number;
    startY: number;
    startValue: number;
    steps: number;
    offset: number;
    moved: boolean;
    wheel: HTMLElement;
    row: number;
    touchTarget?: HTMLElement;
  };
  private _dragFrame?: number;
  private readonly _motion = {
    hours: new OwnedMotion(),
    minutes: new OwnedMotion(),
  };
  private _wheelRemainder = { hours: 0, minutes: 0 };
  private _suppressClick = false;

  protected render() {
    return html`<div
      class="picker"
      role="group"
      aria-label=${this.localize("duration_picker.label")}
    >
      <div class="selection" aria-hidden="true"></div>
      ${this._unit("hours")}
      <span class="colon" aria-hidden="true">:</span>
      ${this._unit("minutes")}
    </div>`;
  }

  private _unit(unit: Unit) {
    const label = this.localize(`duration_picker.${unit}`);
    const value = this._part(this._bounded(this.value), unit);
    const limits = this._limits(unit);
    return html`<div class=${`unit ${unit}`}>
      <div class="steppers">
        ${this._chevron(unit, 1, label)} ${this._chevron(unit, -1, label)}
      </div>
      <div
        class="wheel"
        data-unit=${unit}
        @pointerdown=${(event: PointerEvent) => this._startDrag(event, unit)}
        @pointermove=${this._moveDrag}
        @pointerup=${this._endDrag}
        @pointercancel=${this._cancelDrag}
        @lostpointercapture=${this._cancelDrag}
        @dragstart=${(event: DragEvent) => event.preventDefault()}
        @wheel=${(event: WheelEvent) => this._wheel(event, unit)}
        @pointerleave=${() => {
          this._wheelRemainder[unit] = 0;
        }}
        @click=${{ handleEvent: this._click, capture: true }}
      >
        <div class="values">
          ${this._neighbor(unit, -1, label)}
          <input
            id=${unit}
            type="text"
            role="spinbutton"
            inputmode="numeric"
            autocomplete="off"
            spellcheck="false"
            aria-label=${label}
            aria-valuemin=${limits.min}
            aria-valuemax=${limits.max}
            aria-valuenow=${value}
            .value=${this._editing?.unit === unit ? this._editing.text : this._format(value)}
            ?disabled=${this.disabled}
            @focus=${(event: FocusEvent) => this._focus(event, unit)}
            @input=${(event: InputEvent) => this._input(event, unit)}
            @blur=${() => this._commitEdit()}
            @keydown=${(event: KeyboardEvent) => this._key(event, unit)}
          />
          ${this._neighbor(unit, 1, label)}
        </div>
      </div>
      <label for=${unit}>${label}</label>
    </div>`;
  }

  private _chevron(unit: Unit, direction: -1 | 1, unitLabel: string) {
    const next = this._bounded(this.value) + direction * this._step(unit);
    const label = this.localize(
      direction === 1 ? "duration_picker.increase" : "duration_picker.decrease",
      { unit: unitLabel },
    );
    return html`<button
      class="stepper"
      type="button"
      tabindex="-1"
      title=${label}
      aria-label=${label}
      ?disabled=${this.disabled || next < this.min || next > this.max}
      @click=${() => {
        this._commitEdit();
        this._change(this.value + direction * this._step(unit));
      }}
    >
      ${renderIcon(direction === 1 ? "chevronUp" : "chevronDown")}
    </button>`;
  }

  private _neighbor(unit: Unit, direction: -1 | 1, label: string) {
    const next = this._bounded(this.value) + direction * this._step(unit);
    const valid = next >= this.min && next <= this.max;
    const text = next < 0 ? "" : this._format(this._part(next, unit));
    return html`<button
      type="button"
      tabindex="-1"
      ?disabled=${this.disabled || !valid}
      aria-label=${`${text} ${label}`}
      @click=${() => this._change(next)}
    >
      ${text}
    </button>`;
  }

  protected updated(changed: PropertyValues<this>): void {
    if (changed.has("disabled") && this.disabled) this._stopDrag(false);
  }

  public disconnectedCallback(): void {
    this._stopDrag(false);
    this._motion.hours.cancel();
    this._motion.minutes.cancel();
    this._editing = undefined;
    super.disconnectedCallback();
  }

  private _part(value: number, unit: Unit): number {
    return unit === "hours" ? Math.floor(value / 60) : value % 60;
  }
  private _step(unit: Unit): number {
    return unit === "hours" ? 60 : 1;
  }
  private _format(value: number): string {
    return String(value).padStart(2, "0");
  }
  private _bounded(value: number): number {
    return Math.max(
      this.min,
      Math.min(this.max, Number.isFinite(value) ? Math.round(value) : this.min),
    );
  }
  private _limits(unit: Unit): { min: number; max: number } {
    const value = this._bounded(this.value);
    if (unit === "hours")
      return { min: Math.floor(this.min / 60), max: Math.floor(this.max / 60) };
    const base = Math.floor(value / 60) * 60;
    return {
      min: Math.max(0, this.min - base),
      max: Math.min(59, this.max - base),
    };
  }
  private _change(value: number): void {
    if (this.disabled) return;
    const next = this._bounded(value);
    if (next === this.value) return;
    this.value = next;
    this.dispatchEvent(
      new CustomEvent<DurationPickerChangeDetail>(
        DURATION_PICKER_CHANGE_EVENT,
        {
          bubbles: true,
          composed: true,
          detail: { value: next },
        },
      ),
    );
  }
  private _setPart(unit: Unit, part: number): void {
    const value = this._bounded(this.value);
    const limits = this._limits(unit);
    const bounded = Math.max(limits.min, Math.min(limits.max, part));
    this._change(
      value + (bounded - this._part(value, unit)) * this._step(unit),
    );
  }
  private _focus(event: FocusEvent, unit: Unit): void {
    const input = event.currentTarget as HTMLInputElement;
    this._editing = { unit, text: input.value };
    input.select();
  }
  private _input(event: InputEvent, unit: Unit): void {
    const input = event.currentTarget as HTMLInputElement;
    const text = input.value;
    if (!/^\d*$/.test(text)) {
      input.value =
        this._editing?.text ?? this._format(this._part(this.value, unit));
      return;
    }
    this._editing = { unit, text };
    if (text) this._setPart(unit, Number(text));
  }
  private _commitEdit(): void {
    if (!this._editing) return;
    this._setPart(this._editing.unit, Number(this._editing.text));
    this._editing = undefined;
    this.requestUpdate();
  }
  private _key(event: KeyboardEvent, unit: Unit): void {
    const direction = (
      { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 } as Record<
        string,
        number
      >
    )[event.key];
    if (
      direction !== undefined ||
      event.key === "Home" ||
      event.key === "End"
    ) {
      event.preventDefault();
      this._commitEdit();
      if (direction !== undefined)
        this._change(this.value + direction * this._step(unit));
      else
        this._setPart(
          unit,
          event.key === "Home"
            ? this._limits(unit).min
            : this._limits(unit).max,
        );
    } else if (event.key === "Enter") {
      event.preventDefault();
      this._commitEdit();
      (event.currentTarget as HTMLInputElement).blur();
    }
  }
  private _row(wheel: HTMLElement): number {
    return wheel.clientHeight / 3;
  }
  private _startDrag(event: PointerEvent, unit: Unit): void {
    if (this.disabled || event.button !== 0 || this._drag) return;
    this._motion[unit].cancel();
    this._track(event.currentTarget as HTMLElement).style.removeProperty(
      "transform",
    );
    this._suppressClick = false;
    this._drag = {
      unit,
      pointerId: event.pointerId,
      startY: event.clientY,
      startValue: this._bounded(this.value),
      steps: 0,
      offset: 0,
      moved: false,
      wheel: event.currentTarget as HTMLElement,
      row: this._row(event.currentTarget as HTMLElement),
      touchTarget:
        event.pointerType === "touch" || event.pointerType === "pen"
          ? (event.target as HTMLElement)
          : undefined,
    };
    // Own touch contact before an input can start native text selection or open
    // the keyboard. A completed tap still enters the field or selects a value.
    if (this._drag.touchTarget) {
      event.preventDefault();
      this._drag.wheel.setPointerCapture(event.pointerId);
    }
  }
  private readonly _moveDrag = (event: PointerEvent): void => {
    const drag = this._drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(distance) < 8) return;
    if (!drag.moved) {
      this._commitEdit();
      drag.startValue = this._bounded(this.value);
      (this.shadowRoot?.activeElement as HTMLElement | null)?.blur();
      drag.moved = true;
      if (!drag.wheel.hasPointerCapture(event.pointerId))
        drag.wheel.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    const row = drag.row;
    const steps = Math.trunc(-distance / row);
    this._change(drag.startValue + steps * this._step(drag.unit));
    drag.steps = steps;
    drag.offset = distance + steps * row;
    this._dragFrame ??= requestAnimationFrame(this._renderDrag);
  };
  private readonly _renderDrag = (): void => {
    this._dragFrame = undefined;
    const drag = this._drag;
    if (drag)
      this._track(drag.wheel).style.transform = `translateY(${drag.offset}px)`;
  };
  private readonly _endDrag = (event: PointerEvent): void => {
    if (this._drag?.pointerId !== event.pointerId) return;
    const tapTarget = !this._drag.moved ? this._drag.touchTarget : undefined;
    if (this._drag.moved) {
      event.preventDefault();
      const drag = this._drag;
      const extra = Math.round(-drag.offset / drag.row);
      this._change(
        drag.startValue + (drag.steps + extra) * this._step(drag.unit),
      );
      drag.offset += extra * drag.row;
    }
    this._stopDrag(true);
    if (tapTarget) {
      if (tapTarget instanceof HTMLInputElement) tapTarget.focus();
      else if (tapTarget instanceof HTMLButtonElement && !tapTarget.disabled)
        tapTarget.click();
      this._suppressClick = true;
    }
  };
  private readonly _cancelDrag = (event: PointerEvent): void => {
    if (this._drag?.pointerId === event.pointerId) this._stopDrag(true);
  };
  private _track(wheel: HTMLElement): HTMLElement {
    return wheel.querySelector<HTMLElement>(".values")!;
  }
  private _stopDrag(animate: boolean): void {
    if (this._dragFrame !== undefined) cancelAnimationFrame(this._dragFrame);
    this._dragFrame = undefined;
    const drag = this._drag;
    if (!drag) return;
    this._drag = undefined;
    this._suppressClick = drag.moved;
    if (drag.wheel.hasPointerCapture(drag.pointerId))
      drag.wheel.releasePointerCapture(drag.pointerId);
    if (!drag.moved) return;
    const track = this._track(drag.wheel);
    if (animate)
      this._motion[drag.unit].start(
        track,
        { transform: [`translateY(${drag.offset}px)`, "translateY(0px)"] },
        {
          duration: motionDurations.fast,
          ease: motionEasings.out,
          onComplete: () => {
            if (this._drag?.unit === drag.unit) return;
            this._motion[drag.unit].cancel();
            track.style.removeProperty("transform");
          },
        },
      );
    else track.style.removeProperty("transform");
  }
  private readonly _click = (event: MouseEvent): void => {
    if (!this._suppressClick) return;
    this._suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  private _wheel(event: WheelEvent, unit: Unit): void {
    if (this.disabled || !event.deltaY) return;
    event.preventDefault();
    this._commitEdit();
    const row = this._row(event.currentTarget as HTMLElement);
    this._wheelRemainder[unit] +=
      event.deltaY *
      (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? row * 3 : 1);
    const steps = Math.trunc(this._wheelRemainder[unit] / row);
    this._wheelRemainder[unit] -= steps * row;
    this._change(
      this.value - Math.max(-10, Math.min(10, steps)) * this._step(unit),
    );
  }

  public static styles = durationPickerStyles;
}

if (!customElements.get(DURATION_PICKER_TAG))
  customElements.define(DURATION_PICKER_TAG, DurationPicker);
declare global {
  interface HTMLElementTagNameMap {
    [DURATION_PICKER_TAG]: DurationPicker;
  }
}
