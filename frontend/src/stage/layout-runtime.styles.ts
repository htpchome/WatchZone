import { css } from "lit";

export const stageRuntimeStyles = css`
  .stage-grid,
  .stage-placement,
  .stage-stack,
  .stage-stack-content,
  .module-slot,
  .module-placeholder,
  .layout-empty {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
  }

  .stage-grid {
    display: grid;
    grid-template-columns: repeat(
      var(--wzc-stage-grid-columns),
      minmax(0, 1fr)
    );
    grid-template-rows: var(--wzc-stage-grid-rows);
    align-content: start;
    align-items: stretch;
    gap: var(--wzc-stage-module-gap);
  }

  .stage-container {
    display: grid;
    grid-template-columns: repeat(
      var(--wzc-stage-container-columns),
      minmax(0, 1fr)
    );
    grid-template-rows: var(--wzc-stage-container-rows);
    align-content: start;
    align-items: stretch;
    gap: var(--wzc-stage-module-gap);
  }

  .stage-container[data-layout-node$="activity-surface"] {
    position: relative;
    gap: var(--wzc-stage-activity-gap);
  }

  [data-stage-presentation="wide-short"]
    > [data-layout-node$="activity-surface"] {
    contain: size;
    min-block-size: 0;
    overflow: hidden;
    --wzc-stage-flex-track-min: 0px;
    --wzc-stage-flex-stack-min: 0px;
    --wzc-stage-flex-content-min: 0px;
    --wzc-activity-list-min-block-size: 0px;
    --wzc-recording-list-min-block-size: 0px;
    --wzc-export-list-min-block-size: 0px;
  }

  .stage-flex-module {
    contain: var(--wzc-stage-flex-containment, none);
    min-block-size: 0;
  }

  .stage-stack {
    contain: var(--wzc-stage-flex-containment, none);
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    isolation: isolate;
    min-block-size: var(--wzc-stage-flex-stack-min, 0);
  }

  .stage-stack-with-tabs {
    grid-template-rows: max-content minmax(0, 1fr);
    --wzc-stage-flex-content-min: 0px;
  }

  .stage-stack-navigation,
  .stage-stack-navigation > * {
    inline-size: 100%;
    min-block-size: 2.75rem;
  }

  .stage-stack-content > .stage-stack {
    block-size: 100%;
    min-block-size: 0;
  }

  .stage-stack.auxiliary-covered {
    visibility: hidden;
    pointer-events: none;
  }

  .stage-stack-content,
  .stage-stack-content > .module-slot,
  .stage-stack-content > .module-slot.placeable-ready > * {
    block-size: 100%;
    min-block-size: var(--wzc-stage-flex-content-min, 0);
  }

  [data-module-type="ptz-panel"] {
    z-index: 2;
    pointer-events: none;
  }

  [data-module-type="ptz-panel"] > * {
    pointer-events: auto;
  }

  .control-placeholder {
    display: block;
    inline-size: var(--wzc-camera-control-size);
    block-size: var(--wzc-camera-control-size);
    pointer-events: none;
  }

  [data-module-type="toolbar"] > .control-placeholder {
    inline-size: var(--wzc-stage-stack-button-size);
    block-size: var(--wzc-stage-stack-button-size);
  }

  .module-slot {
    display: block;
  }

  .module-slot.placeable-loading.placeholder-camera {
    aspect-ratio: var(--wzc-camera-stage-aspect-ratio);
    background: var(--wzc-camera-stage);
  }

  .placeholder-thumbnails {
    block-size: 104px;
  }

  .module-slot > * {
    inline-size: 100%;
    min-inline-size: 0;
  }

  .module-slot.placeable-ready > * {
    block-size: var(--wzc-module-intrinsic-block-size, 100%);
    min-block-size: var(--wzc-module-intrinsic-block-size, 0px);
  }

  .module-placeholder,
  .layout-empty {
    display: grid;
    place-items: center;
    min-block-size: 10rem;
    color: var(--wzc-color-text-2);
    text-align: center;
  }

  .module-placeholder {
    min-block-size: 100%;
  }

  .activity-skeleton {
    align-content: start;
    block-size: 100%;
    max-block-size: var(
      --wzc-activity-list-max-block-size,
      calc(
        var(--wzc-media-day-header-block-size) + 5 *
          var(--wzc-event-tile-block-size) + 5 * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      )
    );
    min-block-size: var(
      --wzc-activity-list-min-block-size,
      calc(
        var(--wzc-media-day-header-block-size) + 3 *
          var(--wzc-event-tile-block-size) + 3 * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      )
    );
    gap: var(--wzc-event-list-gap);
    overflow: hidden;
    padding: 0 var(--wzc-event-list-padding) var(--wzc-event-list-padding);
  }

  .activity-skeleton.review-skeleton {
    --wzc-event-tile-block-size: var(--wzc-review-tile-block-size);
  }

  .activity-skeleton-row {
    display: block;
    block-size: var(--wzc-event-tile-block-size);
    inline-size: 100%;
    background: var(--wzc-event-tile-background);
    border-radius: var(--wzc-event-tile-radius);
    box-shadow: var(--wzc-event-tile-shadow);
  }

  .activity-skeleton-heading {
    display: block;
    block-size: var(--wzc-media-day-header-block-size);
    inline-size: 100%;
    margin-block-end: calc(
      var(--wzc-media-day-header-gap) - var(--wzc-event-list-gap)
    );
  }

  .activity-skeleton.no-shadows .activity-skeleton-row {
    box-shadow: none;
  }

  .camera-navigation-skeleton {
    display: flex;
    align-items: center;
    justify-content: center;
    block-size: var(--wzc-camera-navigation-block-size);
    min-block-size: var(--wzc-camera-navigation-block-size);
    gap: var(--wzc-camera-navigation-gap);
    padding: var(--wzc-camera-navigation-padding);
    background: var(--wzc-camera-navigation-background);
  }

  .camera-navigation-skeleton.rounded {
    border-radius: var(--wzc-radius-card);
  }

  .camera-navigation-skeleton:not(.no-shadows) {
    box-shadow: var(--wzc-shadow-medium);
  }

  .camera-navigation-skeleton-item {
    display: block;
    block-size: var(--wzc-camera-navigation-item-size);
    inline-size: min(20%, 6rem);
    background: color-mix(
      in srgb,
      var(--wzc-camera-navigation-color) 10%,
      transparent
    );
    border-radius: var(--wzc-radius-pill);
  }

  .visually-hidden {
    position: absolute;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    inline-size: 1px;
    block-size: 1px;
    white-space: nowrap;
  }
`;
