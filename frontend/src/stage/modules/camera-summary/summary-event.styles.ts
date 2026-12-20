import { css } from "lit";

import { responsiveWidths } from "../../../styles/responsive-widths";
import { outlinedButtonStyles } from "../../../ui/controls/outlined-button.styles";

export const summaryEventStyles = css`
  ${outlinedButtonStyles}

  :host {
    display: block;
    position: relative;
    container-type: inline-size;
    border: 1px solid transparent;
    border-radius: var(--wzc-radius-large);
  }

  .event-row {
    display: grid;
    grid-template-columns: auto minmax(8rem, 1fr) minmax(0, 2fr) auto 9ch;
    align-items: center;
    gap: 0.55rem;
    padding: 0.55rem;
    text-align: start;
  }

  :host([role="listitem"]:hover),
  :host([data-selected]) {
    background: var(--wzc-color-surface-secondary);
  }

  :host([data-selected]) {
    box-shadow: inset 0 0 0 2px var(--wzc-color-primary);
  }

  .camera-dot {
    inline-size: 0.65rem;
    block-size: 0.65rem;
    border-radius: 50%;
    background: var(--wzc-summary-camera-color);
  }

  .detail {
    display: grid;
    gap: 0.15rem;
    overflow-wrap: anywhere;
  }

  .time,
  .duration {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .duration {
    text-align: end;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .event-select {
    position: absolute;
    inset: 0;
    border: 0;
    border-radius: inherit;
    background: transparent;
  }

  .event-select:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .event-play {
    position: relative;
  }

  .event-play svg {
    inline-size: 1rem;
    block-size: 1rem;
    flex: none;
  }

  .labels {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    min-inline-size: 0;
  }

  @container (max-width: ${responsiveWidths.medium}) {
    .event-row {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .labels {
      grid-column: 2;
      grid-row: 2;
    }

    .event-play {
      grid-column: 3;
      grid-row: 2;
      justify-self: end;
    }

    .duration {
      grid-column: 3;
      grid-row: 1;
    }
  }
  @container (max-width: ${responsiveWidths.narrow}) {
    .event-row {
      row-gap: 0.25rem;
      padding-block: 0.35rem;
    }

    .detail {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      column-gap: 0.45rem;
    }

    .detail,
    .duration {
      align-self: baseline;
    }
  }
`;

export const summaryEventListStyles = css`
  ${outlinedButtonStyles}
  :host {
    position: relative;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    min-block-size: 0;
  }

  .event-scroll {
    display: grid;
    align-content: start;
    min-block-size: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    padding-inline: 1px;
    overscroll-behavior: contain;
    gap: 0.85rem;
  }

  .events {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .events .event + .event {
    border-block-start: 1px solid var(--wzc-color-border);
  }

  .status {
    margin: 0;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .more {
    justify-self: center;
  }
`;
