import { css } from "lit";

export const videoOverlayStyles = css`
  :host {
    display: contents;
  }
  dialog {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    max-width: none;
    max-height: none;
    box-sizing: border-box;
    border: 0;
    border-radius: var(--wzc-live-radius);
    background: transparent;
    overflow: hidden;
    color: var(--wzc-media-overlay-color);
  }
  .surface {
    position: absolute;
    inset: 0;
    background: var(--wzc-recorded-media-background);
    border-radius: inherit;
    overflow: visible;
  }
  wzc-recorded-video-player,
  wzc-recorded-snapshot-player {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  wzc-recorded-snapshot-player {
    border-radius: inherit;
    overflow: hidden;
  }
  dialog[data-dock-details] wzc-recorded-video-player {
    --wzc-recorded-details-top: auto;
    --wzc-recorded-details-bottom: 44px;
    --wzc-recorded-details-layer: 3;
  }
  wzc-recorded-video-player {
    --wzc-recorded-overlay-handle-size: 18px;
  }
  .overlay-media-actions {
    display: flex;
    gap: 4px;
  }
  .overlay-media-actions button {
    inline-size: 44px;
    block-size: 44px;
    background: transparent;
    color: var(--wzc-color-text-1);
  }
  .stage-resize-handle {
    position: absolute;
    inset-block-end: 0;
    inset-inline-start: 50%;
    transform: translateX(-50%);
    z-index: 2;
  }

  .header {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
  }

  wzc-recorded-video-player > .stage-resize-handle {
    pointer-events: auto;
    display: block;
    margin: 0;
    block-size: var(--wzc-recorded-overlay-handle-size);
  }

  wzc-recorded-video-player > .stage-resize-handle::before {
    block-size: 14px;
    inset-block-end: 2px;
  }

  wzc-recorded-video-player > .stage-resize-handle svg {
    block-size: 14px;
    inline-size: 14px;
    inset-inline-start: calc(50% - 7px);
    inset-block-end: 2px;
  }

  .title {
    position: absolute;
    inset-block-start: 8px;
    inset-inline-start: 50%;
    transform: translateX(-50%);
    max-inline-size: calc(100% - 112px);
    padding: 4px 10px;
    border-radius: var(--wzc-radius-pill);
    color: var(--wzc-media-overlay-color);
    background: var(--wzc-media-overlay-background);
    font-size: var(--wzc-font-size-small);
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
    pointer-events: none;
  }
  .close {
    pointer-events: auto;
    position: absolute;
    inset-block-start: 8px;
    inset-inline-end: 8px;
    display: grid;
    place-items: center;
    inline-size: 38px;
    block-size: 38px;
    padding: 0;
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: 50%;
    color: var(--wzc-media-overlay-color);
    background: var(--wzc-media-overlay-background);
  }
  .close:hover {
    background: var(--wzc-media-overlay-hover-background);
  }
  .close svg {
    inline-size: 24px;
    block-size: 24px;
  }
  wzc-toast-region {
    position: absolute;
    inset: auto 8px 52px;
  }
`;
