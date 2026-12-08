import { css } from "lit";

import { cameraActivityControlVisibilityStyles } from "./camera-activity-control.styles";
import { mediaOverlayButtonStyles } from "../../ui/media-overlay/button.styles";
import { toolbarIconButtonStyles } from "../../ui/controls/toolbar-icon-button.styles";

export const activityTakeoverToggleStyles = [
  toolbarIconButtonStyles,
  mediaOverlayButtonStyles,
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
    .overlay-toggle {
      display: grid;
      place-items: center;
      inline-size: var(--wzc-control-size);
      padding: 0;
      box-shadow: var(--wzc-media-overlay-shadow);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }

    .overlay-toggle.visible {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
    }

    .overlay-toggle.active {
      background: var(--wzc-media-overlay-hover-background);
    }

    .overlay-toggle.active.dimmed {
      opacity: var(--wzc-media-overlay-dimmed-opacity);
    }

    .overlay-toggle.visible:disabled {
      cursor: not-allowed;
      opacity: var(--wzc-control-disabled-opacity);
    }
  `,
  cameraActivityControlVisibilityStyles,
];
