import { css } from "lit";

import { responsiveWidths } from "../../../styles/responsive-widths";

export const cameraStyles = css`
  :host,
  .camera-carousel,
  .swiper-wrapper,
  .swiper-slide,
  .camera-view {
    box-sizing: border-box;
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }

  :host {
    container-type: inline-size;
  }

  :host,
  .camera-carousel,
  .camera-view {
    display: block;
  }

  .camera-carousel {
    position: relative;
    display: grid;
    grid-template-columns: var(--wzc-camera-overlay-grid-columns);
    grid-template-rows: minmax(0, 1fr);
    overflow: hidden;
    background: var(--wzc-camera-stage);
    border-radius: var(--wzc-live-radius);
    box-shadow: var(--wzc-live-shadow);
  }

  .camera-carousel::after {
    position: absolute;
    z-index: 5;
    inset: 0;
    box-sizing: border-box;
    border: var(--wzc-camera-activity-outline-width) solid transparent;
    border-radius: inherit;
    content: "";
    pointer-events: none;
  }

  .camera-carousel.activity-alert::after {
    border-color: var(--wzc-camera-alert-outline-color);
  }

  .camera-carousel.activity-detection::after {
    border-color: var(--wzc-camera-detection-outline-color);
  }

  .camera-overlay-grid {
    position: absolute;
    z-index: 3;
    inset: 0;
    display: grid;
    grid-template-areas:
      "left top top top right"
      "left media media media right"
      "left lower lower lower right"
      "metadata metadata metadata metadata metadata";
    grid-template-columns: var(--wzc-camera-overlay-grid-columns);
    grid-template-rows: var(--wzc-camera-overlay-grid-rows);
    box-sizing: border-box;
    min-inline-size: 0;
    min-block-size: 0;
    pointer-events: none;
  }

  slot {
    box-sizing: border-box;
    min-inline-size: 0;
    min-block-size: 0;
    pointer-events: none;
  }

  slot[name="overlay-top"] {
    grid-area: top;
    display: grid;
    grid-template-columns:
      minmax(0, 1fr) var(--wzc-slideshow-control-inline-size)
      var(--wzc-control-dock-gap) var(--wzc-camera-switcher-inline-size)
      var(--wzc-control-dock-gap) var(--wzc-slideshow-control-inline-size)
      minmax(0, 1fr);
    align-items: center;
    padding-block: var(--wzc-camera-overlay-block-inset);
  }

  slot[name="overlay-top"]::slotted([data-component-type="camera_switcher"]) {
    grid-column: 4;
    justify-self: stretch;
  }

  slot[name="overlay-top"]::slotted([data-component-type="slideshow"]) {
    grid-column: 2;
    justify-self: stretch;
  }

  slot[name="overlay-top"]::slotted([data-component-type="activity_alerts"]) {
    display: none;
    grid-column: 6;
    place-self: center;
  }

  slot[name="overlay-top"].slideshow-only::slotted(
      [data-component-type="slideshow"]
    ) {
    --wzc-slideshow-justify-items: center;
    grid-column: 1 / -1;
    justify-self: center;
    inline-size: var(--wzc-slideshow-control-inline-size);
  }

  slot[name="overlay-left"] {
    grid-area: left;
    display: grid;
    align-items: stretch;
    justify-items: center;
  }

  slot[name="overlay-media"] {
    grid-area: media;
  }

  slot[name="overlay-right"] {
    grid-area: right;
  }

  slot[name="overlay-media"],
  slot[name="overlay-right"] {
    display: grid;
    place-items: center;
  }

  .camera-overlay-lower {
    grid-area: lower;
    --wzc-camera-control-size: var(--wzc-camera-lower-control-size);
    --wzc-camera-control-icon-size: var(--wzc-camera-lower-control-icon-size);
    display: grid;
    grid-template-columns: minmax(0, 1fr) max-content minmax(0, 1fr);
    align-items: end;
    gap: var(--wzc-control-dock-gap);
    pointer-events: none;
  }

  .camera-overlay-lower > slot,
  .camera-overlay-center {
    display: grid;
    grid-auto-columns: max-content;
    grid-auto-flow: column;
    align-items: end;
    gap: var(--wzc-control-dock-gap);
    min-inline-size: 0;
    pointer-events: none;
  }

  slot[name="controls-leading"] {
    grid-column: 1;
    justify-self: end;
  }

  .camera-overlay-center {
    grid-column: 2;
    justify-self: center;
  }

  slot[name="controls-trailing"] {
    grid-column: 3;
    justify-self: end;
  }

  slot[name="overlay-metadata"] {
    grid-area: metadata;
    display: grid;
    align-items: center;
  }

  .camera-carousel.square-camera-corners {
    --wzc-live-radius: var(--wzc-camera-square-radius);
  }

  .camera-carousel.camera-shadow-small {
    box-shadow: var(--wzc-shadow-small);
  }

  .camera-carousel.camera-shadow-none {
    box-shadow: none;
  }

  .camera-carousel.camera-carousel-interactive {
    touch-action: pan-y;
  }

  .swiper-wrapper {
    grid-column: 1 / -1;
    grid-row: 1 / -1;
    position: relative;
    display: flex;
    box-sizing: content-box;
    block-size: 100%;
  }

  .swiper-slide {
    position: relative;
    flex-shrink: 0;
    block-size: 100%;
  }

  .camera-carousel:not(.camera-carousel-interactive) .swiper-slide {
    inline-size: 100% !important;
  }

  .carousel-navigation {
    grid-column: 2 / 5;
    grid-row: 1 / -1;
    z-index: 4;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    inline-size: var(--wzc-camera-control-size);
    block-size: var(--wzc-carousel-navigation-icon-size);
    padding: 0;
    color: var(--wzc-media-overlay-color);
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    opacity: 0;
    visibility: hidden;
    cursor: pointer;
    pointer-events: none;
    -webkit-tap-highlight-color: transparent;
  }

  .carousel-navigation.previous {
    align-self: center;
    justify-self: start;
  }

  .carousel-navigation.next {
    align-self: center;
    justify-self: end;
  }

  .carousel-navigation svg {
    display: block;
    inline-size: min(
      var(--wzc-carousel-navigation-icon-size),
      var(--wzc-camera-control-size)
    );
    block-size: min(
      var(--wzc-carousel-navigation-icon-size),
      var(--wzc-camera-control-size)
    );
    filter: drop-shadow(0 1px 2px var(--wzc-media-overlay-surface));
    pointer-events: none;
  }

  .carousel-navigation.visible {
    opacity: var(--wzc-carousel-navigation-opacity);
    visibility: visible;
    pointer-events: auto;
  }

  .carousel-navigation:disabled {
    visibility: hidden;
    pointer-events: none;
  }

  .carousel-navigation:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .carousel-navigation:hover:not(:disabled) {
      opacity: var(--wzc-carousel-navigation-hover-opacity);
    }
  }

  @container (max-width: ${responsiveWidths.narrow}) {
    slot[name="overlay-top"]::slotted([data-component-type="activity_alerts"]) {
      --wzc-stage-stack-button-size: var(--wzc-camera-control-size);
      --wzc-stage-stack-icon-size: var(--wzc-camera-control-icon-size);
      --wzc-stage-stack-button-color: var(--wzc-media-overlay-color);
      --wzc-stage-stack-button-hover-color: var(--wzc-color-warning);
      display: block;
      color: var(--wzc-media-overlay-color);
      background: var(--wzc-media-overlay-background);
      border: 1px solid var(--wzc-media-overlay-border-color);
      border-radius: var(--wzc-media-overlay-radius);
      box-shadow: var(--wzc-media-overlay-shadow);
      pointer-events: auto;
    }

    .camera-overlay-lower {
      position: relative;
      grid-column: 1 / -1;
      grid-row: 3;
      display: block;
      block-size: var(--wzc-compact-control-block-size);
      isolation: isolate;
    }

    .camera-overlay-lower::before {
      position: absolute;
      z-index: -1;
      inset-block: 0;
      inset-inline: var(--wzc-compact-control-gutter);
      background: var(--wzc-compact-control-background);
      content: "";
    }

    .camera-overlay-lower > slot,
    .camera-overlay-center {
      position: absolute;
      inset-block-end: 0;
      display: grid;
      align-items: end;
      gap: 0;
    }

    slot[name="controls-leading"] {
      inset-inline: 0;
      inline-size: 100%;
    }

    slot[name="controls-leading"]::slotted(*) {
      inline-size: 100%;
    }

    .camera-overlay-center {
      inset-inline-start: 50%;
      max-inline-size: calc(100% - 18rem);
      transform: translateX(-50%);
    }

    slot[name="controls-trailing"] {
      inset-inline-end: calc(
        var(--wzc-compact-control-gutter) + 3 *
          var(--wzc-compact-control-inline-size)
      );
      inline-size: var(--wzc-compact-control-inline-size);
    }
  }

  @container (max-width: ${responsiveWidths.compact}) {
    slot[name="controls-trailing"] {
      display: none;
    }

    .camera-overlay-center {
      max-inline-size: calc(100% - 18rem);
    }
  }
`;
