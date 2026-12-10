import { css } from "lit";

export const durationPickerStyles = css`
  :host {
    --wzc-duration-row-size: max(44px, 2.75rem);
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
  }
  .picker {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 1.5rem minmax(0, 1fr);
    inline-size: min(100%, 16rem);
    margin-inline: auto;
    isolation: isolate;
  }
  .selection {
    position: absolute;
    inset-inline: 0;
    inset-block-start: var(--wzc-duration-row-size);
    block-size: var(--wzc-duration-row-size);
    border-radius: var(--wzc-radius-medium);
    background: var(--wzc-color-surface-secondary);
    pointer-events: none;
    z-index: -1;
  }
  .unit {
    min-inline-size: 0;
    text-align: center;
  }
  .wheel {
    block-size: calc(3 * var(--wzc-duration-row-size));
    overflow: hidden;
    touch-action: none;
    cursor: ns-resize;
    user-select: none;
    -webkit-user-select: none;
  }
  .values {
    display: grid;
    grid-auto-rows: var(--wzc-duration-row-size);
  }
  button,
  input {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    block-size: var(--wzc-duration-row-size);
    margin: 0;
    padding: 0 0.5rem;
    border: 0;
    border-radius: var(--wzc-radius-medium);
    background: transparent;
    text-align: center;
    font: inherit;
    font-variant-numeric: tabular-nums;
    -webkit-tap-highlight-color: transparent;
  }
  button {
    color: var(--wzc-color-text-2);
    font-size: 1rem;
    cursor: ns-resize;
  }
  button:disabled {
    color: var(--wzc-color-text-3);
    cursor: default;
  }
  input {
    color: var(--wzc-color-text-1);
    font-size: 1.5rem;
    font-weight: var(--wzc-font-weight-semibold);
    cursor: text;
    user-select: text;
    -webkit-user-select: text;
  }
  input:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
  button:not(:disabled):active {
    color: var(--wzc-color-primary);
    background: var(--wzc-color-fill-primary);
  }
  @media (hover: hover) and (pointer: fine) {
    button:not(:disabled):hover {
      color: var(--wzc-color-primary);
    }
  }
  .colon {
    align-self: start;
    display: grid;
    place-items: center;
    block-size: var(--wzc-duration-row-size);
    margin-block-start: var(--wzc-duration-row-size);
    color: var(--wzc-color-text-2);
    font-size: 1.5rem;
  }
  label {
    display: block;
    padding-block-start: 0.125rem;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }
  :host([disabled]) .picker {
    opacity: var(--wzc-control-disabled-opacity);
  }
`;
