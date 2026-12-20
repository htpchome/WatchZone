import { css } from "lit";
import { responsiveWidths } from "../../../styles/responsive-widths";

export const summaryStyles = css`
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
    container-type: inline-size;
  }

  section {
    display: grid;
    gap: 0.75rem;
  }

  .header,
  .day-bar,
  .list-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .day-bar {
    flex-wrap: wrap;
    justify-content: center;
  }

  h2,
  h3,
  p {
    margin: 0;
  }

  h2 {
    font-size: 1.125rem;
  }

  h3 {
    font-size: var(--wzc-font-size-body, 0.875rem);
  }

  button {
    font: inherit;
    cursor: pointer;
  }

  button:focus-visible,
  .timeline:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  button:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .control {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-block-size: 2.75rem;
    padding-inline: 0.75rem;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-button);
    background: var(--wzc-color-surface);
    color: var(--wzc-color-primary);
  }

  .day-arrow {
    min-inline-size: 2.75rem;
    padding-inline: 0;
  }

  svg {
    inline-size: 1rem;
    block-size: 1rem;
    flex: none;
  }

  .timeline {
    max-block-size: min(15rem, 45vh);
    overflow: auto;
    overscroll-behavior-inline: contain;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-card);
    background: var(--wzc-color-surface-secondary);
  }

  .track {
    position: relative;
    margin-inline: 0.4rem;
  }

  .tick {
    position: absolute;
    inset-block-end: 0;
    padding: 0.25rem;
    border-inline-start: 1px solid var(--wzc-color-border-control);
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    white-space: nowrap;
  }

  [data-color="blue"] {
    --wzc-summary-camera-color: var(--wzc-badge-blue-background);
  }
  [data-color="orange"] {
    --wzc-summary-camera-color: var(--wzc-badge-orange-background);
  }
  [data-color="green"] {
    --wzc-summary-camera-color: var(--wzc-badge-green-background);
  }
  [data-color="purple"] {
    --wzc-summary-camera-color: var(--wzc-badge-purple-background);
  }
  [data-color="emerald"] {
    --wzc-summary-camera-color: var(--wzc-badge-emerald-background);
  }

  .bubble {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 0.25rem;
    block-size: 1.9rem;
    box-sizing: border-box;
    padding-inline: 0.38rem;
    overflow: hidden;
    border: 1px solid var(--wzc-summary-camera-color);
    border-radius: var(--wzc-radius-pill);
    background: color-mix(
      in srgb,
      var(--wzc-summary-camera-color) 24%,
      var(--wzc-color-surface)
    );
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-small);
  }

  .bubble.compact {
    justify-content: center;
  }

  .bubble span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .events {
    display: grid;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .event {
    display: grid;
    grid-template-columns: auto minmax(8rem, 1fr) minmax(0, 2fr) auto;
    align-items: center;
    gap: 0.55rem;
    inline-size: 100%;
    padding: 0.55rem;
    border: 1px solid transparent;
    border-radius: var(--wzc-radius-large);
    background: transparent;
    color: inherit;
    text-align: start;
  }

  .event:hover,
  .event[aria-pressed="true"] {
    background: var(--wzc-color-surface-secondary);
  }

  [aria-pressed="true"]:is(.event, .bubble) {
    border-color: var(--wzc-color-primary);
    box-shadow: inset 0 0 0 1px var(--wzc-color-primary);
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
  .duration,
  .status,
  .list-header span {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .duration {
    white-space: nowrap;
  }

  .labels {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    min-inline-size: 0;
  }

  .label {
    padding: 0.15rem 0.45rem;
    overflow-wrap: anywhere;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-color-surface);
    font-size: var(--wzc-font-size-small);
  }

  .classification[data-classification="alert"] {
    border-color: var(--wzc-activity-alert-color);
  }

  .classification[data-classification="detection"] {
    border-color: var(--wzc-activity-detection-color);
  }

  .more {
    justify-self: center;
  }

  @container (max-width: ${responsiveWidths.medium}) {
    .event {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .labels {
      grid-column: 2 / -1;
      grid-row: 2;
    }

    .duration {
      grid-column: 3;
      grid-row: 1;
    }
  }
`;
