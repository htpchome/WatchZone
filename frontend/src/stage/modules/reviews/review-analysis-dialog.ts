import { html, LitElement, nothing } from "lit";

import {
  REVIEW_ANALYSIS_CLOSE_EVENT,
  REVIEW_ANALYSIS_DIALOG_TAG,
} from "../../../core/constants";
import { CLIENT_PROFILE } from "../../../core/client-profile";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import type { HomeAssistantLocale } from "../../../core/home-assistant";
import { homeAssistantNumberFormat } from "../../../core/number-format";
import {
  BottomSheetController,
  bottomSheetStyles,
  renderBottomSheetHandle,
} from "../../../ui/bottom-sheet";
import { centerDialogOnCard } from "../../../ui/popover/dialog-position";
import { CardModalController } from "../../../ui/popover/card-modal.controller";
import { reviewAnalysisDialogStyles } from "./review-analysis-dialog.styles";
import { cardModalStyles } from "../../../ui/popover/card-modal.styles";
import { modalDialogStyles } from "../../../ui/modal-dialog.styles";
import { ModalDialogInputController } from "../../../ui/modal-dialog-input.controller";

export interface ReviewAnalysis {
  readonly concerns: readonly string[];
  readonly description: string;
  readonly score?: number;
  readonly title: string;
}

/** Reviews-only presentation for provider-normalized generated analysis. */
export class ReviewAnalysisDialog extends LitElement {
  public static properties = {
    analysis: { attribute: false },
    centered: { attribute: false, type: Boolean },
    localize: { attribute: false },
    locale: { attribute: false },
  };

  public analysis?: ReviewAnalysis;
  public centered = false;
  public localize: LocalizeFunction = englishLocalize;
  public locale?: HomeAssistantLocale;

  private readonly _modalInput = new ModalDialogInputController(
    this,
    () => !this.centered,
  );
  private readonly _cardModal = new CardModalController(
    this,
    () => this.centered,
    () => Boolean(this.analysis),
  );
  private readonly _bottomSheet = new BottomSheetController(
    () => CLIENT_PROFILE.isPhone && !this.centered,
    () => this.renderRoot.querySelector("dialog"),
    () => this._dispatchClose(),
  );

  protected render() {
    const analysis = this.analysis;
    return html`<dialog
      data-media-touch-ignore
      class=${this.centered ? "card-modal" : CLIENT_PROFILE.isPhone ? "wzc-phone-bottom-sheet" : ""}
      tabindex="-1"
      aria-labelledby="analysis-heading"
      @cancel=${this._close}
      @click=${this._backdropClick}
    >
      ${
        analysis
          ? html`${
                CLIENT_PROFILE.isPhone && !this.centered
                  ? renderBottomSheetHandle(this._bottomSheet)
                  : nothing
              }
              <header>
                <button
                  class="close"
                  type="button"
                  title=${this.localize("reviews.close_ai_analysis")}
                  aria-label=${this.localize("reviews.close_ai_analysis")}
                  @click=${this._close}
                >
                  <ha-icon icon="mdi:close"></ha-icon>
                </button>
                <h2 id="analysis-heading">
                  ${this.localize("reviews.ai_analysis")}
                </h2>
              </header>
              <section>
                <div class="field">
                  <h3>${this.localize("reviews.ai_title")}</h3>
                  <p>${analysis.title}</p>
                </div>
                <div class="field">
                  <h3>${this.localize("reviews.ai_description")}</h3>
                  <p>${analysis.description}</p>
                </div>
                ${
                  analysis.score === undefined
                    ? nothing
                    : html`<div class="field">
                        <h3>${this.localize("reviews.ai_score")}</h3>
                        <p>
                          ${homeAssistantNumberFormat(this.locale, {
                            maximumFractionDigits: 0,
                            style: "percent",
                          }).format(analysis.score)}
                        </p>
                      </div>`
                }
                <div class="field">
                  <h3>${this.localize("reviews.ai_concerns")}</h3>
                  <p>
                    ${
                      analysis.concerns.length > 0
                        ? analysis.concerns.join(", ")
                        : this.localize("reviews.ai_no_concerns")
                    }
                  </p>
                </div>
              </section>`
          : nothing
      }
    </dialog>`;
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    if (!changed.has("analysis")) return;
    const dialog = this.renderRoot.querySelector("dialog");
    if (!dialog) return;
    if (this.centered && this.analysis) return;
    if (this.analysis && !dialog.open) {
      dialog.showModal();
      if (!CLIENT_PROFILE.isPhone || this.centered)
        centerDialogOnCard(this, dialog);
      this._bottomSheet.open();
    } else if (!this.analysis) {
      this._bottomSheet.deactivate();
      if (dialog.open) dialog.close();
    }
  }

  public disconnectedCallback(): void {
    this._bottomSheet.disconnect();
    super.disconnectedCallback();
  }

  private readonly _backdropClick = (event: MouseEvent): void => {
    if (event.target === event.currentTarget) this._close(event);
  };

  private readonly _close = (event: Event): void => {
    event.preventDefault();
    this._bottomSheet.requestClose();
  };

  private _dispatchClose(): void {
    this.dispatchEvent(
      new CustomEvent(REVIEW_ANALYSIS_CLOSE_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
  }

  static styles = [
    modalDialogStyles,
    cardModalStyles,
    reviewAnalysisDialogStyles,
    bottomSheetStyles,
  ];
}

if (!customElements.get(REVIEW_ANALYSIS_DIALOG_TAG)) {
  customElements.define(REVIEW_ANALYSIS_DIALOG_TAG, ReviewAnalysisDialog);
}

declare global {
  interface HTMLElementTagNameMap {
    [REVIEW_ANALYSIS_DIALOG_TAG]: ReviewAnalysisDialog;
  }
}
