import { css } from "lit";

import { responsiveWidths } from "../../../styles/responsive-widths";

import { mediaOverlayButtonStyles } from "../../../ui/media-overlay/button.styles";
import { mediaOverlayLayoutStyles } from "../../../ui/media-overlay/layout.styles";

const cameraPrivateStyles = css`
  ${mediaOverlayLayoutStyles}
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

  :host,
  .camera-carousel,
  .camera-view {
    display: block;
  }

  :host([stage-constrained]) {
    --wzc-stage-resize-handle-visibility: hidden;
  }

  :host([overlay-buttons-position="left"]) {
    --wzc-companion-video-toggle-alignment: right;
    --wzc-live-controls-left: var(--wzc-camera-control-inline-inset);
    --wzc-live-controls-right: auto;
    --wzc-live-controls-overflow-left: calc(100% + var(--wzc-control-dock-gap));
    --wzc-live-controls-overflow-right: auto;
    --wzc-live-controls-safe-left: var(--wzc-safe-area-inset-left);
    --wzc-live-controls-safe-right: 0px;
  }

  .camera-carousel {
    container-type: inline-size;
    position: relative;
    display: grid;
    grid-template-columns: var(--wzc-camera-overlay-grid-columns);
    grid-template-rows: minmax(0, 1fr);
    overflow: hidden;
    background: var(--wzc-camera-stage);
    border-radius: var(--wzc-live-radius);
    box-shadow: var(--wzc-live-shadow);
  }

  :host([fullscreen-viewport]) {
    block-size: 100% !important;
    aspect-ratio: auto !important;
  }

  :host([fullscreen-viewport]) .camera-carousel {
    --wzc-camera-stage-max-block-size: none;
    --wzc-live-radius: 0px;
    --wzc-stage-resize-handle-visibility: hidden;
    --wzc-live-fit: contain;
  }

  :host([fullscreen-viewport]) .camera-carousel .overlay-top {
    padding-block-start: max(
      var(--wzc-camera-overlay-block-inset),
      var(--wzc-safe-area-inset-top, 0px)
    );
  }

  :host([fullscreen-viewport])
    .camera-carousel
    slot[name="overlay-top"]::slotted([presentation="overlay"]:not([hidden])) {
    display: block;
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
    container-type: size;
    position: absolute;
    z-index: 3;
    inset: 0;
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

  .overlay-top {
    grid-column: 1 / -1;
    padding-inline: var(--wzc-camera-control-inline-inset);
    grid-row: 1;
    display: grid;
    grid-template-columns:
      minmax(0, 1fr) var(--wzc-slideshow-control-inline-size)
      var(--wzc-control-dock-gap) minmax(0, max-content)
      var(--wzc-control-dock-gap) var(--wzc-slideshow-control-inline-size)
      minmax(0, 1fr);
    align-items: center;
    padding-block: var(--wzc-camera-overlay-block-inset);
  }

  .overlay-top.covered {
    display: none;
    pointer-events: none;
  }

  .overlay-top.with-recording:not(.without-switcher) {
    grid-template-columns:
      minmax(
        calc(var(--wzc-camera-control-size) + var(--wzc-control-dock-gap)),
        1fr
      )
      var(--wzc-slideshow-control-inline-size) var(--wzc-control-dock-gap)
      minmax(0, max-content) var(--wzc-control-dock-gap)
      var(--wzc-camera-control-size) minmax(0, 1fr);
  }

  .overlay-top slot::slotted(*) {
    grid-row: 1;
  }

  slot[name="overlay-top"] {
    display: contents;
  }
  .recording-indicator {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
    display: grid;
    place-items: center;
    inline-size: var(--wzc-camera-control-size);
    margin-inline-end: calc(
      var(--wzc-camera-control-size) + var(--wzc-control-dock-gap)
    );
    padding: 0;
    pointer-events: auto;
    background: var(--wzc-media-overlay-hover-background);
    box-shadow: var(--wzc-media-overlay-shadow);
  }
  .recording-indicator.dimmed {
    opacity: var(--wzc-media-overlay-dimmed-opacity);
  }
  .recording-indicator:disabled {
    cursor: not-allowed;
  }
  .overlay-top.slideshow-running .recording-indicator {
    margin-inline-end: calc(
      var(--wzc-slideshow-control-inline-size) + var(--wzc-control-dock-gap)
    );
  }
  .overlay-top.without-slideshow .recording-indicator {
    margin-inline-end: 0;
  }
  slot[name="overlay-top"]::slotted([data-component-type="camera_switcher"]) {
    grid-column: 4;
    inline-size: max(8.5rem, var(--wzc-camera-switcher-inline-size));
    max-inline-size: 100%;
  }

  slot[name="overlay-top"]::slotted(
      [data-component-type="camera_switcher"][compact]
    ) {
    inline-size: var(--wzc-control-size);
  }

  slot[name="overlay-top"]::slotted([data-component-type="slideshow"]) {
    grid-column: 2;
    justify-self: stretch;
  }

  slot[name="overlay-top"]::slotted([data-component-type="activity_alerts"]) {
    grid-column: 6;
    justify-self: start;
  }

  .overlay-top.without-switcher:not(.covered) {
    display: flex;
    justify-content: center;
    gap: var(--wzc-control-dock-gap);
  }

  .overlay-top.without-switcher .recording-indicator {
    margin-inline-end: 0;
  }

  .overlay-top.without-switcher
    slot::slotted([data-component-type="slideshow"]) {
    inline-size: var(--wzc-camera-control-size);
  }

  .overlay-top.without-switcher.without-slideshow
    slot::slotted([data-component-type="slideshow"]) {
    display: none;
  }

  .overlay-top.without-switcher.slideshow-running
    slot::slotted([data-component-type="slideshow"]) {
    inline-size: var(--wzc-slideshow-control-inline-size);
  }

  .overlay-left,
  .overlay-media,
  .overlay-right,
  .overlay-metadata {
    display: grid;
    place-items: center;
    grid-row: 2;
  }
  .overlay-left {
    grid-column: 1;
  }
  .overlay-media {
    grid-column: 2;
  }
  .overlay-right {
    grid-column: 3;
  }
  .overlay-metadata {
    grid-column: 1 / -1;
    grid-row: 3;
  }

  .camera-overlay-lower {
    position: absolute;
    inset-inline: var(--wzc-camera-side-lane-inline-size);
    inset-block-end: var(--wzc-camera-overlay-metadata-row-size);
    display: grid;
    grid-template-columns: minmax(0, 1fr) max-content minmax(0, 1fr);
    align-items: end;
    gap: var(--wzc-control-dock-gap);
    pointer-events: none;
  }

  .camera-overlay-lower > slot,
  .camera-overlay-center {
    display: grid;
    grid-row: 1;
    grid-auto-columns: max-content;
    grid-auto-flow: column;
    align-items: end;
    gap: var(--wzc-control-dock-gap);
    min-inline-size: 0;
    pointer-events: none;
  }

  slot[name="controls-leading"],
  .camera-overlay-center {
    --wzc-camera-control-size: var(--wzc-camera-lower-control-size);
    --wzc-camera-control-icon-size: var(--wzc-camera-lower-control-icon-size);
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
    margin-right: var(--wzc-control-dock-gap);
  }

  :host([overlay-buttons-position="left"]) slot[name="controls-leading"] {
    grid-column: 3;
    justify-self: start;
  }

  :host([overlay-buttons-position="left"]) slot[name="controls-trailing"] {
    grid-column: 1;
    justify-self: start;
    margin-right: 0;
    margin-left: var(--wzc-control-dock-gap);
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
    grid-column: 2;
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

  .carousel-navigation[hidden] {
    display: none;
  }

  @container (max-width: ${responsiveWidths.compact}) {
    .carousel-navigation {
      display: none;
    }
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
`;

export const cameraStyles = [mediaOverlayButtonStyles, cameraPrivateStyles];
