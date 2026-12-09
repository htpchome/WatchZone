import { css } from "lit";

export const lightControlsStyles = css`
  :host {
    display: block;
    position: relative;
    z-index: 4;
    inline-size: max-content;
    pointer-events: none;
    --wzc-toolbar-icon-button-color: var(--wzc-stage-stack-button-color);
    --wzc-toolbar-icon-button-active-color: var(
      --wzc-stage-stack-button-hover-color
    );
    --wzc-toolbar-icon-button-size: var(--wzc-stage-stack-button-size);
    --wzc-toolbar-icon-button-icon-size: var(--wzc-stage-stack-icon-size);
  }

  .light-layer {
    position: relative;
    pointer-events: none;
  }
  .light-launcher {
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }
  .light-launcher.visible {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  .light-trigger ha-icon {
    display: block;
    inline-size: var(--wzc-toolbar-icon-button-icon-size);
    block-size: var(--wzc-toolbar-icon-button-icon-size);
    --mdc-icon-size: 100%;
    pointer-events: none;
  }

  @media (hover: hover) and (pointer: fine) {
    .light-trigger.wzc-toolbar-icon-button:hover:not(:disabled) {
      color: var(--wzc-toolbar-icon-button-active-color);
    }
  }

  .light-trigger.round-button {
    --wzc-round-button-size: 30px;
    --wzc-overlay-control-min-size: 30px;
    --wzc-round-button-icon-size: 20px;
    --wzc-round-button-color: var(--wzc-media-overlay-color);
    --wzc-round-button-background: var(--wzc-media-overlay-background);
    --wzc-round-button-border-color: var(--wzc-media-overlay-border-color);
    --wzc-round-button-hover-background: var(
      --wzc-neutral-control-hover-background
    );
  }

  .light-trigger.round-button > ha-icon {
    inline-size: var(--wzc-round-button-icon-size);
    block-size: var(--wzc-round-button-icon-size);
  }

  .light-trigger.round-button.active {
    background: var(--wzc-neutral-control-hover-background);
  }

  :host([presentation="metadata"]) .light-trigger {
    inline-size: 36px;
    block-size: 36px;
  }

  .light-panel {
    display: flex;
    flex-direction: column;
    position: fixed;
    inset: auto;
    margin: 0;
    box-sizing: border-box;
    inline-size: min(
      calc(var(--wzc-light-count) * 12rem + 2rem),
      calc(100vw - 2rem)
    );
    max-block-size: calc(100dvh - 2rem);
    overflow: hidden;
    padding: 0.75rem;
    color: var(--wzc-light-panel-color);
    backdrop-filter: var(--wzc-light-panel-backdrop-filter);
    background: var(--wzc-light-panel-background);
    border: 1px solid var(--wzc-light-panel-border-color);
    border-radius: var(--wzc-light-panel-radius);
    box-shadow: var(--wzc-light-panel-shadow);
    pointer-events: auto;
  }

  .light-panel[popover]:not(:popover-open) {
    display: none;
  }
  .light-panel.wzc-phone-bottom-sheet {
    --wzc-bottom-sheet-edge-padding: 0.75rem;
    --wzc-bottom-sheet-radius: var(--wzc-light-panel-radius);
  }
  .sheet-heading {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 2.75rem;
    flex: none;
  }
  .sheet-heading h3 {
    font-size: 1rem;
    font-weight: var(--wzc-font-weight-semibold);
    margin: 0;
    overflow-wrap: anywhere;
  }
  .sheet-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    color: inherit;
    padding: 0;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .sheet-close svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
  }
  .sheet-close:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .light-grid {
    display: grid;
    grid-template-columns: repeat(var(--wzc-light-count), minmax(0, 1fr));
    align-items: stretch;
    gap: 1rem;
    min-block-size: 0;
    overflow-y: auto;
    padding-block: 0.5rem;
  }
  .light-control {
    display: grid;
    grid-template-rows: minmax(2.5rem, 1fr) auto auto;
    justify-items: center;
    gap: 0.5rem;
    min-inline-size: 0;
  }
  .light-name {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    align-self: start;
    max-inline-size: 100%;
    margin: 0;
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .light-name ha-icon {
    flex: none;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    --mdc-icon-size: 1.25rem;
  }
  .light-name span {
    min-inline-size: 0;
  }
  ha-control-slider {
    inline-size: var(--wzc-light-slider-thickness);
    block-size: var(--wzc-light-slider-block-size);
    min-block-size: var(--wzc-light-slider-block-size);
    --control-slider-background: var(--wzc-light-slider-background);
    --control-slider-background-opacity: 1;
    --control-slider-border-radius: var(--wzc-radius-large);
    --control-slider-color: var(--wzc-light-fill-color);
    --control-slider-thickness: var(--wzc-light-slider-thickness);
    --control-slider-tooltip-font-size: var(--wzc-font-size-small);
  }
  ha-control-slider:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  .power-button {
    --wzc-round-button-size: 2.75rem;
    --wzc-overlay-control-min-size: 2.75rem;
    --wzc-round-button-icon-size: 1.5rem;
    --wzc-round-button-color: var(--wzc-capability-control-color);
    --wzc-round-button-background: var(--wzc-capability-control-background);
    --wzc-round-button-border-color: var(--wzc-capability-control-border-color);
    --wzc-round-button-hover-background: var(
      --wzc-capability-control-hover-background
    );
  }
  .power-button.on {
    color: var(--wzc-light-power-active-color);
  }
  .horizontal .light-control {
    grid-template-columns: minmax(0, 1fr) 2.75rem;
    grid-template-rows: auto auto;
    align-items: center;
    column-gap: 0.75rem;
  }
  .horizontal .light-name {
    grid-column: 1 / -1;
  }
  .horizontal ha-control-slider {
    grid-column: 1;
    grid-row: 2;
    inline-size: 100%;
    block-size: var(--wzc-light-slider-thickness);
    min-block-size: var(--wzc-light-slider-thickness);
  }
  .horizontal .power-button {
    grid-column: 2;
    grid-row: 2;
  }
  .light-toast[mode="overlay"] {
    inset-inline-start: 50%;
    inset-inline-end: auto;
    inset-block-end: calc(100% + var(--wzc-control-dock-gap));
    inline-size: min(22rem, calc(100vw - 2rem));
    transform: translateX(-50%);
  }
`;
