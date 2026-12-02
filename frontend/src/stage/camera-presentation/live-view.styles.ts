import { css } from "lit";

export const cameraLiveViewStyles = css`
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

  .viewport {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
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
    will-change: transform;
  }

  .media-surface.pannable {
    cursor: move;
    touch-action: none;
  }

  .media-surface.interacting {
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
`;
