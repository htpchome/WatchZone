import { css } from "lit";

export const recordingNavigationStyles = css`
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
  }
  nav {
    display: grid;
    grid-template-columns: 2.75rem minmax(0, 1fr) 2.75rem;
    align-items: center;
  }
  .views {
    display: grid;
    grid-template-columns: repeat(4, minmax(2.75rem, auto));
    min-inline-size: 0;
    overflow-x: auto;
  }
  button {
    appearance: none;
    display: grid;
    place-items: center;
    min-block-size: 2.75rem;
    min-inline-size: 0;
    padding: 0.125rem;
    border: 0;
    border-block-end: 2px solid transparent;
    background: transparent;
    color: var(--wzc-color-text-2);
    font: inherit;
    font-size: var(--wzc-font-size-small);
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  button[aria-selected="true"] {
    color: var(--wzc-color-primary);
    border-block-end-color: var(--wzc-color-primary);
  }
  .day {
    inline-size: 2.75rem;
    block-size: 2.75rem;
    border-radius: var(--wzc-radius-button);
  }
  svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
  }
  button:disabled {
    opacity: var(--wzc-opacity-disabled);
    cursor: default;
  }
  button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    button:not(:disabled):hover {
      background: var(--wzc-color-fill-primary);
    }
  }
  button:not(:disabled):active {
    background: var(--wzc-color-fill-primary);
  }
  .date {
    min-block-size: 1.5rem;
    padding: 0.125rem 0.5rem;
    box-sizing: border-box;
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    text-align: center;
  }
`;
