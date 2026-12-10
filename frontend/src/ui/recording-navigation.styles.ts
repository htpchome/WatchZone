import { css } from "lit";
import { responsiveWidths } from "../styles/responsive-widths";
import { navigationGeometryStyles } from "./tab.styles";

export const recordingNavigationStyles = css`
  ${navigationGeometryStyles}
  :host {
    --wzc-recording-day-pill-size: max(36px, 2.25rem);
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
    column-gap: 8px;
  }
  .previous {
    grid-column: 1;
    grid-row: 1;
  }
  .next {
    grid-column: 3;
    grid-row: 1;
  }
  .navigation {
    grid-column: 2;
    grid-row: 1;
    min-inline-size: 0;
  }
  .navigation[hidden] {
    display: none;
  }
  .date {
    grid-column: 2;
    grid-row: 1;
  }
  .with-navigation .date {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .wrapped .navigation {
    grid-column: 1 / -1;
  }
  .wrapped {
    row-gap: 8px;
  }
  .wrapped .previous,
  .wrapped .next {
    grid-row: 2;
  }
  .wrapped .date {
    grid-column: 2;
    grid-row: 2;
  }
  .day {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: center;
    min-block-size: max(44px, var(--wzc-navigation-control-size));
    min-inline-size: max(44px, var(--wzc-navigation-control-size));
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
    block-size: var(--wzc-recording-day-pill-size);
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
  .icons-only .day-label {
    display: none;
  }
  .icons-only .day .day-content {
    inline-size: var(--wzc-recording-day-pill-size);
    padding: 0;
    justify-content: center;
  }
  .icons-only .day-circle {
    background: transparent;
    color: inherit;
  }
  @container (max-width: ${responsiveWidths.narrow}) {
    .day-label {
      display: none;
    }
    .day:first-child .day-content,
    .day:last-child .day-content {
      inline-size: var(--wzc-recording-day-pill-size);
      padding: 0;
      justify-content: center;
    }
    .day-circle {
      background: transparent;
      color: inherit;
    }
  }
  .row[data-measuring] .day-label {
    display: inline;
  }
  .row[data-measuring] .previous .day-content {
    inline-size: auto;
    padding-inline: 0.25rem 0.65rem;
  }
  .row[data-measuring] .next .day-content {
    inline-size: auto;
    padding-inline: 0.65rem 0.25rem;
  }
`;
