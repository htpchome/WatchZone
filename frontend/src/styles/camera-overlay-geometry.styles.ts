import { css } from "lit";

/** Recompute dependent tokens where a responsive target-size override is applied. */
export const cameraOverlayGeometryTokens = css`
  --wzc-camera-side-lane-inline-size: calc(
    var(--wzc-camera-control-inline-inset) + var(--wzc-camera-control-size)
  );
  --wzc-camera-overlay-top-row-size: calc(
    var(--wzc-camera-control-size) + 12px
  );
  --wzc-camera-overlay-grid-columns: var(--wzc-camera-side-lane-inline-size)
    minmax(0, 1fr) var(--wzc-camera-side-lane-inline-size);
  --wzc-camera-overlay-grid-rows: var(--wzc-camera-overlay-top-row-size)
    minmax(0, 1fr) var(--wzc-camera-overlay-metadata-row-size);
  --wzc-slideshow-control-inline-size: calc(
    var(--wzc-camera-control-size) + 2.2rem
  );
  --wzc-carousel-navigation-icon-size: var(--wzc-camera-control-size);
`;
