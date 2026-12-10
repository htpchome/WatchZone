import { html, LitElement } from "lit";
import {
  RECORDING_NAVIGATION_EVENT,
  RECORDING_NAVIGATION_TAG,
} from "../core/recording-history";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import type { HomeAssistantLocale } from "../core/home-assistant";
import { formatHomeAssistantDateKey } from "../core/date-time";
import type { RecordingNavigationIntent } from "../core/recording-history";
import { renderIcon } from "./icons";
import { RESPONSIVE_WIDTHS } from "../core/responsive-widths";
import { recordingNavigationStyles } from "./recording-navigation.styles";

/** Recording day controls; view selection belongs to the Stage stack. */
export class RecordingNavigation extends LitElement {
  public static properties = {
    dateLabel: { type: String },
    previousDate: { attribute: false },
    nextDate: { attribute: false },
    localize: { attribute: false },
    locale: { attribute: false },
    withNavigation: { type: Boolean, attribute: "with-navigation" },
    _iconsOnly: { state: true },
    _wrapped: { state: true },
  };

  public dateLabel = "";
  public previousDate?: string;
  public nextDate?: string;
  public localize: LocalizeFunction = englishLocalize;
  public locale?: HomeAssistantLocale;
  public withNavigation = false;
  private _iconsOnly = false;
  private _wrapped = false;
  private _resize?: ResizeObserver;
  private _mutation?: MutationObserver;
  private _measureFrame?: number;

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver === "function") {
      this._resize = new ResizeObserver(this._queueMeasure);
      this._resize.observe(this);
    }
    this._mutation = new MutationObserver(this._queueMeasure);
    this._mutation.observe(this, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    document.fonts?.addEventListener("loadingdone", this._queueMeasure);
    void document.fonts?.ready.then(this._queueMeasure);
    this._queueMeasure();
  }

  public disconnectedCallback(): void {
    this._resize?.disconnect();
    this._mutation?.disconnect();
    this._resize = undefined;
    this._mutation = undefined;
    document.fonts?.removeEventListener("loadingdone", this._queueMeasure);
    if (this._measureFrame !== undefined)
      cancelAnimationFrame(this._measureFrame);
    this._measureFrame = undefined;
    super.disconnectedCallback();
  }

  protected updated(): void {
    this._queueMeasure();
  }

  private readonly _queueMeasure = (): void => {
    if (!this.isConnected || this._measureFrame !== undefined) return;
    this._measureFrame = requestAnimationFrame(() => {
      this._measureFrame = undefined;
      this._measure();
    });
  };

  private readonly _slotChanged = (): void => {
    this._resize?.disconnect();
    this._resize?.observe(this);
    for (const root of this._navigationRoots()) this._resize?.observe(root);
    this._queueMeasure();
  };

  private _navigationRoots(): Element[] {
    return (
      this.renderRoot
        .querySelector<HTMLSlotElement>('slot[name="navigation"]')
        ?.assignedElements({ flatten: true }) ?? []
    );
  }

  private _navigationMinimum(): number {
    return this._navigationRoots().reduce((total, root) => {
      const controls = [
        ...root.querySelectorAll<HTMLElement>('[role="tab"], button, a'),
      ];
      const rootStyle = getComputedStyle(root);
      const spacing =
        numeric(rootStyle.paddingInlineStart) +
        numeric(rootStyle.paddingInlineEnd) +
        numeric(rootStyle.borderInlineStartWidth) +
        numeric(rootStyle.borderInlineEndWidth);
      if (!controls.length) return total + root.scrollWidth;
      const content = controls.reduce((width, control) => {
        const range = document.createRange();
        range.selectNodeContents(control);
        const style = getComputedStyle(control);
        return (
          width +
          Math.max(
            numeric(style.minInlineSize),
            range.getBoundingClientRect().width +
              numeric(style.paddingInlineStart) +
              numeric(style.paddingInlineEnd) +
              numeric(style.borderInlineStartWidth) +
              numeric(style.borderInlineEndWidth),
          )
        );
      }, 0);
      return (
        total +
        spacing +
        content +
        numeric(rootStyle.columnGap) * (controls.length - 1)
      );
    }, 0);
  }

  private _measure(): void {
    if (!this.withNavigation) {
      this._iconsOnly = false;
      this._wrapped = false;
      return;
    }
    const row = this.renderRoot.querySelector<HTMLElement>(".row");
    if (!row) return;
    const width = this.getBoundingClientRect().width;
    if (!width) return;
    const gap = numeric(getComputedStyle(row).columnGap) * 2;
    const tabs = this._navigationMinimum() + gap;
    const buttons = [...row.querySelectorAll<HTMLElement>(".day")];
    const iconWidth = buttons.reduce(
      (sum, button) => sum + numeric(getComputedStyle(button).minInlineSize),
      0,
    );
    // Read the original text-pill geometry in this same frame, before painting.
    row.toggleAttribute("data-measuring", true);
    const textWidth = buttons.reduce(
      (sum, button) => sum + button.getBoundingClientRect().width,
      0,
    );
    row.removeAttribute("data-measuring");
    this._iconsOnly =
      width <= RESPONSIVE_WIDTHS.narrow || tabs + textWidth > width + 0.01;
    this._wrapped = tabs + iconWidth > width + 0.01;
  }

  protected render() {
    return html`<nav
      class=${`row${this.withNavigation ? " with-navigation" : ""}${this._iconsOnly ? " icons-only" : ""}${this._wrapped ? " wrapped" : ""}`}
      aria-label=${this.localize("navigation.recordings")}
    >
      ${this._day(-1, this.previousDate)}
      <div class="navigation" ?hidden=${!this.withNavigation}>
        <slot name="navigation" @slotchange=${this._slotChanged}></slot>
      </div>
      <div class="date" role="heading" aria-level="3">${this.dateLabel}</div>
      ${this._day(1, this.nextDate)}
    </nav>`;
  }

  private _day(direction: -1 | 1, date?: string) {
    const label = this.localize(
      direction === -1 ? "recordings.previous_day" : "recordings.next_day",
      { date: date ? formatHomeAssistantDateKey(date, this.locale) : "" },
    );
    return html`<button
      class=${`day ${direction === -1 ? "previous" : "next"}`}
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

  public static styles = recordingNavigationStyles;
}

function numeric(value: string): number {
  return Number.parseFloat(value) || 0;
}

if (!customElements.get(RECORDING_NAVIGATION_TAG))
  customElements.define(RECORDING_NAVIGATION_TAG, RecordingNavigation);

declare global {
  interface HTMLElementTagNameMap {
    [RECORDING_NAVIGATION_TAG]: RecordingNavigation;
  }
}
