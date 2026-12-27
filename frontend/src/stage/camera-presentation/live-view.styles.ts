import { css } from "lit";

import { mediaBackdropStyles } from "../../ui/media-overlay/backdrop.styles";
import { mediaOverlayLayoutStyles } from "../../ui/media-overlay/layout.styles";
import { cameraSuspendedPresentationStyles } from "./suspended-presentation.styles";

export const cameraLiveViewStyles = css`
  ${mediaOverlayLayoutStyles}
  ${mediaBackdropStyles}
  ${cameraSuspendedPresentationStyles}

  :host {
    position: relative;
    display: block;
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
    overflow: hidden;
    color: var(--wzc-color-text-1);
  }

  :host([popover]) {
    container-type: inline-size;
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    border: 0;
    max-inline-size: none;
    max-block-size: none;
    background: var(--wzc-live-background);
  }

  .viewport {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: auto;
    min-block-size: 0;
    overflow: hidden;
    background: transparent;
    border-radius: var(--wzc-live-radius, var(--wzc-radius-large, 8px));
    box-shadow: var(--wzc-live-shadow, none);
  }

  .viewport:fullscreen,
  .viewport:-webkit-full-screen {
    position: fixed;
    inset: 0;
    inline-size: 100vw;
    block-size: 100vh;
    aspect-ratio: auto;
    background: var(--wzc-live-background);
    border-radius: 0;
  }

  .viewport:popover-open {
    position: fixed;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    max-inline-size: none;
    max-block-size: none;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    overscroll-behavior: contain;
    background: var(--wzc-live-background);
    --wzc-live-fit: contain;
  }

  .viewport:popover-open .media-surface {
    touch-action: none;
  }

  .viewport:popover-open .source-indicator {
    margin-block-start: var(--wzc-safe-area-inset-top, 0px);
    margin-inline-end: calc(8px + var(--wzc-safe-area-inset-right, 0px));
  }

  .media-surface {
    position: relative;
    grid-column: 1 / -1;
    grid-row: 1 / -1;
    inline-size: 100%;
    block-size: 100%;
    overflow: hidden;
    transform-origin: center;
    /* Vertical motion remains page scroll; horizontal motion belongs to the
       camera carousel. This also prevents native double-tap zoom from racing
       the shared display-zoom gesture. */
    touch-action: pan-y;
    user-select: none;
  }

  .media-surface.zoomable {
    will-change: transform;
  }

  .media-backdrop[data-still] + .media-surface.zoomable {
    will-change: auto;
  }

  .media-surface.pannable {
    cursor: move;
    touch-action: none;
  }

  .media-surface.interacting,
  .media-surface.stage-resize-active {
    cursor: move;
  }

  .generic-fallback,
  .fallback-image {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
  }

  .generic-fallback {
    display: grid;
    place-items: center;
    color: var(--wzc-placeholder-color, var(--wzc-color-text-2));
    background: transparent;
  }

  .generic-fallback svg {
    inline-size: clamp(3rem, 14cqi, 6rem);
    block-size: auto;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2.25;
    opacity: 0.55;
  }

  .fallback-image {
    color: var(--wzc-placeholder-color, var(--wzc-media-placeholder-color));
    display: block;
    object-fit: var(--wzc-live-fit, contain);
    background: transparent;
    -webkit-user-drag: none;
  }

  .fallback-host,
  .webrtc-host,
  video {
    position: absolute;
    inset: 0;
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }

  .fallback-host[hidden] {
    display: none;
  }

  .fallback-host.candidate {
    opacity: 0;
    pointer-events: none;
  }

  video.webrtc.candidate {
    opacity: 0;
    pointer-events: none;
  }

  .fallback-host video,
  video {
    object-fit: var(--wzc-live-fit, contain);
    background: transparent;
    pointer-events: none;
  }

  .source-indicator {
    grid-area: var(--wzc-live-source-grid-area, 1 / 1 / 2 / -1);
    align-self: var(--wzc-live-source-block-alignment, center);
    justify-self: var(--wzc-live-source-inline-alignment, end);
    z-index: 1;
    inline-size: max-content;
    max-inline-size: calc(100% - 16px);
    margin: var(--wzc-live-source-margin, 0 8px 0 0);
    box-sizing: border-box;
    block-size: auto;
    display: inline-flex;
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .source-indicator.visible {
    opacity: 1;
    visibility: visible;
  }

  .viewport:fullscreen .source-indicator,
  .viewport:-webkit-full-screen .source-indicator {
    margin-block-start: max(0.5rem, env(safe-area-inset-top, 0px));
    margin-inline-end: calc(0.5rem + env(safe-area-inset-right, 0px));
  }

  .player-tools {
    grid-column: 1 / -1;
    grid-row: 1 / -1;
    align-self: stretch;
    justify-self: stretch;
    z-index: 2;
  }
`;
