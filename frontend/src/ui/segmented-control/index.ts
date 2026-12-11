import { html, LitElement, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";

import {
  SEGMENTED_CONTROL_TAG,
  SEGMENTED_CONTROL_VALUE_EVENT,
} from "../../core/constants";
import { controlTooltipStyles } from "../tooltip.styles";
import { renderControlTooltip } from "../tooltip";
import { segmentedControlStyles } from "./segmented-control.styles";
import { renderIcon, type IconName } from "../icons";

export interface SegmentedControlOption {
  readonly accessibleLabel?: string;
  readonly disabled?: boolean;
  readonly tooltip?: string;
  readonly indicator?: {
    readonly icon: IconName;
    readonly tone: "danger" | "warning";
  };
  readonly label: string;
  readonly leadingIcon?: IconName;
  readonly value: string;
}

export interface SegmentedControlValueDetail {
  readonly value: string;
}

export type SegmentedControlMode = "radio" | "tab";
export type SegmentedControlAppearance = "compact" | "navigation";

/** Shared single-selection control with radio-group or tab-list semantics. */
export class SegmentedControl extends LitElement {
  public static properties = {
    appearance: { reflect: true, type: String },
    label: { type: String },
    mode: { reflect: true, type: String },
    options: { attribute: false },
    value: { type: String },
  };

  public appearance: SegmentedControlAppearance = "compact";
  public label = "";
  public mode: SegmentedControlMode = "radio";
  public options: readonly SegmentedControlOption[] = [];
  public value = "";

  public get scrollViewport(): HTMLElement | undefined {
    return (
      this.renderRoot.querySelector<HTMLElement>(".segmented-control") ??
      undefined
    );
  }

  protected render() {
    const selectedIndex = this.options.findIndex(
      ({ disabled, value }) => !disabled && value === this.value,
    );
    const fallbackIndex = this.options.findIndex(({ disabled }) => !disabled);
    return html`<div
      class="segmented-control"
      part="container"
      role=${this.mode === "tab" ? "tablist" : "radiogroup"}
      aria-label=${this.label}
    >
      ${repeat(
        this.options,
        ({ value }) => value,
        (
          {
            accessibleLabel,
            disabled = false,
            indicator,
            label,
            leadingIcon,
            tooltip,
            value,
          },
          index,
        ) => {
          const selected = value === this.value;
          const tabbable =
            index === (selectedIndex >= 0 ? selectedIndex : fallbackIndex);
          const button = html`<button
            id=${tooltip ? nothing : `option-${index}`}
            class="segmented-control-option"
            part=${`option${selected ? " selected" : ""}${
              disabled ? " disabled" : ""
            }`}
            type="button"
            role=${this.mode === "tab" ? "tab" : "radio"}
            data-value=${value}
            aria-selected=${this.mode === "tab" ? String(selected) : nothing}
            aria-checked=${this.mode === "radio" ? String(selected) : nothing}
            aria-label=${accessibleLabel ?? nothing}
            tabindex=${tabbable ? "0" : "-1"}
            ?disabled=${disabled}
            @click=${this._handleClick}
            @keydown=${this._handleKeyDown}
          >
            <span class="option-content">
              ${
                leadingIcon
                  ? html`<span
                      class="option-leading-icon"
                      data-icon=${leadingIcon}
                      aria-hidden="true"
                      >${renderIcon(leadingIcon)}</span
                    >`
                  : nothing
              }
              ${
                indicator
                  ? html`<span
                      class=${`option-indicator ${indicator.tone}`}
                      aria-hidden="true"
                      >${renderIcon(indicator.icon)}</span
                    >`
                  : nothing
              }
              <span class="option-label">${label}</span>
            </span>
          </button>`;
          return tooltip
            ? html`<span class="tooltip-option" id=${`option-${index}`}
                >${button}${renderControlTooltip(`option-${index}`, tooltip)}</span
              >`
            : button;
        },
      )}
    </div>`;
  }

  private _select(value: string): void {
    const option = this.options.find((candidate) => candidate.value === value);
    if (
      !option ||
      option.disabled ||
      (value === this.value && this.appearance !== "navigation")
    )
      return;
    this.dispatchEvent(
      new CustomEvent<SegmentedControlValueDetail>(
        SEGMENTED_CONTROL_VALUE_EVENT,
        {
          bubbles: true,
          composed: true,
          detail: { value },
        },
      ),
    );
  }

  private readonly _handleClick = (event: Event): void => {
    this._select((event.currentTarget as HTMLElement).dataset.value ?? "");
  };

  private readonly _handleKeyDown = (event: KeyboardEvent): void => {
    if (
      event.key !== "ArrowDown" &&
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "ArrowUp" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }
    const enabled = this.options.filter(({ disabled }) => !disabled);
    if (enabled.length === 0) return;
    const current = enabled.findIndex(({ value }) => value === this.value);
    const backwards = event.key === "ArrowLeft" || event.key === "ArrowUp";
    const index =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? enabled.length - 1
          : current < 0
            ? 0
            : (current + (backwards ? -1 : 1) + enabled.length) %
              enabled.length;
    const next = enabled[index];
    if (!next) return;
    event.preventDefault();
    this._select(next.value);
    void this.updateComplete.then(() => {
      [...this.renderRoot.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.dataset.value === next.value)
        ?.focus();
    });
  };

  static styles = [segmentedControlStyles, controlTooltipStyles];
}

if (!customElements.get(SEGMENTED_CONTROL_TAG)) {
  customElements.define(SEGMENTED_CONTROL_TAG, SegmentedControl);
}

declare global {
  interface HTMLElementTagNameMap {
    [SEGMENTED_CONTROL_TAG]: SegmentedControl;
  }
}
