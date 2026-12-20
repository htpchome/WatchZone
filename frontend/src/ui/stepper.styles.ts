import { css } from "lit";

export const stepperStyles = css`
  .stepper {
    display: flex;
    overflow: hidden;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    background: var(--wzc-selection-bar-background);
  }

  .stepper > * {
    box-sizing: border-box;
    min-block-size: 44px;
    border: 0;
    color: var(--wzc-color-text-1);
    font: inherit;
  }

  .stepper > :is(input, select) {
    min-inline-size: 0;
    padding: 0.25rem;
    text-align: center;
    background: var(--wzc-color-surface);
    border-inline: 1px solid var(--wzc-color-border-control);
  }

  .stepper > button {
    flex: none;
    inline-size: 44px;
    padding: 0;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .stepper > button:disabled {
    color: var(--wzc-color-text-3);
    cursor: default;
  }

  .stepper > button:active:not(:disabled) {
    background: var(--wzc-neutral-control-hover-background);
  }

  @media (hover: hover) and (pointer: fine) {
    .stepper > button:hover:not(:disabled) {
      background: var(--wzc-neutral-control-hover-background);
    }
  }

  .stepper > :focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
`;
