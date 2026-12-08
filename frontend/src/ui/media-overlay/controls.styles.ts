import { css } from "lit";

export const mediaControlsOverlayStyles = css`
  :host {
    z-index: 2;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    min-block-size: 0;
    align-items: center;
    justify-items: var(--wzc-media-controls-inline-alignment, center);
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;

    --wzc-control-size: var(--wzc-camera-control-size);
    --wzc-control-icon-size: var(--wzc-camera-control-icon-size);
    --wzc-control-gap: var(--wzc-control-dock-gap);
  }

  .control-group {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--wzc-control-gap);
    min-block-size: 0;
    max-block-size: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    pointer-events: none;
  }

  .control-group.visible {
    pointer-events: auto;
  }

  .control-button {
    flex: 0 0 auto;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .control-button.visible {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  :host([viewport-edge]) .control-group {
    margin-inline-end: env(safe-area-inset-right, 0px);
  }
`;
