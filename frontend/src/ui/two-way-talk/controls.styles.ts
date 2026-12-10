import { css } from "lit";

export const twoWayTalkControlsStyles = css`
  :host {
    box-sizing: border-box;
    display: grid;
    position: relative;
    inline-size: var(--wzc-talk-panel-inline-size);
    block-size: var(--wzc-toolbar-button-size);
    min-block-size: var(--wzc-toolbar-button-size);
    place-items: center;
    pointer-events: none;
  }

  .talk-controls {
    box-sizing: border-box;
    inline-size: 100%;
    block-size: 100%;
    display: grid;
    position: relative;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    justify-items: center;
    align-items: center;
    min-block-size: var(--wzc-toolbar-button-size);
    color: var(--wzc-talk-panel-color);
    background: var(--wzc-talk-panel-background);
    border: 0;
    box-shadow: inset 0 0 0 1px var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-radius-pill);
    overflow: visible;
    pointer-events: auto;
  }

  :host([presentation="toolbar"]) .talk-controls {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    inline-size: calc(2 * var(--wzc-toolbar-button-size));
    block-size: var(--wzc-toolbar-button-size);
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-radius: var(--wzc-radius-large);
  }

  .talk-controls[popover]:not(:popover-open) {
    display: none;
  }

  canvas {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    border-radius: inherit;
    pointer-events: none;
  }

  .talk-button {
    --wzc-round-button-size: var(--wzc-toolbar-button-size);
    --wzc-overlay-control-min-size: var(--wzc-toolbar-button-size);
    --wzc-round-button-icon-size: 60%;
    --wzc-round-button-color: var(--wzc-talk-panel-color);
    --wzc-round-button-background: transparent;
    --wzc-round-button-border-color: transparent;
    --wzc-round-button-hover-background: transparent;
  }

  .center {
    --wzc-round-button-size: var(--wzc-talk-active-button-size);
    --wzc-overlay-control-min-size: var(--wzc-talk-active-button-size);
    --wzc-round-button-color: var(--wzc-color-text-reversed);
    --wzc-round-button-background: var(--wzc-talk-connected-color);
    --wzc-round-button-hover-background: var(--wzc-talk-connected-color);
    --wzc-round-button-border-color: transparent;
    box-shadow: 0 0 0 2px var(--wzc-talk-panel-border-color);
  }

  .center.muted {
    --wzc-round-button-color: var(--wzc-color-on-warning);
    --wzc-round-button-background: var(--wzc-talk-muted-color);
    --wzc-round-button-hover-background: var(--wzc-talk-muted-color);
  }

  :host([presentation="toolbar"]) .center {
    --wzc-round-button-size: var(--wzc-toolbar-button-size);
    --wzc-overlay-control-min-size: var(--wzc-toolbar-button-size);
    pointer-events: auto;
  }

  .talk-controls.wzc-media-overlay-surface {
    background: color-mix(
      in srgb,
      var(--wzc-media-overlay-surface) var(--wzc-talk-panel-opacity),
      transparent
    );
    --wzc-talk-panel-color: var(--wzc-media-overlay-color);
    --wzc-talk-panel-border-color: var(--wzc-media-overlay-border-color);
  }

  .inactive-button {
    --wzc-round-button-color: var(--wzc-capability-control-color);
    --wzc-round-button-background: var(--wzc-capability-control-background);
    --wzc-round-button-border-color: var(--wzc-capability-control-border-color);
    --wzc-round-button-hover-background: var(
      --wzc-capability-control-hover-background
    );
    pointer-events: auto;
  }

  .connecting-spinner {
    position: absolute;
    inset: -0.35rem;
    border: 2px solid
      color-mix(in srgb, var(--wzc-talk-connecting-color) 30%, transparent);
    border-block-start-color: var(--wzc-talk-connecting-color);
    border-radius: 50%;
    pointer-events: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .inactive-button:not(.wzc-media-overlay-surface):hover:not(:disabled) {
      color: var(--wzc-capability-control-hover-color);
    }

    .talk-controls:not(.wzc-media-overlay-surface)
      .talk-button:not(.center):hover:not(:disabled) {
      color: var(--wzc-capability-control-hover-color);
    }

    .center:hover {
      --wzc-round-button-hover-background: var(--wzc-talk-connected-color);
    }

    .center.muted:hover {
      --wzc-round-button-hover-background: var(--wzc-talk-muted-color);
    }
  }

  .inactive-button:not(.wzc-media-overlay-surface):active:not(:disabled) {
    color: var(--wzc-capability-control-active-color);
    background: var(--wzc-capability-control-active-background);
  }
`;
