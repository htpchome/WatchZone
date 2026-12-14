import { css } from "lit";
export const numberStepperStyles = css`
  :host {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .label {
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-medium);
  }
  .stepper {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    background: var(--wzc-selection-bar-background);
  }
  input,
  button {
    box-sizing: border-box;
    min-block-size: 44px;
    border: 0;
    color: var(--wzc-color-text-1);
    font: inherit;
  }
  input {
    inline-size: 4rem;
    min-inline-size: 0;
    padding: 0.25rem;
    text-align: center;
    background: var(--wzc-color-surface);
    appearance: textfield;
    border-inline: 1px solid var(--wzc-color-border-control);
  }
  input::-webkit-inner-spin-button,
  input::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }
  button {
    inline-size: 44px;
    padding: 0;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  button:disabled {
    color: var(--wzc-color-text-3);
    cursor: default;
  }
  button:active:not(:disabled) {
    background: var(--wzc-neutral-control-hover-background);
  }
  @media (hover: hover) and (pointer: fine) {
    button:hover:not(:disabled) {
      background: var(--wzc-neutral-control-hover-background);
    }
  }
  :is(input, button):focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
`;
