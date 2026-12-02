import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

export const videoControlBarStyles = css`
  :host {
    --wzc-video-control-size: 44px;
    --wzc-video-control-gap: 8px;
    --wzc-video-control-center-min: 124px;
    --wzc-video-control-center-button-size: 48px;
    --wzc-video-control-icon-size: 24px;
    display: block;
    box-sizing: border-box;
    inline-size: 100%;
    container-name: video-control-bar;
    container-type: inline-size;
    pointer-events: none;
  }

  .bar {
    display: grid;
    grid-template-columns:
      minmax(0, 1fr) minmax(var(--wzc-video-control-center-min), max-content)
      minmax(0, 1fr);
    align-items: end;
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: var(--wzc-video-control-size);
    padding-inline: 12px;
    color: var(--wzc-video-control-bar-color);
    background: var(--wzc-video-control-bar-background);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  :host([visible]) .bar {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  slot {
    display: grid;
    align-items: end;
    min-inline-size: 0;
    pointer-events: none;
  }

  slot[name="leading"] {
    justify-self: start;
  }

  slot[name="center"] {
    justify-self: center;
    min-inline-size: var(--wzc-video-control-center-min);
  }

  slot[name="trailing"] {
    justify-self: end;
  }

  ::slotted(*) {
    pointer-events: auto;
  }

  @container video-control-bar (max-width: ${responsiveWidths.compact}) {
    .bar {
      --wzc-video-control-size: 36px;
      --wzc-video-control-gap: 6px;
      --wzc-video-control-center-min: 96px;
      --wzc-video-control-center-button-size: 36px;
      --wzc-video-control-icon-size: 21px;
    }
  }
`;
