import { html, LitElement, nothing, type PropertyValues } from "lit";

import { ACTIVITY_CALENDAR_COMPONENT_TAG } from "../../../core/constants";
import type { HomeAssistantLocale } from "../../../core/home-assistant";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import "../../activity";
import type { CameraSelectionContext } from "../../camera-selection-context";
import type { MediaDateContext } from "../../media-date-context";
import type {
  ModuleStackNavigationContext,
  ModuleStackNavigationState,
} from "../../module-stack-navigation-context";
import type { PtzPresentationContext } from "../../ptz-presentation-context";

const EMPTY_STATE: ModuleStackNavigationState = { items: [] };

/** Active-module-aware calendar component for an activity toolbar. */
export class ActivityCalendarControlComponent extends LitElement {
  public static properties = {
    cameraSelection: { attribute: false },
    dateContext: { attribute: false },
    locale: { attribute: false },
    localize: { attribute: false },
    navigationContext: { attribute: false },
    presentationContext: { attribute: false },
    targetStackId: { attribute: false },
  };

  public cameraSelection?: CameraSelectionContext;
  public dateContext?: MediaDateContext;
  public locale?: HomeAssistantLocale;
  public localize: LocalizeFunction = englishLocalize;
  public navigationContext?: ModuleStackNavigationContext;
  public presentationContext?: PtzPresentationContext;
  public targetStackId = "";

  private _presentationOpen = false;
  private _state = EMPTY_STATE;
  private _unsubscribePresentation?: () => void;
  private _unsubscribe?: () => void;

  public connectedCallback(): void {
    super.connectedCallback();
    this._subscribe();
    this._subscribePresentation();
  }

  public disconnectedCallback(): void {
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._unsubscribePresentation?.();
    this._unsubscribePresentation = undefined;
    super.disconnectedCallback();
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("navigationContext") || changed.has("targetStackId")) {
      this._subscribe();
    }
    if (changed.has("presentationContext")) this._subscribePresentation();
  }

  protected render() {
    const active = this._state.items.find(
      ({ id }) => id === this._state.activeId,
    );
    const accessories = active?.accessories;
    if (!accessories) return nothing;
    return html`<wzc-activity-calendar
      .cameraSelection=${this.cameraSelection}
      .dateContext=${this.dateContext}
      .disabled=${this._presentationOpen || accessories.calendar === "disabled"}
      .disabledLabel=${
        accessories.calendar === "disabled"
          ? this.localize("exports.calendar_unavailable")
          : ""
      }
      .historyDays=${accessories.historyDays ?? 1}
      .localize=${this.localize}
      .locale=${this.locale}
      .mode=${accessories.calendar === "recordings" ? "recordings" : "activity"}
      .targetModuleId=${accessories.targetModuleId ?? ""}
    ></wzc-activity-calendar>`;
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

  private _subscribePresentation(): void {
    this._unsubscribePresentation?.();
    this._unsubscribePresentation = undefined;
    this._presentationOpen = false;
    if (!this.presentationContext) return;
    this._unsubscribePresentation = this.presentationContext.subscribeAnyOpen(
      (open) => {
        this._presentationOpen = open;
        this.requestUpdate();
      },
    );
  }
}

if (!customElements.get(ACTIVITY_CALENDAR_COMPONENT_TAG)) {
  customElements.define(
    ACTIVITY_CALENDAR_COMPONENT_TAG,
    ActivityCalendarControlComponent,
  );
}

declare global {
  interface HTMLElementTagNameMap {
    [ACTIVITY_CALENDAR_COMPONENT_TAG]: ActivityCalendarControlComponent;
  }
}
