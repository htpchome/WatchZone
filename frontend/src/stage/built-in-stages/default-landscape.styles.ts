import { css } from "lit";
import { boundedActivityStyles } from "../layout-runtime.styles";

export const landscapeStageStyles = css`
  /* Keep at least one row of previews reachable at short dashboard heights. */
  .stage-grid[data-layout-node$="landscape-layout-root"][data-stage-variant="default"] {
    --wzc-stage-flex-track-min: calc(
      (100cqi - 3 * var(--wzc-stage-module-gap)) / 4 /
        (var(--wzc-camera-stage-aspect-ratio)) + 2.25rem
    );
  }

  [data-stage-variant="default"]
    > [data-layout-node$="landscape-activity-surface"] {
    ${boundedActivityStyles}
  }
`;
