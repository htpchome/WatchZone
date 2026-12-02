import { css } from "lit";

export const cameraLiveControlsStyles = css`
  :host {
    display: block;
    inline-size: 100%;
    block-size: var(--wzc-video-control-bar-height);
    pointer-events: none;
  }

  wzc-video-control-bar {
    pointer-events: auto;
  }

  .control {
    appearance: none;
    box-sizing: border-box;
    display: grid;
    place-items: center;
    min-inline-size: 0;
    min-block-size: 0;
    margin: 0;
    padding: 0;
    color: var(--wzc-video-control-bar-color);
    background: transparent;
    border: 0;
    border-inline-start: 1px solid var(--wzc-video-control-bar-divider-color);
    border-radius: 0;
    font: inherit;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .control:last-of-type {
    border-inline-end: 1px solid var(--wzc-video-control-bar-divider-color);
  }

  .control svg {
    display: block;
    inline-size: var(--wzc-video-control-icon-size);
    block-size: var(--wzc-video-control-icon-size);
    fill: currentcolor;
    pointer-events: none;
  }

  .control:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .talk {
    position: relative;
    overflow: visible;
  }

  .talk-primary {
    position: absolute;
    inset-block-end: 8px;
    inset-inline-start: 50%;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    inline-size: var(--wzc-video-control-talk-size);
    block-size: var(--wzc-video-control-talk-size);
    color: var(--wzc-video-control-bar-color);
    background: var(--wzc-video-control-talk-background);
    border: 1px solid var(--wzc-video-control-talk-border-color);
    border-radius: 50%;
    transform: translateX(-50%);
    pointer-events: none;
  }

  .talk-primary svg {
    inline-size: var(--wzc-video-control-talk-icon-size);
    block-size: var(--wzc-video-control-talk-icon-size);
  }

  .talk-handle {
    position: absolute;
    inset-block-end: 0;
    inset-inline-start: 50%;
    display: block;
    inline-size: var(--wzc-video-control-handle-size);
    block-size: var(--wzc-video-control-handle-size);
    transform: translateX(-50%);
    pointer-events: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .control:hover {
      background: var(--wzc-video-control-hover-background);
    }
  }

  .control:active {
    background: var(--wzc-video-control-active-background);
  }
`;
