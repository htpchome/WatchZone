import { css } from "lit";

import { responsiveWidths } from "../../../styles/responsive-widths";

export const cameraLiveControlsStyles = css`
  :host {
    position: absolute;
    z-index: 4;
    inset-inline: 0;
    inset-block-end: 0;
    display: block;
    inline-size: 100%;
    container-name: camera-live-controls;
    container-type: inline-size;
    pointer-events: none;
  }

  .region {
    display: flex;
    align-items: end;
    gap: var(--wzc-video-control-gap);
    min-inline-size: 0;
    block-size: var(--wzc-video-control-size);
    pointer-events: auto;
  }

  .center {
    position: relative;
    justify-content: center;
    inline-size: max-content;
    min-inline-size: var(--wzc-video-control-center-min);
    overflow: visible;
  }

  .stage-resize-handle {
    position: absolute;
    z-index: 3;
    inset-inline-start: 50%;
    inset-block-end: -1px;
    translate: -50% 0;
    display: grid;
    place-items: end center;
    inline-size: var(--wzc-video-control-center-min);
    block-size: 16px;
    margin: 0;
    padding: 0;
    color: var(--wzc-video-control-bar-color);
    background: transparent;
    border: 0;
    cursor: ns-resize;
    touch-action: none;
    -webkit-tap-highlight-color: transparent;
  }

  .stage-resize-handle svg {
    inline-size: 16px;
    block-size: 16px;
    pointer-events: none;
  }

  .stage-resize-handle:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  slot {
    display: contents;
  }

  slot[name="controls-center"]::slotted(*) {
    --wzc-camera-control-size: var(--wzc-video-control-size);
    --wzc-two-way-talk-control-size: var(--wzc-video-control-size);
    --wzc-two-way-talk-center-width: var(--wzc-video-control-center-min);
    --wzc-two-way-talk-center-button-size: var(
      --wzc-video-control-center-button-size
    );
  }

  slot[name="controls-leading"]::slotted(*),
  slot[name="controls-trailing"]::slotted(*) {
    --wzc-camera-control-size: var(--wzc-video-control-size);
    --wzc-camera-control-icon-size: var(--wzc-video-control-icon-size);
    --wzc-overlay-control-min-size: var(--wzc-video-control-size);
  }

  .control,
  .panel-button {
    appearance: none;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    inline-size: var(--wzc-video-control-size);
    block-size: var(--wzc-video-control-size);
    min-inline-size: var(--wzc-video-control-size);
    min-block-size: var(--wzc-video-control-size);
    margin: 0;
    padding: 0;
    color: var(--wzc-video-control-bar-color);
    background: transparent;
    border: 0;
    border-inline: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: 0;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .control svg,
  .panel-button svg {
    display: block;
    inline-size: var(--wzc-video-control-icon-size);
    block-size: var(--wzc-video-control-icon-size);
    pointer-events: none;
  }

  .control:focus-visible,
  .panel-button:focus-visible,
  .volume:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .control:disabled,
  .panel-button:disabled {
    cursor: default;
    opacity: var(--wzc-control-disabled-opacity);
  }

  .audio,
  .more {
    position: relative;
    display: grid;
    place-items: center;
    block-size: var(--wzc-video-control-size);
  }

  .volume-panel,
  .more-panel {
    position: absolute;
    z-index: 2;
    inset-inline-start: 50%;
    inset-block-end: calc(100% - 1px);
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    box-sizing: border-box;
    inline-size: var(--wzc-video-control-size);
    color: var(--wzc-video-control-bar-color);
    background: var(--wzc-video-control-bar-background);
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-block-end: 0;
    border-radius: var(--wzc-radius-small) var(--wzc-radius-small) 0 0;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .volume-panel {
    block-size: 132px;
    justify-content: center;
  }

  .audio.expanded .volume-panel,
  .more.expanded .more-panel {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  .volume {
    appearance: none;
    inline-size: 108px;
    block-size: var(--wzc-video-control-size);
    margin: 0;
    padding: 0;
    background: transparent;
    cursor: pointer;
    touch-action: none;
    transform: rotate(-90deg);
  }

  .volume::-webkit-slider-runnable-track {
    block-size: 6px;
    background: linear-gradient(
      to right,
      var(--wzc-video-control-accent) 0%,
      var(--wzc-video-control-accent) var(--wzc-live-volume-progress),
      var(--wzc-video-control-track) var(--wzc-live-volume-progress),
      var(--wzc-video-control-track) 100%
    );
    border-radius: var(--wzc-radius-pill);
  }

  .volume::-webkit-slider-thumb {
    appearance: none;
    inline-size: 0;
    block-size: 0;
  }

  .volume::-moz-range-track {
    block-size: 6px;
    background: var(--wzc-video-control-track);
    border: 0;
    border-radius: var(--wzc-radius-pill);
  }

  .volume::-moz-range-progress {
    block-size: 6px;
    background: var(--wzc-video-control-accent);
    border-radius: var(--wzc-radius-pill);
  }

  .volume::-moz-range-thumb {
    inline-size: 0;
    block-size: 0;
    border: 0;
  }

  .more-panel .panel-button {
    border-inline: 0;
    border-block-end: 1px solid var(--wzc-media-overlay-border-color);
  }

  .more-panel .panel-button:last-child {
    border-block-end: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    .control:hover:not(:disabled),
    .panel-button:hover:not(:disabled) {
      background: var(--wzc-video-control-hover-background);
    }

    .audio:hover .volume-panel,
    .audio:focus-within .volume-panel {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
    }
  }

  @media (hover: none), (pointer: coarse) {
    .control:hover,
    .control:active,
    .panel-button:hover,
    .panel-button:active {
      background: transparent;
    }
  }

  .compact-only {
    display: none;
  }

  @container camera-live-controls (max-width: ${responsiveWidths.narrow}) {
    .wide-only {
      display: none;
    }

    .compact-only {
      display: grid;
    }
  }
`;
