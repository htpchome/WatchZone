import { css } from "lit";
import { responsiveWidths } from "../../styles/responsive-widths";

export const mediaControlsOverlayStyles = css`
  :host {
    position: relative;
    z-index: 2;
    display: grid;
    min-block-size: 0;
    align-items: center;
    justify-items: var(--wzc-media-controls-inline-alignment, center);
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
    container: media-tools / size;
    --wzc-control-size: var(--wzc-camera-control-size);
    --wzc-control-icon-size: var(--wzc-camera-control-icon-size);
    --wzc-control-gap: var(--wzc-control-dock-gap);
  }

  .control-group,
  .action-rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--wzc-control-gap);
    min-block-size: 0;
    max-block-size: 100%;
  }

  .control-group {
    pointer-events: none;
    opacity: 0;
    visibility: hidden;
  }

  .action-rail {
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    flex-shrink: 1;
  }

  :host([live]) .action-rail:has([data-control="mute"]) {
    min-block-size: min-content;
  }

  .action-rail[hidden] {
    display: none;
  }

  .control-group.visible {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  .control-button,
  .more-control {
    flex: 0 0 auto;
  }

  :host([live]) .control-group {
    position: absolute;
    inset-block: var(--wzc-camera-overlay-top-row-size)
      var(--wzc-stage-resize-handle-block-size, 0px);
    left: var(--wzc-live-controls-left, auto);
    right: var(
      --wzc-live-controls-right,
      var(--wzc-camera-control-inline-inset)
    );
    inline-size: var(--wzc-control-size);
    justify-content: center;
  }

  .more-control {
    position: relative;
    block-size: var(--wzc-control-size);
  }

  .overflow-actions {
    position: absolute;
    inset-block-start: 0;
    inset-inline-end: calc(100% + var(--wzc-control-gap));
    display: flex;
    gap: var(--wzc-control-gap);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .overflow-actions.visible,
  .volume-panel.visible {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  :host([live]) .overflow-actions {
    inset-inline-end: auto;
    left: var(--wzc-live-controls-overflow-left, auto);
    right: var(
      --wzc-live-controls-overflow-right,
      calc(100% + var(--wzc-control-gap))
    );
    inline-size: max-content;
    max-inline-size: max(
      var(--wzc-control-size),
      calc(
        100cqi - var(--wzc-camera-control-inline-inset) - var(
            --wzc-control-size
          ) -
          2 * var(--wzc-control-gap)
      )
    );
    overflow-x: auto;
    overscroll-behavior-inline: contain;
    scrollbar-width: none;
  }

  .volume-panel {
    touch-action: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    --wzc-volume-panel-height: var(--wzc-media-volume-panel-height, 148px);
    inline-size: var(--wzc-media-volume-panel-width, 42px);
    block-size: var(--wzc-volume-panel-height);
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-media-overlay-background);
    border: 1px solid var(--wzc-media-overlay-border-color);
    box-shadow: var(--wzc-media-overlay-shadow);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .volume-panel[popover]:not(:popover-open) {
    display: none;
  }

  .volume-slider {
    appearance: none;
    writing-mode: vertical-lr;
    direction: rtl;
    width: var(--wzc-media-volume-thumb-size, 24px);
    height: calc(100% - var(--wzc-media-volume-thumb-size, 24px));
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
    touch-action: none;
  }

  .volume-slider:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  .volume-slider:disabled {
    opacity: var(--wzc-control-disabled-opacity, 0.55);
    cursor: not-allowed;
  }

  .volume-slider::-webkit-slider-runnable-track {
    width: var(--wzc-media-volume-track-size, 12px);
    height: 100%;
    border-radius: var(--wzc-radius-pill);
    background: linear-gradient(
      to top,
      var(--wzc-media-volume-accent) var(--wzc-media-volume-progress),
      var(--wzc-media-volume-track) var(--wzc-media-volume-progress)
    );
  }

  .volume-slider::-webkit-slider-thumb {
    appearance: none;
    width: var(--wzc-media-volume-thumb-size, 24px);
    height: var(--wzc-media-volume-thumb-size, 24px);
    transform: translateX(
      calc(
        (
            var(--wzc-media-volume-track-size, 12px) - var(
                --wzc-media-volume-thumb-size,
                24px
              )
          ) /
          2
      )
    );
    background: var(--wzc-media-volume-accent);
    border: 0;
    border-radius: 50%;
  }

  .volume-slider::-moz-range-track {
    width: var(--wzc-media-volume-track-size, 12px);
    height: 100%;
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-media-volume-track);
  }

  .volume-slider::-moz-range-progress {
    width: var(--wzc-media-volume-track-size, 12px);
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-media-volume-accent);
  }

  .volume-slider::-moz-range-thumb {
    width: var(--wzc-media-volume-thumb-size, 24px);
    height: var(--wzc-media-volume-thumb-size, 24px);
    background: var(--wzc-media-volume-accent);
    border: 0;
    border-radius: 50%;
  }

  :host([viewport-edge]:not([live])) .control-group {
    margin-inline-end: env(safe-area-inset-right, 0px);
  }

  :host([live][viewport-edge]) .control-group {
    margin-left: var(--wzc-live-controls-safe-left, 0px);
    margin-right: var(
      --wzc-live-controls-safe-right,
      env(safe-area-inset-right, 0px)
    );
  }

  @container media-tools (max-width: ${responsiveWidths.narrow}) {
    .volume-panel {
      inline-size: var(--wzc-media-volume-panel-width, 36px);
      --wzc-volume-panel-height: var(--wzc-media-volume-panel-height, 127px);
    }
  }
`;
