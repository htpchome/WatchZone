import { css } from "lit";

import { cameraActivityControlVisibilityStyles } from "./camera-activity-control.styles";
import { toolbarIconButtonStyles } from "../../ui/controls/toolbar-icon-button.styles";

export const activitySlideshowToggleStyles = [
  toolbarIconButtonStyles,
  css`
    :host {
      --wzc-toolbar-icon-button-active-color: var(
        --wzc-stage-stack-button-hover-color
      );
      --wzc-toolbar-icon-button-color: var(--wzc-stage-stack-button-color);
      --wzc-toolbar-icon-button-icon-size: var(--wzc-stage-stack-icon-size);
      --wzc-toolbar-icon-button-size: var(--wzc-stage-stack-button-size);
      display: block;
    }
  `,
  cameraActivityControlVisibilityStyles,
];
