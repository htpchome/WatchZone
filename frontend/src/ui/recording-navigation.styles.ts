import { css } from "lit";
import { responsiveWidths } from "../styles/responsive-widths";

export const recordingNavigationStyles = css`
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
    container-type: inline-size;
  }
  nav {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
  }
  .views {
    display: grid;
    grid-template-columns: repeat(4, minmax(max-content, 1fr));
    min-inline-size: 0;
    overflow-x: auto;
  }
  .day {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-block-size: 2.75rem;
    min-inline-size: 0;
    padding: 0;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-color-fill-primary);
    color: var(--wzc-color-text-2);
    font: inherit;
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .day:first-child {
    padding-inline-end: 0.75rem;
  }
  .day:last-child {
    flex-direction: row-reverse;
    padding-inline-start: 0.75rem;
  }
  .day-circle {
    background: var(--wzc-round-button-background);
    color: var(--wzc-round-button-color);
    display: grid;
    place-items: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    flex: 0 0 2.75rem;
    border-radius: 50%;
  }
  svg {
    inline-size: 2rem;
    block-size: 2rem;
  }
  .day:disabled {
    opacity: var(--wzc-opacity-disabled);
    cursor: default;
  }
  .day:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .day:not(:disabled):hover {
      background: var(--wzc-color-fill-primary);
      color: var(--wzc-color-primary);
    }
  }
  .day:not(:disabled):active {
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
  @container (max-width: ${responsiveWidths.narrow}) {
    .day-label {
      display: none;
    }
    .day:first-child,
    .day:last-child {
      padding-inline: 0;
    }
  }
`;
