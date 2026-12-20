import { css } from "lit";
import { responsiveWidths } from "../../../styles/responsive-widths";
import { timelineTimeMarkerStyles } from "../../../ui/timeline/time-markers.styles";
import { outlinedButtonStyles } from "../../../ui/controls/outlined-button.styles";

export const summaryStyles = css`
  ${outlinedButtonStyles}
  ${timelineTimeMarkerStyles}
  :host {
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
    container: camera-summary / inline-size;
  }

  section {
    display: grid;
    gap: 0.85rem;
    box-sizing: border-box;
    grid-template-rows: auto minmax(0, auto) auto minmax(2.75rem, 1fr);
    block-size: 100%;
    max-block-size: var(--wzc-summary-max-block-size, 36rem);
    min-block-size: 0;
    overflow: auto;
    padding: 0.65rem;
  }

  .list-header,
  .timeline-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  ha-button [slot="start"] {
    display: flex;
  }

  h2 {
    display: flex;
    align-items: center;
    gap: 0.35rem;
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

  .timeline,
  .plot {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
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
    padding-block: 1.5rem 1.65rem;
    min-block-size: calc(10px + var(--wzc-summary-lane-size));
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

  .selection {
    background: var(--wzc-color-surface);
    border-block-start: 1px solid var(--wzc-color-border);
    border-end-start-radius: inherit;
    border-end-end-radius: inherit;
    padding-block: 0.35rem;
  }

  .selection:has(.selected-detail) {
    overflow: hidden;
    scrollbar-gutter: stable;
  }

  .cluster-events,
  .selection h3 {
    padding: 0.35rem 0.9rem;
  }

  .cluster-events {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
    max-block-size: 12rem;
    overflow: auto;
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

  .time,
  .list-header span {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  @container camera-summary (max-width: ${responsiveWidths.narrow}) {
    section {
      gap: 0.5rem;
      grid-template-rows: auto minmax(0, auto) auto minmax(8rem, 1fr);
    }

    .timeline {
      overflow: auto;
    }

    .timeline-header,
    .plot,
    .selection,
    .camera-key {
      flex: none;
    }

    .camera-key {
      flex-wrap: nowrap;
      overflow-x: auto;
      overscroll-behavior-inline: contain;
      scrollbar-width: thin;
    }

    .camera-filter {
      flex: none;
      white-space: nowrap;
    }
  }
`;
