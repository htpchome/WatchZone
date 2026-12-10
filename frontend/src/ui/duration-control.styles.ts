import { css } from "lit";

export const durationControlStyles = css`
  :host {
    display: grid;
    gap: 1rem;
  }
  .timer-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-block-size: 2.75rem;
  }

  .timer-switch {
    position: relative;
    display: block;
    box-sizing: border-box;
    inline-size: 2.75rem;
    block-size: 1.5rem;
    margin: 0;
    appearance: none;
    background: var(--wzc-color-surface-secondary);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-pill);
    cursor: pointer;
  }

  .timer-switch input {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .timer-knob {
    position: absolute;
    inset-block-start: 0.1875rem;
    inset-inline-start: 0.1875rem;
    inline-size: 1rem;
    block-size: 1rem;
    background: var(--wzc-color-text-2);
    border-radius: 50%;
  }

  .timer-switch.enabled {
    background: var(--wzc-color-primary);
    border-color: var(--wzc-color-primary);
  }

  .timer-switch.enabled .timer-knob {
    inset-inline-start: calc(100% - 1.1875rem);
    background: var(--wzc-color-text-reversed);
  }

  .timer-switch:focus-within {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  label {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }
`;
