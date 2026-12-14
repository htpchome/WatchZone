import { emptyStateStyles } from "./empty-state.styles";
import { css } from "lit";
export const recordingHistoryListStyles = css`
  ${emptyStateStyles}
  :host {
    position: relative;
    display: flex;
    flex-direction: column;
    block-size: 100%;
    font-family: var(--wzc-font-family);
    font-size: var(--wzc-font-size-medium);
    min-inline-size: 0;
    min-block-size: 0;
    color: var(--wzc-color-text-1);
    line-height: var(--wzc-line-height-condensed);
  }
  button {
    appearance: none;
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
    min-block-size: 2.75rem;
    -webkit-tap-highlight-color: transparent;
  }

  button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  button:disabled {
    opacity: var(--wzc-control-disabled-opacity);
    color: var(--wzc-color-text-3);
    cursor: default;
  }

  .icon-button {
    align-items: center;
    border-radius: var(--wzc-radius-button);
    display: flex;
    justify-content: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    font-size: 1.6rem;
    flex: none;
  }

  .icon-button svg,
  .detail-heading > svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
    flex: none;
  }

  .review-list {
    --wzc-history-row-height: 5.5rem;
    --wzc-history-row-gap: 0.5rem;
    box-sizing: border-box;
    display: grid;
    gap: var(--wzc-history-row-gap);
    flex: 1;
    min-block-size: 0;
    align-content: start;
    grid-auto-rows: max-content;
    overflow-y: auto;
    padding: 0.25rem 0.5rem
      calc(0.5rem + var(--wzc-history-trailing-clearance, 0px));
  }

  .review-list.details {
    --wzc-history-row-height: 4.25rem;
  }

  .event-tile,
  .detail-tile {
    background: var(--wzc-event-tile-background);
    border-radius: var(--wzc-history-tile-radius, var(--wzc-event-tile-radius));
    box-shadow: var(--wzc-history-tile-shadow, var(--wzc-event-tile-shadow));
    min-inline-size: 0;
    overflow: hidden;
  }

  .selected {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .event-tile {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem;
    block-size: var(--wzc-history-row-height);
    box-sizing: border-box;
    text-align: start;
    inline-size: 100%;
  }

  .thumbnail {
    position: relative;
    inline-size: 8rem;
    block-size: 4.5rem;
    border-radius: var(--wzc-radius-medium);
    overflow: hidden;
    flex: none;
    background: var(--wzc-color-surface);
  }

  .placeholder {
    display: grid;
    place-items: center;
    inline-size: 100%;
    block-size: 100%;
    color: var(--wzc-color-text-2);
  }
  .placeholder svg {
    inline-size: 2rem;
    block-size: 2rem;
  }

  .thumbnail img {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    border-radius: 0;
    object-fit: cover;
  }

  .duration {
    position: absolute;
    inset-inline-end: 0.15rem;
    inset-block-end: 0.15rem;
    padding: 0.1rem 0.2rem;
    border-radius: var(--wzc-radius-small);
    background: var(--wzc-media-overlay-background);
    color: var(--wzc-media-overlay-color);
    font-size: var(--wzc-font-size-small);
    line-height: 1.1;
  }

  .event-info {
    display: grid;
    align-content: center;
    gap: 0.25rem;
    min-inline-size: 0;
  }

  .event-info > span,
  .detail-heading span span {
    color: var(--wzc-color-text-2);
  }

  .event-info strong,
  .zones {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .event-info strong,
  .detail-heading strong {
    font-weight: var(--wzc-font-weight-semibold);
  }

  .zones,
  .detail-heading > span:nth-child(2) > span {
    font-size: var(--wzc-font-size-small);
  }

  .object-icon {
    display: inline-grid;
    place-items: center;
    block-size: 1.25rem;
    inline-size: 1.25rem;
    border-radius: var(--wzc-radius-small);
    background: var(--wzc-activity-detection-color);
    flex: none;
  }

  .event-info > .object-icon,
  .detail-heading span .object-icon {
    color: var(--wzc-badge-detection-color);
  }

  .object-icon svg {
    block-size: 1rem;
    inline-size: 1rem;
  }

  .detail-heading {
    align-items: center;
    display: flex;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    block-size: var(--wzc-history-row-height);
    box-sizing: border-box;
    inline-size: 100%;
    text-align: start;
  }

  .detail-heading > span:nth-child(2) {
    display: grid;
    gap: 0.5rem;
    flex: 1;
    min-inline-size: 0;
  }

  .detail-heading strong {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .severity {
    background: var(--wzc-activity-detection-color);
    border-radius: 50%;
    block-size: 0.5rem;
    inline-size: 0.5rem;
    flex: none;
  }

  .alert .severity {
    background: var(--wzc-activity-alert-color);
  }

  .tracking {
    padding: 0 0.75rem 0.75rem;
  }

  .tracking h3 {
    font-size: inherit;
    margin: 0.75rem 0 0.25rem;
  }

  .tracking-event {
    align-items: center;
    display: flex;
    gap: 0.5rem;
    justify-content: space-between;
    text-align: start;
    inline-size: 100%;
    padding: 0.25rem 0.5rem;
  }

  .tracking-event.playing {
    background: var(--wzc-color-fill-primary);
    color: var(--wzc-color-primary);
    border-radius: var(--wzc-radius-small);
  }

  .tracking-event.playing time {
    color: inherit;
  }

  .tracking-event > span {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .tracking-event time {
    color: var(--wzc-color-text-2);
    flex: none;
  }

  .load-more {
    color: var(--wzc-color-primary);
  }

  @media (hover: hover) {
    .event-tile:hover,
    .detail-tile:hover {
      background: var(--wzc-event-tile-hover-background);
    }
  }
`;
