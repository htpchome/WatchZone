import { css } from "lit";

export const cameraSwitcherBarStyles = css`
  :host {
    display: block;
    position: relative;
    z-index: 6;
    box-sizing: border-box;
    block-size: var(--wzc-camera-navigation-block-size);
    min-block-size: var(--wzc-camera-navigation-block-size);
    min-inline-size: 0;
    pointer-events: auto;
  }

  .bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) min(52%, 19rem) minmax(0, 1fr);
    align-items: center;
    box-sizing: border-box;
    block-size: 100%;
    padding-inline: var(--wzc-camera-navigation-padding);
    background: var(--wzc-camera-navigation-background);
    color: var(--wzc-camera-navigation-color);
  }

  .bar.rounded {
    border-radius: var(--wzc-radius-card);
  }

  .bar.shadows {
    box-shadow: var(--wzc-camera-navigation-shadow);
  }

  slot[name="center"] {
    display: block;
    grid-area: 1 / 2;
    min-inline-size: 0;
  }

  slot[name="trailing"] {
    display: flex;
    grid-area: 1 / 3;
    justify-content: flex-end;
    min-inline-size: 0;
  }
`;
