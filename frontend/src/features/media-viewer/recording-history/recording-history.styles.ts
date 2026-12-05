import { css } from "lit";

export const recordingHistoryStyles = css`
  :host {
    --wzc-recording-history-background: rgb(
      from var(--wzc-task-dialog-background) r g b / 1
    );
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
    font-size: 0.875rem;
  }

  dialog {
    background: transparent;
    border: 0;
    border-radius: var(--wzc-task-dialog-radius);
    box-shadow: none;
    color: inherit;
    position: fixed;
    container-type: size;
    inset: auto;
    inline-size: 0;
    max-inline-size: none;
    block-size: 0;
    max-block-size: none;
    margin: 0;
    padding: 0;
    overflow: clip;
  }

  dialog::backdrop {
    background: transparent;
    backdrop-filter: none;
  }

  .sheet {
    background: var(--wzc-recording-history-background);
    box-sizing: border-box;
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr);
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    overflow: clip;
  }

  header {
    align-items: center;
    display: grid;
    grid-template-columns: 2.75rem minmax(0, 1fr) 2.75rem;
    gap: 0.5rem;
    padding: 0.25rem 0.5rem;
  }

  h2 {
    font-size: 1.1rem;
    font-weight: var(--wzc-font-weight-semibold);
    margin: 0;
    overflow-wrap: anywhere;
    text-align: center;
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

  .media {
    background: var(--wzc-recorded-media-background);
    block-size: calc(
      var(--wzc-history-media-width, 0px) /
        var(
          --wzc-history-media-aspect-ratio,
          var(--wzc-history-default-media-aspect-ratio, 1)
        )
    );
    position: relative;
    min-inline-size: 0;
    min-block-size: 0;
    overflow: hidden;
  }

  .live-host,
  .preview,
  .media-notice {
    block-size: 100%;
    inline-size: 100%;
  }

  .live-host {
    block-size: calc(100% - 2.75rem);
    overflow: hidden;
  }

  .live-host > * {
    display: block;
    block-size: 100%;
    inline-size: 100%;
  }

  .preview {
    background: var(--wzc-recorded-media-background);
    position: absolute;
    inset: 0;
  }

  canvas {
    display: block;
    block-size: 100%;
    inline-size: 100%;
    object-fit: contain;
  }

  .frame-time,
  .preview-status {
    background: var(--wzc-media-overlay-background);
    border-radius: var(--wzc-radius-button);
    color: var(--wzc-media-overlay-color);
    padding: 0.35rem 0.5rem;
    position: absolute;
  }

  .frame-time {
    inset-block-start: 0.5rem;
    inset-inline-start: 0.5rem;
  }

  .preview-status {
    align-items: center;
    display: flex;
    gap: 0.5rem;
    inset-block-end: 0.5rem;
    inset-inline-end: 0.5rem;
    max-inline-size: calc(100% - 2rem);
  }

  .spinner {
    border: 2px solid currentColor;
    border-inline-end-color: transparent;
    border-radius: 50%;
    display: inline-block;
    inline-size: 1rem;
    block-size: 1rem;
    flex: none;
  }

  .media-notice {
    align-items: center;
    color: var(--wzc-recorded-media-loading-color);
    display: flex;
    gap: 0.5rem;
    justify-content: center;
    text-align: center;
  }

  .media > wzc-recorded-video-player ~ .media-notice,
  .live-host:not([hidden]) ~ .media-notice {
    background: var(--wzc-recorded-media-background);
    position: absolute;
    inset: 0;
  }

  .recorded .preview {
    block-size: calc(100% - 2.75rem);
  }

  .media-resize-handle {
    position: absolute;
    inset-block-end: 0;
    inset-inline-start: calc(50% - 2.5rem);
    inline-size: 5rem;
    block-size: 2.75rem;
    padding: 0;
    cursor: ns-resize;
    touch-action: none;
    user-select: none;
    color: var(--wzc-media-overlay-color);
  }

  .recorded .media-resize-handle {
    inset-block-end: 2.75rem;
  }

  .media-resize-handle::before {
    content: "";
    position: absolute;
    inset-inline-start: calc(50% - 1.75rem);
    inset-block-end: 0.25rem;
    inline-size: 3.5rem;
    block-size: 1.05rem;
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-media-overlay-background);
    box-shadow: var(--wzc-media-overlay-shadow);
  }

  .media-resize-handle svg {
    position: absolute;
    inset-inline-start: calc(50% - 0.575rem);
    inset-block-end: 0.2rem;
    inline-size: 1.15rem;
    block-size: 1.15rem;
    pointer-events: none;
  }

  [hidden] {
    display: none !important;
  }

  .body {
    min-block-size: 0;
    min-inline-size: 0;
    overflow: hidden;
  }

  .history-panel {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-block-size: 0;
    min-inline-size: 0;
    overflow: hidden;
  }

  .timeline-layout {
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

  .timeline-tools {
    background: var(--wzc-recording-history-background);
    border-radius: var(--wzc-radius-button);
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 2.75rem;
    grid-template-rows: repeat(var(--wzc-history-tool-rows, 3), 2.75rem);
    align-content: end;
    block-size: 100%;
    box-sizing: border-box;
    gap: 0.25rem;
    min-block-size: 0;
    padding-block: 0;
    padding-inline-end: 0.5rem;
  }

  .timeline-note {
    color: var(--wzc-color-text-2);
    inset-block-start: 0.25rem;
    inset-inline-end: 0.5rem;
    max-inline-size: 60%;
    position: absolute;
    font-size: 0.75rem;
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
    border-radius: var(--wzc-event-tile-radius);
    box-shadow: var(--wzc-event-tile-shadow);
    min-inline-size: 0;
    overflow: hidden;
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
