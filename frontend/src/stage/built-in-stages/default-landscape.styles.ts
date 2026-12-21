import { css } from "lit";
import { responsiveWidths } from "../../styles/responsive-widths";
import { boundedActivityStyles } from "../layout-runtime.styles";

export const landscapeStageStyles = css`
  /* Reserve a complete preview row, including its metadata and padding. */
  .stage-grid[data-layout-node$="landscape-layout-root"][data-stage-variant="default"] {
    --wzc-landscape-camera-preferred-inline-size: calc(
      (200cqi - var(--wzc-stage-module-gap)) / 3
    );
    grid-template-columns:
      var(--wzc-landscape-camera-preferred-inline-size)
      minmax(0, 1fr);
    --wzc-landscape-preview-columns: 4;
    --wzc-landscape-preview-row-size: calc(
      (
          100cqi - 2 * var(--wzc-preview-grid-padding) -
            (var(--wzc-landscape-preview-columns) - 1) *
            var(--wzc-stage-module-gap)
        ) /
        var(--wzc-landscape-preview-columns) /
        (var(--wzc-camera-stage-aspect-ratio)) +
        var(
          --wzc-landscape-preview-metadata-size,
          var(--wzc-preview-metadata-block-size)
        ) +
        2 * var(--wzc-preview-grid-padding) +
        var(--wzc-stage-stack-button-size) + var(--wzc-stage-activity-gap)
    );
  }

  :host(.height-mode-fill-container)
    .stage-grid[data-layout-node$="landscape-layout-root"][data-stage-variant="default"] {
    --wzc-stage-flex-track-min: var(--wzc-landscape-preview-row-size);
  }

  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns]:not([data-preview-meta])
    ) {
    --wzc-landscape-preview-metadata-size: 0px;
  }

  @container (width < ${responsiveWidths.extraWide}) {
    .stage-grid[data-layout-node$="landscape-layout-root"][data-stage-variant="default"] {
      --wzc-landscape-preview-columns: 3;
    }
  }

  @container (width < ${responsiveWidths.wide}) {
    .stage-grid[data-layout-node$="landscape-layout-root"][data-stage-variant="default"] {
      --wzc-landscape-preview-columns: 2;
    }
  }

  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="1"]
    ) {
    --wzc-landscape-preview-columns: 1;
  }
  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="2"]
    ) {
    --wzc-landscape-preview-columns: 2;
  }
  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="3"]
    ) {
    --wzc-landscape-preview-columns: 3;
  }
  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="4"]
    ) {
    --wzc-landscape-preview-columns: 4;
  }
  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="5"]
    ) {
    --wzc-landscape-preview-columns: 5;
  }
  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="6"]
    ) {
    --wzc-landscape-preview-columns: 6;
  }
  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="7"]
    ) {
    --wzc-landscape-preview-columns: 7;
  }
  .stage-grid[data-layout-node$="landscape-layout-root"]:has(
      [data-preview-columns="8"]
    ) {
    --wzc-landscape-preview-columns: 8;
  }

  /* Fit this composition to HA's measured allocation before sizing its rows. */
  :host(.height-mode-fit-viewport)
    ha-card:has(
      [data-layout-node$="landscape-layout-root"][data-stage-variant="default"]
    ) {
    block-size: var(
      --wzc-fit-viewport-block-size,
      calc(100dvh - var(--wzc-ha-header-height))
    );
    min-block-size: 0;
  }

  :host(.height-mode-fill-container.panel-view-natural-height)
    ha-card:has(
      [data-layout-node$="landscape-layout-root"][data-stage-variant="default"]
    ) {
    block-size: 100%;
    min-block-size: 0;
  }

  :host(
      :is(
        .height-mode-fit-viewport,
        .height-mode-fill-container.panel-view-natural-height
      )
    )
    .shell:has(
      > [data-layout-node$="landscape-layout-root"][data-stage-variant="default"]
    ) {
    container-type: size;
  }

  :host(
      :is(
        .height-mode-fit-viewport,
        .height-mode-fill-container.panel-view-natural-height
      )
    )
    .stage-grid[data-layout-node$="landscape-layout-root"][data-stage-variant="default"] {
    --wzc-landscape-preview-reserved-size: min(
      var(--wzc-landscape-preview-row-size),
      45cqb
    );
    /* A manual pull can use tile space while keeping the Preview controls visible. */
    --wzc-stage-flex-track-min: min(
      var(--wzc-landscape-preview-reserved-size),
      var(--wzc-stage-stack-button-size) + var(--wzc-stage-activity-gap) + 2 *
        var(--wzc-preview-grid-padding)
    );
    --wzc-landscape-camera-room: calc(
      100cqb - var(--wzc-camera-navigation-block-size) - 2 *
        var(--wzc-stage-module-gap)
    );
    --wzc-camera-stage-max-block-size: max(
      0px,
      var(--wzc-landscape-camera-room) - var(--wzc-stage-flex-track-min)
    );
    /* Let Activity absorb width that the camera cannot use at its aspect ratio. */
    grid-template-columns:
      min(
        var(--wzc-landscape-camera-preferred-inline-size),
        calc(
          max(
              0px,
              var(--wzc-landscape-camera-room) - var(
                  --wzc-landscape-preview-reserved-size
                )
            ) *
            (var(--wzc-camera-stage-aspect-ratio))
        )
      )
      minmax(0, 1fr);
  }

  [data-layout-node$="landscape-layout-root"][data-stage-variant="default"]
    [data-module-type="camera"],
  [data-layout-node$="landscape-layout-root"][data-stage-variant="default"]
    [data-module-type="camera"]
    > * {
    max-block-size: var(--wzc-camera-stage-max-block-size, none);
  }

  [data-stage-variant="default"]
    > [data-layout-node$="landscape-activity-surface"] {
    ${boundedActivityStyles}
    --wzc-activity-list-max-block-size: none;
    --wzc-recording-list-max-block-size: none;
    --wzc-export-list-max-block-size: none;
  }
`;
