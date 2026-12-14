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
    block-size: 112px;
  }
  .recent-strip {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) 32px;
    gap: 4px;
    block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
  }
  .recent-page {
    appearance: none;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-small);
    color: var(--wzc-color-text-1);
    background: var(--wzc-color-surface-secondary);
    padding: 0;
    cursor: pointer;
    touch-action: manipulation;
  }
  .recent-page:disabled {
    opacity: var(--wzc-control-disabled-opacity);
    cursor: default;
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
    .recent-page:hover:not(:disabled) {
      background: var(--wzc-color-fill-primary);
    }
  }
`;
