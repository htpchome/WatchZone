import { css } from "lit";
import { outlinedButtonStyles } from "../../../ui/controls/outlined-button.styles";
import { responsiveWidths } from "../../../styles/responsive-widths";

export const summaryStyles = css`
  ${outlinedButtonStyles}
  :host {
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
    container-type: inline-size;
  }

  section {
    display: grid;
    box-sizing: border-box;
    align-content: start;
    block-size: 100%;
    max-block-size: var(--wzc-summary-max-block-size, 36rem);
    min-block-size: 0;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    gap: 0.85rem;
    padding: 0.65rem;
  }

  .header,
  .day-bar,
  .list-header,
  .timeline-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .header {
    justify-content: start;
    flex-wrap: wrap;
  }

  .header h2 {
    display: flex;
    align-items: center;
    gap: 0.35rem;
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

  button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  button:disabled {
    cursor: default;
    opacity: 0.5;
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
    container-type: inline-size;
    min-inline-size: 0;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-card);
    background: var(--wzc-color-surface-secondary);
  }

  .timeline-header {
    flex-wrap: wrap;
    padding: 0.65rem 0.75rem;
  }

  .timeline-header > div:first-child {
    display: grid;
    gap: 0.2rem;
  }

  .tools {
    display: flex;
    gap: 0.25rem;
  }

  .tools button:nth-child(3) {
    margin-inline-start: 0.35rem;
  }

  .camera-key {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding: 0 0.75rem 0.55rem;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .camera-filter {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-block-size: 2rem;
    padding-inline: 0.6rem;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-color-surface);
    color: var(--wzc-color-text-1);
  }

  .camera-filter[aria-pressed="false"] {
    color: var(--wzc-color-text-2);
    background: transparent;
  }

  .camera-filter[aria-pressed="false"] .camera-dot {
    opacity: 0.42;
  }

  .plot {
    --wzc-summary-lane-size: max(40px, calc(2.25rem + 4px));
    position: relative;
    direction: ltr;
    padding-block-end: 1.65rem;
    margin-inline: 0.3rem;
    font-variant-numeric: tabular-nums;
    touch-action: pan-y pinch-zoom;
    user-select: none;
    cursor: grab;
  }

  .marker-scroll {
    position: relative;
    block-size: calc(
      10px + var(--wzc-summary-lanes) * var(--wzc-summary-lane-size)
    );
    max-block-size: calc(6px + 4 * var(--wzc-summary-lane-size));
    overflow-y: auto;
    overflow-x: hidden;
    touch-action: pan-y pinch-zoom;
  }

  .plot:active {
    cursor: grabbing;
  }

  .ruler {
    position: absolute;
    inset: auto 0 1.65rem;
    border-block-start: 1px solid var(--wzc-color-border-control);
  }

  .tick,
  .playhead {
    position: absolute;
    inset-block: 0 1.65rem;
    border-inline-start: 1px solid var(--wzc-color-border);
    pointer-events: none;
  }

  .tick span {
    position: absolute;
    inset-block-start: 100%;
    left: 50%;
    transform: translateX(-50%);
    padding-block-start: 0.25rem;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    white-space: nowrap;
  }

  .playhead {
    border-inline-start: 2px solid var(--wzc-color-primary);
  }

  .selection {
    background: var(--wzc-color-surface);
    border-block-start: 1px solid var(--wzc-color-border);
    border-end-start-radius: inherit;
    border-end-end-radius: inherit;
    padding: 0.35rem 0.55rem;
  }

  .cluster-events {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
    max-block-size: 12rem;
    overflow: auto;
    padding: 0.35rem;
  }

  .selection h3 {
    padding: 0.35rem;
  }

  .bubble[data-classification="alert"] {
    --wzc-summary-severity-color: var(--wzc-activity-alert-color);
  }

  .bubble {
    --wzc-summary-severity-color: var(--wzc-activity-detection-color);
    position: absolute;
    inset-block-start: calc(
      10px + var(--wzc-summary-lane) * var(--wzc-summary-lane-size)
    );
    display: grid;
    place-items: center;
    inline-size: 2.5rem;
    block-size: 2.25rem;
    box-sizing: border-box;
    translate: -50% 0;
    padding: 0;
    border: 1px solid var(--wzc-summary-severity-color);
    border-radius: var(--wzc-radius-pill);
    background: color-mix(
      in srgb,
      var(--wzc-summary-severity-color) 20%,
      var(--wzc-color-surface)
    );
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-small);
    font-weight: 600;
  }

  .bubble:hover {
    border-color: var(--wzc-color-primary);
  }

  .bubble-dots {
    position: absolute;
    inset-block-start: -0.2rem;
    inset-inline-end: -0.15rem;
    display: flex;
    pointer-events: none;
  }

  .bubble-dots .camera-dot {
    border: 1px solid var(--wzc-color-surface);
  }

  .bubble-dots .camera-dot + .camera-dot {
    margin-inline-start: -0.15rem;
  }

  .events {
    display: grid;
    gap: 0;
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
    box-sizing: border-box;
    padding: 0.55rem;
    border: 1px solid transparent;
    border-radius: var(--wzc-radius-large);
    background: transparent;
    color: inherit;
    text-align: start;
  }

  .events li + li {
    border-block-start: 1px solid var(--wzc-color-border);
  }

  .events li {
    padding-block: 0.2rem;
  }

  .event:hover:not(.selected-detail),
  .event[aria-pressed="true"] {
    background: var(--wzc-color-surface-secondary);
  }

  .event[aria-pressed="true"],
  .bubble[data-active] {
    border-color: var(--wzc-color-primary);
    box-shadow: inset 0 0 0 1px var(--wzc-color-primary);
  }

  .camera-dot {
    inline-size: 0.65rem;
    block-size: 0.65rem;
    border-radius: 50%;
    flex: none;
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
