import { css } from "lit";

/** Shared stage-local header, media row and footer geometry. */
export const mediaOverlayLayoutStyles = css`
  .media-overlay-layout {
    display: grid;
    grid-template-columns: var(--wzc-camera-overlay-grid-columns);
    grid-template-rows: var(--wzc-camera-overlay-grid-rows);
  }
`;
