import { css } from "lit";

export const previewTileStyles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  .tile {
    position: relative;
    overflow: visible;
    border-radius: var(--wzc-live-radius);
    background: var(--wzc-color-surface-secondary);
    box-shadow: var(--wzc-live-shadow);
  }
  .picture {
    position: relative;
    aspect-ratio: var(--wzc-camera-stage-aspect-ratio, 16 / 9);
    background: var(--wzc-camera-stage);
    overflow: hidden;
    border-radius: inherit;
  }
  .has-meta .picture {
    border-end-start-radius: 0;
    border-end-end-radius: 0;
  }
  .tile::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 3;
    box-sizing: border-box;
    border: var(--wzc-camera-activity-outline-width) solid transparent;
    border-radius: inherit;
  }
  .tile.alert::after {
    border-color: var(--wzc-camera-alert-outline-color);
  }
  .tile.detection::after {
    border-color: var(--wzc-camera-detection-outline-color);
  }
  .presentation {
    --wzc-camera-overlay-grid-rows: 0 minmax(0, 1fr) 0;
    --wzc-camera-overlay-grid-columns: 0 minmax(0, 1fr) 0;
    --wzc-live-shadow: none;
    --wzc-live-radius: 0;
    --wzc-live-source-grid-area: 1 / 1 / -1 / -1;
    --wzc-live-source-block-alignment: start;
    --wzc-live-source-inline-alignment: end;
    --wzc-live-source-margin: 0.5rem;
    position: absolute;
    inset: 0;
    block-size: 100%;
    inline-size: 100%;
    pointer-events: none;
  }
  .open-camera {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    background: transparent;
    border: 0;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .open-camera:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -3px;
  }
  .metadata {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 36px;
    block-size: 36px;
    padding-inline: 0.75rem 0.25rem;
  }
  .name {
    min-inline-size: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--wzc-font-size-body, 0.875rem);
    font-weight: 600;
    color: var(--wzc-color-text-1);
  }
  .lights {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    min-inline-size: 0;
    block-size: 36px;
    overflow: visible;
    position: relative;
    z-index: 4;
  }
  .status {
    position: absolute;
    inset-inline-start: 0.5rem;
    inset-block-end: 0.5rem;
    max-inline-size: calc(100% - 1rem);
    padding: 0.25rem 0.5rem;
    border-radius: var(--wzc-radius-small);
    background: var(--wzc-media-overlay-background);
    color: var(--wzc-media-overlay-color);
    font-size: 0.75rem;
    pointer-events: none;
  }
`;
