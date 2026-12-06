import { css } from "lit";

import { activityNavigationSpacingStyles } from "../../../ui/tab.styles";

export const ptzPanelStyles = css`
  ${activityNavigationSpacingStyles}
  :host {
    display: none;
    box-sizing: border-box;
    inline-size: 100%;
    block-size: 100%;
    min-block-size: var(--wzc-ptz-panel-module-min-block-size);
    background: transparent;
  }

  :host([available][open]) {
    display: grid;
    grid-template-rows: var(--wzc-media-day-header-block-size) minmax(0, 1fr);
  }

  .header {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    min-inline-size: 0;
    block-size: var(--wzc-media-day-header-block-size);
    color: var(--wzc-media-day-header-color);
    background: var(--wzc-media-day-header-background);
    font-family: var(--wzc-font-family);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    line-height: var(--wzc-line-height-condensed);
  }

  slot[name="content"] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    min-block-size: 0;
    overflow: hidden;
    background: var(--wzc-ptz-panel-module-background);
    border-radius: var(--wzc-ptz-panel-module-radius);
  }

  ::slotted(*) {
    inline-size: 100%;
    block-size: 100%;
  }
`;
