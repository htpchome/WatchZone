import { css } from "lit";
export const recordingStageStyles = css`
  :host {
    display: block;
    position: absolute;
    z-index: 1;
    inset: 0;
    min-block-size: 0;
    background: var(--wzc-camera-stage);
  }
  .gap {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
    color: var(--wzc-recorded-media-loading-color);
    background: color-mix(in srgb, var(--wzc-camera-stage) 60%, transparent);
  }
`;
