import { html, LitElement, nothing, type PropertyValues } from "lit";

import { ACTIVITY_FILTER_COMPONENT_TAG } from "../../../core/constants";
import type { HomeAssistantLocale } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import "../../activity";
import type { ActivityFilterContext } from "../../activity";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { ExportFilterContext } from "../../export-filter-context";
import type {
  ModuleStackNavigationContext,
  ModuleStackNavigationState,
} from "../../module-stack-navigation-context";

const EMPTY_STATE: ModuleStackNavigationState = { items: [] };
let exportFilterDefinition: Promise<unknown> | undefined;

/** Active-module-aware filter component for an activity toolbar. */
export class ActivityFilterControlComponent extends LitElement {
  public static properties = {
    activityFilter: { attribute: false },
    cameraSelection: { attribute: false },
    exportFilter: { attribute: false },
    locale: { attribute: false },
    localize: { attribute: false },
    presentation: { attribute: false },
    navigationContext: { attribute: false },
    targetStackId: { attribute: false },
  };

  public activityFilter?: ActivityFilterContext;
  public cameraSelection?: CameraSelectionContext;
  public exportFilter?: ExportFilterContext;
  public locale?: HomeAssistantLocale;
  public localize: LocalizeFunction = englishLocalize;
  public navigationContext?: ModuleStackNavigationContext;
  public targetStackId = "";
  public presentation: "popover" | "card-modal" = "popover";

  private _state = EMPTY_STATE;
  private _unsubscribe?: () => void;

  public connectedCallback(): void {
    super.connectedCallback();
    this._subscribe();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("navigationContext") || changed.has("targetStackId")) {
      this._subscribe();
    }
  }

  protected render() {
    const active = this._state.items.find(
      ({ id }) => id === this._state.activeId,
    );
    const accessories = active?.accessories;
    if (!active || !accessories || accessories.filter === "none")
      return nothing;
    if (accessories.filter === "exports") {
      exportFilterDefinition ??= import("../../export-filter");
      return html`<wzc-export-filter
        .presentation=${this.presentation}
        .disabled=${this._state.accessoriesDisabled === true}
        .filterContext=${this.exportFilter}
        .localize=${this.localize}
        .scopeId=${active.id}
      ></wzc-export-filter>`;
    }
    return html`<wzc-activity-filter
      .presentation=${this.presentation}
      .cameraSelection=${this.cameraSelection}
      .disabled=${
        this._state.accessoriesDisabled === true ||
        accessories.filter === "disabled"
      }
      .filterContext=${this.activityFilter}
      .locale=${this.locale}
      .localize=${this.localize}
      .targetModuleId=${accessories.targetModuleId ?? ""}
    ></wzc-activity-filter>`;
  }

  private _subscribe(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._state = EMPTY_STATE;
    if (!this.navigationContext || !this.targetStackId) return;
    this._unsubscribe = this.navigationContext.subscribe(
      this.targetStackId,
      (state) => {
        this._state = state;
        this.requestUpdate();
      },
    );
  }
}

if (!customElements.get(ACTIVITY_FILTER_COMPONENT_TAG)) {
  customElements.define(
    ACTIVITY_FILTER_COMPONENT_TAG,
    ActivityFilterControlComponent,
  );
}

declare global {
  interface HTMLElementTagNameMap {
    [ACTIVITY_FILTER_COMPONENT_TAG]: ActivityFilterControlComponent;
  }
}
