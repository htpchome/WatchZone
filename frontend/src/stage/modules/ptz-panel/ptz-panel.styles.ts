import { css } from "lit";

export const ptzPanelStyles = css`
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
    contain: size;
  }

  :host([short]) {
    --wzc-ptz-panel-module-min-block-size: 0px;
    --wzc-ptz-panel-module-padding: 0.5rem;
    --wzc-ptz-panel-module-gap: 0.5rem;
    --wzc-ptz-panel-module-control-size: clamp(
      6rem,
      min(80cqi, calc(100cqb - 4.5rem)),
      17rem
    );
    --wzc-ptz-preset-min-inline-size: min(5rem, 100%);
    --wzc-ptz-preset-block-size: 2rem;
    --wzc-ptz-preset-inline-padding: 0.5rem;
    --wzc-ptz-preset-gap: 0.5rem;
  }

  :host([short]) ::slotted(*) {
    container: ptz-panel / size;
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
