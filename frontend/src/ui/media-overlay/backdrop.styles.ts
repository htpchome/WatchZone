import { css } from "lit";

export const mediaBackdropStyles = css`
  .media-backdrop {
    position: absolute;
    inset: -24px;
    inline-size: calc(100% + 48px);
    block-size: calc(100% + 48px);
    display: var(--wzc-live-backdrop-display, block);
    object-fit: cover;
    filter: blur(12px) brightness(0.68);
    pointer-events: none;
  }

  .media-backdrop[hidden] {
    display: var(--wzc-live-backdrop-display, block);
    visibility: hidden;
  }

  .media-backdrop[data-still] {
    /* Upscaling the tiny still softens it without a live filter layer. */
    filter: none;
    opacity: 0.68;
  }
`;
