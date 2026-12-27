import { css } from "lit";

const boundedActivityStyles = css`
  contain: size;
  min-block-size: 0;
  overflow: hidden;
  --wzc-stage-flex-track-min: 0px;
  --wzc-stage-flex-stack-min: 0px;
  --wzc-stage-flex-content-min: 0px;
  --wzc-activity-list-min-block-size: 0px;
  --wzc-recording-list-min-block-size: 0px;
  --wzc-export-list-min-block-size: 0px;
`;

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

  .stage-grid,
  .stage-container {
    display: grid;
    align-content: start;
    align-items: stretch;
    gap: var(--wzc-stage-module-gap);
  }

  .stage-grid {
    --wzc-camera-switcher-trigger-block-size: 2.5rem;
    --wzc-camera-switcher-bar-padding: 0.35rem;
    --wzc-camera-switcher-bar-top-gap: 0.35rem;
    --wzc-camera-switcher-bar-block-size: calc(
      var(--wzc-camera-switcher-trigger-block-size) + 2 *
        var(--wzc-camera-switcher-bar-padding)
    );
    grid-template-columns: repeat(
      var(--wzc-stage-grid-columns),
      minmax(0, 1fr)
    );
    grid-template-rows: var(--wzc-stage-grid-rows);
  }

  .stage-grid:has(
    > .stage-container > [data-module-type="camera-switcher-bar"]
  ) {
    --wzc-stage-camera-bar-block-size: calc(
      var(--wzc-camera-switcher-bar-block-size) +
        var(--wzc-camera-switcher-bar-top-gap)
    );
  }

  [data-module-type="camera-switcher-bar"] {
    margin-block-start: var(--wzc-camera-switcher-bar-top-gap);
    min-block-size: var(--wzc-camera-switcher-bar-block-size);
  }

  [data-module-type="camera-switcher-bar"] .camera-navigation-skeleton {
    block-size: var(--wzc-camera-switcher-bar-block-size);
  }

  .stage-container {
    grid-template-columns: repeat(
      var(--wzc-stage-container-columns),
      minmax(0, 1fr)
    );
    grid-template-rows: var(--wzc-stage-container-rows);
  }

  .stage-container[data-stage-activity] {
    position: relative;
    gap: var(--wzc-stage-activity-gap);
  }

  [data-stage-presentation="wide-short"] > [data-stage-activity],
  .shell[data-stage-camera-column] > .stage-grid > [data-stage-activity],
  :host(:is(.height-mode-fit-viewport, .height-mode-fill-container))
    .shell[data-stage-embedded-preview]
    [data-stage-activity] {
    ${boundedActivityStyles}
  }

  .shell[data-stage-camera-column] > .stage-grid > [data-stage-activity] {
    --wzc-activity-list-max-block-size: none;
    --wzc-recording-list-max-block-size: none;
    --wzc-export-list-max-block-size: none;
  }

  .shell[data-stage-camera-column="start"] > .stage-grid {
    grid-template-columns: var(--wzc-stage-camera-track, minmax(0, 1fr)) minmax(
        0,
        1fr
      );
  }

  .shell[data-stage-camera-column="end"] > .stage-grid {
    grid-template-columns: minmax(0, 1fr) var(
        --wzc-stage-camera-track,
        minmax(0, 1fr)
      );
  }

  .shell[data-stage-camera-column][data-stage-embedded-preview="row"]
    > .stage-grid {
    --wzc-stage-camera-preferred-width: calc(
      (200cqi - var(--wzc-stage-module-gap)) / 3
    );
    --wzc-stage-camera-track: var(--wzc-stage-camera-preferred-width);
  }

  :host(.height-mode-fit-viewport)
    ha-card:has(.shell[data-stage-embedded-preview]) {
    block-size: var(
      --wzc-fit-viewport-block-size,
      calc(100dvh - var(--wzc-ha-header-height))
    );
    min-block-size: 0;
  }

  :host(.height-mode-fill-container.panel-view-natural-height)
    ha-card:has(.shell[data-stage-embedded-preview]) {
    block-size: 100%;
    min-block-size: 0;
  }

  :host(
      :is(
        .height-mode-fit-viewport,
        .height-mode-fill-container.panel-view-natural-height
      )
    )
    .shell[data-stage-embedded-preview] {
    container-type: size;
  }

  :host(
      :is(
        .height-mode-fit-viewport,
        .height-mode-fill-container.panel-view-natural-height
      )
    )
    .shell[data-stage-embedded-preview]
    > .stage-grid {
    block-size: 100%;
    min-block-size: 0;
    --wzc-stage-flex-track-min: min(
      45cqb,
      var(--wzc-stage-stack-button-size) + var(--wzc-stage-activity-gap) + 2 *
        var(--wzc-preview-grid-padding)
    );
  }

  :host(:is(.height-mode-fit-viewport, .height-mode-fill-container))
    .shell[data-stage-camera-column][data-stage-embedded-preview="row"]
    > .stage-grid {
    --wzc-stage-row-reservation: min(
      var(--wzc-stage-preferred-row-size, var(--wzc-stage-flex-track-min)),
      45cqb
    );
    --wzc-stage-camera-room: calc(
      100cqb - var(
          --wzc-stage-camera-bar-block-size,
          var(--wzc-camera-navigation-block-size)
        ) -
        2 * var(--wzc-stage-module-gap)
    );
    --wzc-camera-stage-max-block-size: max(
      0px,
      var(--wzc-stage-camera-room) - var(--wzc-stage-flex-track-min)
    );
    --wzc-stage-camera-track: min(
      var(--wzc-stage-camera-preferred-width),
      calc(
        max(
            0px,
            var(--wzc-stage-camera-room) - var(--wzc-stage-row-reservation)
          ) *
          var(--wzc-camera-stage-aspect-ratio)
      )
    );
  }

  .shell[data-stage-camera-column][data-stage-embedded-preview="row"]
    > .stage-grid
    :is([data-module-type="camera"], [data-module-type="camera"] > *) {
    max-block-size: var(--wzc-camera-stage-max-block-size, none);
  }

  :host(:is(.height-mode-fit-viewport, .height-mode-fill-container))
    .shell[data-stage-embedded-preview="column"]
    .stage-container:has(> [data-module-type="camera"]):has(
      > [data-stage-activity]
    ) {
    container-type: size;
    min-block-size: 0;
  }

  :host(:is(.height-mode-fit-viewport, .height-mode-fill-container))
    .shell[data-stage-embedded-preview="column"]
    .stage-container:has(> [data-stage-activity])
    > [data-module-type="camera"] {
    /* Give Activity room within the column and fit the Camera frame above it. */
    --wzc-camera-stage-max-block-size: max(
      0px,
      100cqb - var(--wzc-camera-navigation-block-size) - 2 *
        var(--wzc-stage-module-gap) - min(
          40cqb,
          var(--wzc-stage-flex-stack-min-block-size)
        )
    );
    max-inline-size: calc(
      var(--wzc-camera-stage-max-block-size) *
        var(--wzc-camera-stage-aspect-ratio)
    );
    justify-self: center;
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

  .shell:is(:fullscreen, :-webkit-full-screen)
    :is(.stage-grid, .stage-container)[data-stage-fullscreen-item] {
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    align-content: stretch;
    gap: 0;
    overflow: hidden;
  }

  .shell:is(:fullscreen, :-webkit-full-screen)
    :is(.stage-grid, .stage-container)[data-stage-fullscreen-item]
    > :not([data-stage-fullscreen-item]) {
    display: none;
  }

  .shell:is(:fullscreen, :-webkit-full-screen) [data-stage-fullscreen-item] {
    grid-area: 1 / 1 !important;
    min-block-size: 0;
  }

  .module-slot {
    display: block;
  }

  .module-slot.placeable-loading.placeholder-camera {
    aspect-ratio: var(--wzc-camera-stage-aspect-ratio);
    background: var(--wzc-camera-stage);
  }

  .module-slot > * {
    inline-size: 100%;
    min-inline-size: 0;
  }

  .module-slot.placeable-ready > * {
    block-size: 100%;
    min-block-size: 0;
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
