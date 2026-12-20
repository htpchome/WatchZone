import { CardModalController } from "../../ui/popover/card-modal.controller";
import { cardModalStyles } from "../../ui/popover/card-modal.styles";
import { renderControlTooltip } from "../../ui/tooltip";
import { controlTooltipStyles } from "../../ui/tooltip.styles";
import { html, LitElement, nothing } from "lit";

import { ACTIVITY_FILTER_TAG } from "../../core/constants";
import { CLIENT_PROFILE } from "../../core/client-profile";
import type { HomeAssistantLocale } from "../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { renderIcon } from "../../ui/icons";
import {
  BottomSheetController,
  bottomSheetStyles,
  renderBottomSheetHandle,
} from "../../ui/bottom-sheet";
import { PopoverInteractionController } from "../../ui/popover/interaction.controller";
import type { CameraSelectionContext } from "../camera-selection-context";
import {
  hasActivityFilters,
  type ActivityClassificationFilter,
  type ActivityFilterContext,
  type ActivityFilterState,
  type ActivityReviewStatusFilter,
} from "./activity-filter-context";
import { activityFilterStyles } from "./activity-filter.styles";
import { AnchoredPopoverController } from "../../ui/popover/anchored-popover.controller";

export const ACTIVITY_FILTER_CAMERAS_CHANGE_EVENT = `${ACTIVITY_FILTER_TAG}-cameras-change`;

export interface ActivityFilterCamerasChangeDetail {
  readonly entityId?: string;
  readonly showAll?: boolean;
}

const EMPTY_STATE: ActivityFilterState = {
  classification: "all",
  events: [],
  labels: [],
  reviews: [],
  reviewStatus: "all",
  zones: [],
};

/** Camera-scoped activity-filter popover shared by the activity module stack. */
export class ActivityFilter extends LitElement {
  public static properties = {
    cameraSelection: { attribute: false },
    disabled: { type: Boolean },
    filterContext: { attribute: false },
    locale: { attribute: false },
    localize: { attribute: false },
    presentation: { attribute: false },
    targetModuleId: { attribute: false },
    filterScopeId: { attribute: false },
    cameraOptions: { attribute: false },
    hiddenCameras: { attribute: false },
    _open: { state: true },
    _state: { state: true },
  };

  public cameraSelection?: CameraSelectionContext;
  public disabled = false;
  public filterContext?: ActivityFilterContext;
  public locale?: HomeAssistantLocale;
  public localize: LocalizeFunction = englishLocalize;
  public presentation: "popover" | "card-modal" = "popover";
  public targetModuleId = "";
  public filterScopeId?: string;
  public cameraOptions: readonly {
    readonly entityId: string;
    readonly label: string;
  }[] = [];
  public hiddenCameras?: ReadonlySet<string>;
  public onOpen?: () => void;

  private _activeEntityId?: string;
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
  private _subscribedContext?: ActivityFilterContext;
  private _subscribedSelection?: CameraSelectionContext;
  private _subscribedTarget = "";
  private _subscribedScope?: string;
  private _unsubscribeFilter?: () => void;
  private _unsubscribeSelection?: () => void;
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
    this._syncSelection();
  }

  public disconnectedCallback(): void {
    this._unsubscribeFilter?.();
    this._unsubscribeSelection?.();
    this._unsubscribeFilter = undefined;
    this._unsubscribeSelection = undefined;
    this._subscribedSelection = undefined;
    this._subscribedContext = undefined;
    this._subscribedTarget = "";
    this._subscribedScope = undefined;
    this._open = false;
    this._bottomSheet.disconnect();
    super.disconnectedCallback();
  }

  protected updated(): void {
    if ((this.disabled || this._state.available === false) && this._open) {
      this._requestClose(false);
    }
    this._syncSelection();
    if (!this._sheet) return;
    const dialog =
      this.renderRoot.querySelector<HTMLDialogElement>("dialog.popover");
    if (!this._open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    this._bottomSheet.open();
  }

  protected render() {
    const selected = this._hasFilters();
    return html`
      <button
        class=${`filter-trigger wzc-toolbar-icon-button${selected ? " selected" : ""}`}
        type="button"
        ?disabled=${this.disabled || this._state.available === false}
        aria-expanded=${this._open ? "true" : "false"}
        aria-haspopup="dialog"
        aria-label=${this.localize("filter.open")}
        id="filter-trigger"
        @click=${this._toggle}
      >
        ${renderIcon("filter")}
      </button>
      ${renderControlTooltip("filter-trigger", this.localize("filter.open"))}
      ${this._open ? this._renderPopover() : nothing}
    `;
  }

  private _renderPopover() {
    const labels = sortedValues(
      this._state.reviews
        .flatMap(({ labels }) => labels)
        .concat(
          this._state.events.flatMap(({ labels }) => labels),
          this._state.labels,
        ),
      this.locale,
    );
    const zones = sortedValues(
      this._state.reviews
        .flatMap(({ zones }) => zones)
        .concat(
          this._state.events.flatMap(({ zones }) => zones),
          this._state.zones,
        ),
      this.locale,
    );
    const title = this.localize("filter.title");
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
      ${
        this.cameraOptions.length
          ? html`<fieldset>
              <legend>${this.localize("exports.filter_cameras")}</legend>
              <div class="options">
                <label class="chip">
                  <input
                    type="checkbox"
                    .checked=${!this.hiddenCameras?.size}
                    @change=${() => this._changeCameras({ showAll: !!this.hiddenCameras?.size })}
                  />
                  <span>${this.localize("filter.all")}</span>
                </label>
                ${this.cameraOptions.map(
                  ({ entityId, label }) =>
                    html`<label class="chip">
                      <input
                        type="checkbox"
                        .checked=${!this.hiddenCameras?.has(entityId)}
                        @change=${() => this._changeCameras({ entityId })}
                      />
                      <span>${label}</span>
                    </label>`,
                )}
              </div>
            </fieldset>`
          : nothing
      }
      ${this._renderRadioGroup(
        "classification",
        this.localize("filter.activity_type"),
        [
          ["all", this.localize("filter.all")],
          ["alert", this.localize("filter.alerts")],
          ["detection", this.localize("filter.detections")],
        ],
        this._state.classification,
        (value) =>
          this.filterContext?.setClassification(
            this._activeEntityId ?? "",
            value as ActivityClassificationFilter,
          ),
      )}
      ${this._renderMultiSelect(
        this.localize("filter.objects_labels"),
        labels,
        this._state.labels,
        () => this._withEntity((context, id) => context.clearLabels(id)),
        (value) =>
          this._withEntity((context, id) => context.toggleLabel(id, value)),
      )}
      ${this._renderRadioGroup(
        "review-status",
        this.localize("filter.review_status"),
        [
          ["all", this.localize("filter.all")],
          ["reviewed", this.localize("filter.reviewed")],
          ["unreviewed", this.localize("filter.unreviewed")],
        ],
        this._state.reviewStatus,
        (value) =>
          this.filterContext?.setReviewStatus(
            this._activeEntityId ?? "",
            value as ActivityReviewStatusFilter,
          ),
      )}
      ${this._renderMultiSelect(
        this.localize("filter.zones"),
        zones,
        this._state.zones,
        () => this._withEntity((context, id) => context.clearZones(id)),
        (value) =>
          this._withEntity((context, id) => context.toggleZone(id, value)),
      )}
      <footer class="footer">
        <button
          class="reset"
          type="button"
          ?disabled=${!this._hasFilters()}
          @click=${this._reset}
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

  private _renderRadioGroup(
    name: string,
    legend: string,
    options: readonly (readonly [string, string])[],
    selected: string,
    select: (value: string) => void,
  ) {
    return html`<fieldset>
      <legend>${legend}</legend>
      <div class="options">
        ${options.map(
          ([value, label]) =>
            html`<label class="chip">
              <input
                type="radio"
                name=${name}
                value=${value}
                .checked=${selected === value}
                @change=${() => select(value)}
              />
              <span>${label}</span>
            </label>`,
        )}
      </div>
    </fieldset>`;
  }

  private _renderMultiSelect(
    legend: string,
    options: readonly string[],
    selected: readonly string[],
    clear: () => void,
    toggle: (value: string) => void,
  ) {
    return html`<fieldset>
      <legend>${legend}</legend>
      <div class="options">
        <label class="chip">
          <input
            type="checkbox"
            .checked=${selected.length === 0}
            @change=${clear}
          />
          <span>${this.localize("filter.all")}</span>
        </label>
        ${options.map(
          (value) =>
            html`<label class="chip">
              <input
                type="checkbox"
                .checked=${selected.includes(value)}
                @change=${() => toggle(value)}
              />
              <span>${value}</span>
            </label>`,
        )}
      </div>
    </fieldset>`;
  }

  private readonly _toggle = (): void => {
    if (this._open) this._requestClose(false);
    else {
      this._open = true;
      this.onOpen?.();
    }
  };

  private readonly _reset = (): void => {
    this._withEntity((context, id) => context.resetFilters(id));
    if (this.hiddenCameras?.size) this._changeCameras({ showAll: true });
  };

  private _hasFilters(): boolean {
    return hasActivityFilters(this._state) || !!this.hiddenCameras?.size;
  }

  private _changeCameras(detail: ActivityFilterCamerasChangeDetail): void {
    this.dispatchEvent(
      new CustomEvent<ActivityFilterCamerasChangeDetail>(
        ACTIVITY_FILTER_CAMERAS_CHANGE_EVENT,
        { bubbles: true, composed: true, detail },
      ),
    );
  }

  private _withEntity(
    action: (context: ActivityFilterContext, entityId: string) => void,
  ): void {
    if (!this.filterContext || !this._activeEntityId) return;
    action(this.filterContext, this._activeEntityId);
  }

  private _syncSelection(): void {
    const selection = this.cameraSelection;
    if (
      selection === this._subscribedSelection &&
      this.targetModuleId === this._subscribedTarget &&
      this.filterScopeId === this._subscribedScope &&
      this.filterContext === this._subscribedContext
    ) {
      return;
    }
    this._unsubscribeFilter?.();
    this._unsubscribeSelection?.();
    this._subscribedSelection = selection;
    this._subscribedTarget = this.targetModuleId;
    this._subscribedScope = this.filterScopeId;
    this._subscribedContext = this.filterContext;
    this._activeEntityId = undefined;
    this._state = EMPTY_STATE;
    if (this.filterScopeId) {
      this._cameraChanged(this.filterScopeId);
    } else if (selection && this.targetModuleId) {
      this._unsubscribeSelection = selection.subscribe(
        this.targetModuleId,
        ({ activeEntityId, settled }) => {
          if (settled !== false) this._cameraChanged(activeEntityId);
        },
      );
    }
  }

  private _cameraChanged(entityId: string | undefined): void {
    if (entityId === this._activeEntityId) return;
    this._unsubscribeFilter?.();
    this._activeEntityId = entityId;
    this._state = EMPTY_STATE;
    if (entityId && this.filterContext) {
      this._unsubscribeFilter = this.filterContext.subscribe(
        entityId,
        (state) => {
          this._state = state;
        },
      );
    }
    this.requestUpdate();
  }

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

  static styles = [
    controlTooltipStyles,
    ...activityFilterStyles,
    bottomSheetStyles,
    cardModalStyles,
  ];
}

function sortedValues(
  values: readonly string[],
  locale: HomeAssistantLocale | undefined,
): readonly string[] {
  let collator: Intl.Collator;
  try {
    collator = new Intl.Collator(locale?.language, {
      sensitivity: "base",
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    collator = new Intl.Collator("en", { sensitivity: "base" });
  }
  return [...new Set(values)].sort(collator.compare);
}

if (!customElements.get(ACTIVITY_FILTER_TAG)) {
  customElements.define(ACTIVITY_FILTER_TAG, ActivityFilter);
}

declare global {
  interface HTMLElementTagNameMap {
    [ACTIVITY_FILTER_TAG]: ActivityFilter;
  }
}
