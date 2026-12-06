import { css } from "lit";
export const recordingDayListStyles = css`
  :host {
    display: block;
    font-family: var(--wzc-font-family);
    font-size: var(--wzc-font-size-medium);
    min-inline-size: 0;
    min-block-size: 0;
    color: var(--wzc-color-text-1);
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
    box-sizing: border-box;
    display: grid;
    gap: 0.5rem;
    max-block-size: 100%;
    overflow-y: auto;
    padding: 0.5rem;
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
    gap: 0.75rem;
    padding: 0.5rem;
    text-align: start;
    inline-size: 100%;
  }

  .event-tile img {
    aspect-ratio: 16 / 9;
    border-radius: var(--wzc-radius-button);
    inline-size: min(30%, 8rem);
    object-fit: cover;
    flex: none;
  }

  .event-info {
    display: grid;
    align-content: center;
    gap: 0.3rem;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .event-info > span,
  .detail-heading span span {
    color: var(--wzc-color-text-2);
  }

  .event-info strong {
    align-items: center;
    display: flex;
    gap: 0.35rem;
  }

  .object-icon,
  .object-icon svg {
    block-size: 1.25rem;
    inline-size: 1.25rem;
    flex: none;
  }

  .detail-heading {
    align-items: center;
    display: flex;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    inline-size: 100%;
    text-align: start;
  }

  .detail-heading > span:nth-child(2) {
    display: grid;
    gap: 0.25rem;
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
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
    padding: 0.25rem 0;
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
`;
