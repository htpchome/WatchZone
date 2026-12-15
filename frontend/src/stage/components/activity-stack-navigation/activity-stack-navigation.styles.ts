import { css } from "lit";
import { toolbarActivityButtonStyles } from "../../../ui/controls/toolbar-activity-button.styles";
import { tabStyles } from "../../../ui/tab.styles";

import { roundButtonStyles } from "../../../ui/controls/overlay-control.styles";

export const activityStackNavigationStyles = [
  ...roundButtonStyles,
  toolbarActivityButtonStyles,
  tabStyles,
  css`
    :host,
    nav {
      display: flex;
      align-items: center;
      min-inline-size: 0;
    }

    :host {
      box-sizing: border-box;
      inline-size: max-content;
      pointer-events: auto;
    }

    nav {
      gap: var(--wzc-stage-stack-navigation-gap);
      block-size: var(--wzc-stage-stack-button-size);
    }

    :host([presentation="tabs"]) {
      display: block;
      inline-size: 100%;
    }

    wzc-recording-navigation {
      display: block;
      inline-size: 100%;
    }

    .stage-stack-tabs {
      display: flex;
      inline-size: 100%;
      block-size: auto;
      gap: 0;
      overflow-x: auto;
    }

    .stage-stack-tabs > .tab {
      flex: 1 0 0;
      min-inline-size: max-content;
    }

    .stage-stack-button:first-child {
      margin-inline-start: var(--wzc-stage-stack-navigation-padding);
    }
  `,
];
