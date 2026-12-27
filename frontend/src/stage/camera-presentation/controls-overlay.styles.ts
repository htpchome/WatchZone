import { css } from "lit";

import { mediaOverlayControlSizingStyles } from "../../ui/controls/overlay-control.styles";

export const cameraControlsStyles = css`
  ${mediaOverlayControlSizingStyles}

  .video-expand {
    position: absolute;
    inset: auto auto 8px 8px;
    display: grid;
    place-items: center;
    inline-size: var(--wzc-control-size);
    block-size: var(--wzc-control-size);
    z-index: 1;
    appearance: none;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--wzc-media-overlay-outline-icon-color);
    cursor: pointer;
    pointer-events: auto;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .video-expand[hidden] {
    display: none;
  }

  .video-expand[data-expanded="true"] {
    bottom: calc(8px + var(--wzc-safe-area-inset-bottom, 0px));
    left: calc(8px + var(--wzc-safe-area-inset-left, 0px));
  }

  .video-expand svg {
    inline-size: var(--wzc-control-icon-size);
    block-size: var(--wzc-control-icon-size);
    fill: currentColor;
    stroke: var(--wzc-media-overlay-outline-icon-stroke);
    stroke-width: 0.75;
    paint-order: stroke fill;
  }

  .video-expand-bars {
    fill: currentColor;
  }

  .video-expand:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }

  :host {
    position: relative;
    display: grid;
    place-items: center;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
    container-type: size;
  }

  wzc-media-controls {
    display: grid;
    align-items: center;
    justify-items: var(--wzc-media-controls-inline-alignment);
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;

    --wzc-media-controls-inline-alignment: start;
  }
`;
