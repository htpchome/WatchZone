import { css } from "lit";

export const reviewsStyles = css`
  :host {
    box-sizing: border-box;
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
  }

  :host([presentation="recent-thumbnails"]) {
    --wzc-carousel-item-inline-size: 104px;
    --wzc-module-intrinsic-block-size: 104px;
    block-size: 104px;
    min-block-size: 104px;
    max-block-size: 104px;
  }
  .recent-strip {
    display: block;
    position: relative;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }
  .recent-page {
    appearance: none;
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: 36px;
    z-index: 3;
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-radius-small);
    color: var(--wzc-media-overlay-color);
    background: var(--wzc-media-overlay-background);
    opacity: 0;
    pointer-events: none;
    padding: 0;
    cursor: pointer;
    touch-action: manipulation;
  }
  .recent-page:last-child {
    inset-inline-start: auto;
    inset-inline-end: 0;
  }
  .recent-strip:has(:focus-visible) .recent-page {
    opacity: 1;
    pointer-events: auto;
  }
  .recent-page:disabled {
    cursor: default;
  }
  .recent-page:disabled svg {
    opacity: var(--wzc-control-disabled-opacity);
  }
  .recent-page svg {
    width: 24px;
    height: 24px;
  }
  .recent-page:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    .recent-strip:hover .recent-page {
      opacity: 1;
      pointer-events: auto;
    }
    .recent-page:hover:not(:disabled) {
      background: var(--wzc-media-overlay-hover-background);
    }
  }
`;
