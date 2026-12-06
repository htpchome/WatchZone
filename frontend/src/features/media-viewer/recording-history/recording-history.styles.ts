import { css } from "lit";
export const recordingHistoryStyles = css`
  :host {
    display: block;
    block-size: 100%;
    min-block-size: 12rem;
    min-inline-size: 0;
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
    box-sizing: border-box;
    padding: 0;
    line-height: 1;
  }

  .icon-button svg,
  .detail-heading > svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
    flex: none;
  }

  .timeline-layout {
    inline-size: 100%;
    max-inline-size: 36rem;
    margin-inline: auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: minmax(0, 1fr);
    gap: 0.5rem;
    block-size: 100%;
    min-block-size: 0;
    position: relative;
  }

  wzc-timeline {
    display: block;
    block-size: 100%;
    inline-size: 100%;
  }

  wzc-recording-history-list {
    block-size: 100%;
    min-block-size: 0;
  }

  .timeline-tools {
    background: var(--wzc-camera-navigation-background);
    color: var(--wzc-camera-navigation-color);
    box-shadow: var(--wzc-camera-navigation-shadow);
    border-radius: var(--wzc-radius-card);
    display: grid;
    grid-auto-flow: column;
    grid-template-columns: 2.75rem;
    grid-template-rows: repeat(3, 2.75rem);
    align-content: end;
    block-size: 100%;
    box-sizing: border-box;
    gap: 0.25rem;
    min-block-size: 0;
    padding: var(--wzc-camera-navigation-padding);
  }

  .timeline-note {
    color: var(--wzc-color-text-2);
    inset-block-start: 0.25rem;
    inset-inline-end: 0.5rem;
    max-inline-size: 60%;
    position: absolute;
    font-size: 0.75rem;
  }
`;
