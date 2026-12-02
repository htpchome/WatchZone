import { css } from "lit";

export const minimalCameraStyles = css`
  :host,
  .viewport,
  .media {
    display: block;
    box-sizing: border-box;
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }

  .viewport {
    position: relative;
    aspect-ratio: var(--wzc-camera-stage-aspect-ratio);
    overflow: hidden;
    background: var(--wzc-camera-stage);
    border-radius: var(--wzc-live-radius);
    box-shadow: var(--wzc-live-shadow);
  }

  .media,
  .video-host,
  .video-host video,
  img,
  .placeholder {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
  }

  .media,
  .video-host {
    overflow: hidden;
  }

  .video-host[hidden] {
    display: none;
  }

  .video-host.webrtc:not(.selected) {
    opacity: 0;
    pointer-events: none;
  }

  .video-host video,
  img {
    display: block;
    object-fit: var(--wzc-live-fit, contain);
    background: transparent;
  }

  .placeholder {
    background: var(--wzc-camera-stage);
  }
`;
