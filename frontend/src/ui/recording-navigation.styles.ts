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
    min-block-size: var(--wzc-navigation-control-size);
    min-inline-size: var(--wzc-navigation-control-size);
    padding: 0;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    background: transparent;
    font: inherit;
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .day-content {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    block-size: var(--wzc-navigation-pill-size);
    box-sizing: border-box;
    padding-inline: 0.25rem 0.65rem;
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-color-primary);
    color: var(--wzc-color-text-reversed);
  }
  .day:last-child .day-content {
    flex-direction: row-reverse;
    padding-inline: 0.65rem 0.25rem;
  }
  .day-circle {
    background: var(--wzc-color-text-reversed);
    color: var(--wzc-color-primary);
    display: grid;
    place-items: center;
    inline-size: 1.5rem;
    block-size: 1.5rem;
    flex: 0 0 1.5rem;
    border-radius: 50%;
  }
  svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
  }
  .day:disabled {
    opacity: var(--wzc-control-disabled-opacity);
    cursor: default;
  }
  .day:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .day:not(:disabled):hover .day-content {
      background: var(--wzc-color-primary-dark);
    }
  }
  .day:not(:disabled):active .day-content {
    background: var(--wzc-color-primary-dark);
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
    .day:first-child .day-content,
    .day:last-child .day-content {
      inline-size: var(--wzc-navigation-pill-size);
      padding: 0;
      justify-content: center;
    }
    .day-circle {
      background: transparent;
      color: inherit;
    }
  }
`;
