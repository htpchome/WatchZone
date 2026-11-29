import { html, LitElement } from "lit";

import { ACTIVITY_ACTIONS_TAG } from "../../../core/constants";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../../core/localization";
import "../../activity";
import type { CameraSelectionContext } from "../../camera-selection-context";
import { activityActionsStyles } from "./activity-actions.styles";

/** Portable camera slideshow and takeover actions for an activity toolbar. */
export class ActivityActionsComponent extends LitElement {
  public static properties = {
    cameraSelection: { attribute: false },
    hideSlideshow: { attribute: false, type: Boolean },
    localize: { attribute: false },
    targetModuleId: { attribute: false },
  };

  public cameraSelection?: CameraSelectionContext;
  public hideSlideshow = false;
  public localize: LocalizeFunction = englishLocalize;
  public targetModuleId = "";

  protected render() {
    return html`${
        this.hideSlideshow
          ? undefined
          : html`<wzc-activity-slideshow-toggle
              .cameraSelection=${this.cameraSelection}
              .localize=${this.localize}
              .targetModuleId=${this.targetModuleId}
            ></wzc-activity-slideshow-toggle>`
      }
      <wzc-activity-takeover-toggle
        .cameraSelection=${this.cameraSelection}
        .localize=${this.localize}
        .targetModuleId=${this.targetModuleId}
      ></wzc-activity-takeover-toggle>`;
  }

  static styles = activityActionsStyles;
}

if (!customElements.get(ACTIVITY_ACTIONS_TAG)) {
  customElements.define(ACTIVITY_ACTIONS_TAG, ActivityActionsComponent);
}

declare global {
  interface HTMLElementTagNameMap {
    [ACTIVITY_ACTIONS_TAG]: ActivityActionsComponent;
  }
}
