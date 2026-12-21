import { css } from "lit";

import { mediaOverlayLayoutStyles } from "../../../ui/media-overlay/layout.styles";

export const cameraGroupViewStyles = css`
  ${mediaOverlayLayoutStyles}
  :host,
  .group,
  .feeds,
  .feed,
  wzc-camera-view {
    box-sizing: border-box;
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }

  :host,
  .feed,
  wzc-camera-view {
    display: block;
  }

  :host {
    container-type: inline-size;
  }

  .group {
    position: relative;
    container-type: size;
    aspect-ratio: var(
      --wzc-camera-stage-runtime-aspect-ratio,
      var(--wzc-camera-stage-aspect-ratio)
    );
    overflow: hidden;
    background: transparent;
  }

  .group:not(:is(:fullscreen, :-webkit-full-screen)) {
    max-block-size: var(--wzc-camera-stage-max-block-size, none);
  }

  .feeds {
    grid-column: 1 / -1;
    grid-row: 1 / -1;
    display: grid;
  }

  .group.recorded .feeds {
    position: relative;
    z-index: 0;
    pointer-events: none;
  }
  .group.recorded .group-controls {
    display: none;
  }

  .feeds.side-by-side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .feeds.stacked {
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }

  .feed {
    position: relative;
    overflow: hidden;
    container-type: size;
  }

  .feeds:is(.side-by-side, .stacked) .feed {
    contain: paint;
  }

  .feed::after {
    position: absolute;
    z-index: 6;
    inset: 0;
    border: var(--wzc-camera-activity-outline-width) solid transparent;
    content: "";
    pointer-events: none;
  }

  .feed.activity-alert::after {
    border-color: var(--wzc-camera-alert-outline-color);
  }

  .feed.activity-detection::after {
    border-color: var(--wzc-camera-detection-outline-color);
  }

  .feeds.side-by-side .feed + .feed {
    border-inline-start: 1px solid var(--wzc-color-border-subtle);
  }

  .feeds.stacked .feed + .feed {
    border-block-start: 1px solid var(--wzc-color-border-subtle);
  }

  wzc-camera-view {
    --wzc-live-source-grid-area: 1 / 2 / 2 / 3;
    --wzc-live-source-inline-alignment: end;
    --wzc-live-source-block-alignment: start;
    --wzc-live-source-margin: 8px;
  }

  .feed.hidden {
    display: none;
  }

  .feed-actions {
    grid-column: 1;
    grid-row: 2;
    z-index: 7;
    display: grid;
    grid-template-rows: repeat(2, minmax(0, 1fr));
    align-items: start;
    justify-items: center;
    gap: 0.25rem;
    padding-block: var(--wzc-camera-overlay-block-inset);
    container-type: size;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .feed-actions.visible {
    opacity: 1;
    visibility: visible;
  }

  .feed-actions.visible .feed-action {
    pointer-events: auto;
  }

  .feed-action {
    position: relative;
    grid-auto-flow: column;
    grid-template-columns: auto auto;
    gap: 0.12rem;
  }

  .feed-action-set {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    inline-size: var(--wzc-camera-control-size);
    container-type: inline-size;
    gap: 0.25rem;
    justify-items: center;
  }

  .feed-actions.combined.side-by-side {
    grid-column: 1 / -1;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    column-gap: 0;
    justify-items: start;
  }
  .feed-actions.combined.side-by-side .feed-action-set {
    grid-row: 1;
    align-self: end;
    margin-inline-start: calc(var(--wzc-camera-control-inline-inset) / 2);
  }
  .feed-actions.combined.side-by-side .feed-action-set[data-feed-index="1"] {
    grid-column: 2;
  }
  .feed-action-set .source-indicator {
    display: inline-flex;
    inline-size: max-content;
    max-inline-size: none;
    justify-self: start;
    pointer-events: none;
  }

  .feed-action-set[data-feed-index="1"] {
    align-self: end;
  }

  .feed-action svg {
    inline-size: min(var(--wzc-control-icon-size), 1.25rem);
    block-size: min(var(--wzc-control-icon-size), 1.25rem);
  }

  .feed-action.selected {
    --wzc-control-border-color: var(--wzc-color-primary);
  }

  .position-label {
    color: currentcolor;
    font-size: var(--wzc-overlay-control-label-size);
    font-weight: var(--wzc-font-weight-bold);
    line-height: 1;
    pointer-events: none;
  }

  .feeds.solo {
    display: block;
  }

  .group-controls {
    grid-column: 1 / -1;
    grid-row: 1 / -1;
    align-self: stretch;
    justify-self: stretch;
    z-index: 4;
    pointer-events: none;
  }

  .stage-resize-handle {
    grid-column: 2;
    grid-row: 3;
    place-self: end center;
    z-index: 7;
  }

  .group.stage-resizing .stage-resize-handle {
    opacity: var(--wzc-stage-resize-handle-active-opacity);
  }

  .group:fullscreen .stage-resize-handle,
  .group:-webkit-full-screen .stage-resize-handle {
    display: none;
  }
`;
