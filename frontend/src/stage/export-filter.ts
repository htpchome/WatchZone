import { CardModalController } from "../ui/popover/card-modal.controller";
import { cardModalStyles } from "../ui/popover/card-modal.styles";
import { html, LitElement, nothing } from "lit";

import { EXPORT_FILTER_TAG } from "../core/constants";
import { CLIENT_PROFILE } from "../core/client-profile";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { renderIcon } from "../ui/icons";
import {
  BottomSheetController,
  bottomSheetStyles,
  renderBottomSheetHandle,
} from "../ui/bottom-sheet";
import { PopoverInteractionController } from "../ui/popover/interaction.controller";
import { exportFilterStyles } from "./export-filter.styles";
import { AnchoredPopoverController } from "../ui/popover/anchored-popover.controller";
import type {
  ExportFilterContext,
  ExportFilterState,
} from "./export-filter-context";

const EMPTY_STATE: ExportFilterState = {
  cameras: [],
  selectedEntityIds: [],
  sortDirection: "descending",
};

/** Stage-owned camera filter for an independently placeable Exports module. */
export class ExportFilter extends LitElement {
  public static properties = {
    disabled: { type: Boolean },
    filterContext: { attribute: false },
    localize: { attribute: false },
    presentation: { attribute: false },
    scopeId: { attribute: false },
    _open: { state: true },
    _state: { state: true },
  };

  public disabled = false;
  public filterContext?: ExportFilterContext;
  public localize: LocalizeFunction = englishLocalize;
  public presentation: "popover" | "card-modal" = "popover";
  public scopeId = "";

  private get _sheet(): boolean {
    return CLIENT_PROFILE.isPhone && this.presentation !== "card-modal";
  }

  private get _modal(): boolean {
    return this._sheet || this.presentation === "card-modal";
  }

  private readonly _cardModal = new CardModalController(
    this,
    () => this.presentation === "card-modal",
    () => this._open,
  );

  private _open = false;
  private _state = EMPTY_STATE;
  private _subscribedContext?: ExportFilterContext;
  private _subscribedScope = "";
  private _unsubscribe?: () => void;
  private readonly _popover = new AnchoredPopoverController(
    this,
    () => this._open,
    ".filter-trigger",
    ".popover",
    () => !this._modal,
  );
  private readonly _popoverInteraction = new PopoverInteractionController(
    this,
    () => this._open,
    (open) => {
      this._open = open;
    },
    ".filter-trigger",
    () => !this._modal,
  );
  private _restoreTriggerAfterClose = false;
  private readonly _bottomSheet = new BottomSheetController(
    () => this._sheet,
    () => this.renderRoot.querySelector<HTMLElement>(".popover"),
    () => this._finishClose(),
  );

  public connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._subscribedContext = undefined;
    this._subscribedScope = "";
    this._open = false;
    this._bottomSheet.disconnect();
    super.disconnectedCallback();
  }

  protected willUpdate(): void {
    if (
      this.filterContext === this._subscribedContext &&
      this.scopeId === this._subscribedScope
    ) {
      return;
    }
    this._unsubscribe?.();
    this._subscribedContext = this.filterContext;
    this._subscribedScope = this.scopeId;
    this._state = EMPTY_STATE;
    if (this.filterContext && this.scopeId) {
      this._unsubscribe = this.filterContext.subscribe(
        this.scopeId,
        (state) => {
          this._state = state;
        },
      );
    }
  }

  protected updated(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("disabled") && this.disabled && this._open) {
      this._requestClose(false);
    }
    if (!this._sheet) return;
    const dialog =
      this.renderRoot.querySelector<HTMLDialogElement>("dialog.popover");
    if (!this._open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    this._bottomSheet.open();
  }

  protected render() {
    const selected = this._hasActiveFilter();
    return html`<button
        class=${`filter-trigger wzc-toolbar-icon-button${selected ? " selected" : ""}`}
        type="button"
        ?disabled=${this.disabled}
        aria-expanded=${this._open ? "true" : "false"}
        aria-haspopup="dialog"
        aria-label=${this.localize("exports.filter_open")}
        title=${this.localize("exports.filter_open")}
        @click=${this._toggle}
      >
        ${renderIcon("filter")}
      </button>
      ${this._open ? this._renderPopover() : nothing}`;
  }

  private _renderPopover() {
    const selected = this._hasActiveFilter();
    const title = this.localize("exports.filter_title");
    const content = html`
      ${this._sheet ? renderBottomSheetHandle(this._bottomSheet) : nothing}
      <div class=${this._modal ? "title-row" : ""}>
        <h3 class="title">${title}</h3>
        ${
          this._modal
            ? html`<button
                class="sheet-close"
                type="button"
                title=${this.localize("common.close")}
                aria-label=${this.localize("common.close")}
                @click=${this._closeFromControl}
              >
                ${renderIcon("close")}
              </button>`
            : nothing
        }
      </div>
      <fieldset>
        <legend>${this.localize("exports.filter_cameras")}</legend>
        <div class="options">
          <label class="chip">
            <input
              type="checkbox"
              .checked=${this._state.selectedEntityIds.length === 0}
              @change=${() => this.filterContext?.clearSelection(this.scopeId)}
            />
            <span>${this.localize("filter.all")}</span>
          </label>
          ${this._state.cameras.map(
            (camera) =>
              html`<label class="chip">
                <input
                  type="checkbox"
                  .checked=${this._state.selectedEntityIds.includes(
                    camera.entityId,
                  )}
                  @change=${() =>
                    this.filterContext?.toggleCamera(
                      this.scopeId,
                      camera.entityId,
                    )}
                />
                <span>${camera.label}</span>
              </label>`,
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>${this.localize("exports.sort_date")}</legend>
        <div class="options">
          ${this._sortOption(
            "descending",
            this.localize("exports.sort_date_descending"),
          )}
          ${this._sortOption(
            "ascending",
            this.localize("exports.sort_date_ascending"),
          )}
        </div>
      </fieldset>
      <footer class="footer">
        <button
          class="reset"
          type="button"
          ?disabled=${!selected}
          @click=${() => this.filterContext?.reset(this.scopeId)}
        >
          ${this.localize("filter.reset")}
        </button>
      </footer>
    `;
    return this._modal
      ? html`<dialog
          class=${this._sheet ? "popover wzc-phone-bottom-sheet" : "popover card-modal"}
          tabindex="-1"
          aria-label=${title}
          @cancel=${this._closeFromControl}
          @click=${this._backdropClick}
        >
          ${content}
        </dialog>`
      : html`<section
          class="popover"
          popover="manual"
          role="dialog"
          aria-label=${title}
        >
          ${content}
        </section>`;
  }

  private _sortOption(
    direction: ExportFilterState["sortDirection"],
    label: string,
  ) {
    return html`<label class="chip">
      <input
        type="radio"
        name="export-sort-direction"
        .checked=${this._state.sortDirection === direction}
        @change=${() =>
          this.filterContext?.setSortDirection(this.scopeId, direction)}
      />
      <span>${label}</span>
    </label>`;
  }

  private _hasActiveFilter(): boolean {
    return (
      this._state.selectedEntityIds.length > 0 ||
      this._state.sortDirection !== "descending"
    );
  }

  private readonly _toggle = (): void => {
    if (this._open) this._requestClose(false);
    else this._open = true;
  };

  private readonly _backdropClick = (event: MouseEvent): void => {
    if (event.target === event.currentTarget) this._requestClose(true);
  };

  private readonly _closeFromControl = (event: Event): void => {
    event.preventDefault();
    this._requestClose(true);
  };

  private _requestClose(restoreTrigger: boolean): void {
    if (!this._open) return;
    if (!this._sheet) {
      this._open = false;
      if (restoreTrigger)
        void this.updateComplete.then(() => this._focusTrigger());
      return;
    }
    this._restoreTriggerAfterClose ||= restoreTrigger;
    this._bottomSheet.requestClose();
  }

  private _finishClose(): void {
    this._open = false;
    const restoreTrigger = this._restoreTriggerAfterClose;
    this._restoreTriggerAfterClose = false;
    if (restoreTrigger)
      void this.updateComplete.then(() => this._focusTrigger());
  }

  private _focusTrigger(): void {
    this.renderRoot.querySelector<HTMLElement>(".filter-trigger")?.focus();
  }

  static styles = [...exportFilterStyles, bottomSheetStyles, cardModalStyles];
}

if (!customElements.get(EXPORT_FILTER_TAG)) {
  customElements.define(EXPORT_FILTER_TAG, ExportFilter);
}

declare global {
  interface HTMLElementTagNameMap {
    [EXPORT_FILTER_TAG]: ExportFilter;
  }
}
