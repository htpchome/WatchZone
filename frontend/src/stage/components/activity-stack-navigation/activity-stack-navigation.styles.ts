import { css } from "lit";
import { tabStyles } from "../../../ui/tab.styles";

import { roundButtonStyles } from "../../../ui/controls/overlay-control.styles";

export const activityStackNavigationStyles = [
  ...roundButtonStyles,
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

    .stage-stack-button {
      --wzc-overlay-control-min-size: var(--wzc-stage-stack-button-size);
      --wzc-round-button-size: var(--wzc-stage-stack-button-size);
      --wzc-round-button-icon-size: var(--wzc-stage-stack-icon-size);
      --wzc-round-button-color: var(--wzc-stage-stack-button-color);
      --wzc-round-button-background: var(--wzc-stage-stack-button-background);
      --wzc-round-button-border-color: transparent;
      --wzc-round-button-hover-background: var(
        --wzc-stage-stack-button-background
      );
      outline: none;
    }

    .stage-stack-button:first-child {
      margin-inline-start: var(--wzc-stage-stack-navigation-padding);
    }

    .stage-stack-button.active,
    .stage-stack-button:active:not(.active) {
      --wzc-round-button-background: var(
        --wzc-stage-stack-button-active-background
      );
      --wzc-round-button-color: var(--wzc-stage-stack-button-active-color);
    }

    .stage-stack-button.active {
      --wzc-round-button-hover-background: var(
        --wzc-stage-stack-button-active-background
      );
      color: var(--wzc-stage-stack-button-active-color);
      opacity: 1;
    }

    .stage-stack-button.active > svg,
    .stage-stack-button.active > svg path {
      color: var(--wzc-stage-stack-button-active-color);
      fill: currentcolor;
      opacity: 1;
    }

    .stage-stack-button:focus-visible:not(.active),
    .stage-stack-button.hovered:not(.active, :disabled) {
      color: var(--wzc-stage-stack-button-hover-color);
    }
  `,
];
