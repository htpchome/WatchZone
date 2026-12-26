import { css } from "lit";

export const companionStageStyles = css`
  :host(.companion-landscape-immersive) .companion-stage-dialog {
    --wzc-media-safe-area-underlap: 0px;
    position: fixed !important;
    top: var(--wzc-immersive-viewport-top, 0px) !important;
    left: var(--wzc-immersive-viewport-left, 0px) !important;
    box-sizing: border-box;
    inline-size: var(--wzc-immersive-viewport-width, 100dvw) !important;
    max-inline-size: none !important;
    block-size: var(--wzc-immersive-viewport-height, 100dvh) !important;
    height: var(--wzc-immersive-viewport-height, 100dvh) !important;
    margin: 0 !important;
    overflow: hidden;
    overscroll-behavior: none;
    padding-block: calc(
        var(--wzc-immersive-safe-top, 0px) + var(--wzc-stage-landscape-padding)
      )
      max(
        var(--wzc-immersive-safe-bottom, 0px),
        var(--wzc-stage-landscape-padding)
      );
    padding-inline: max(
        var(--wzc-immersive-safe-left, 0px),
        var(--wzc-stage-landscape-padding)
      )
      max(
        var(--wzc-immersive-safe-right, 0px),
        var(--wzc-stage-landscape-padding)
      );
    background: var(--wzc-card-background, var(--wzc-card-native-background));
  }

  :host(.companion-landscape-immersive) .companion-stage-dialog > .shell {
    inline-size: 100%;
    block-size: 100% !important;
    height: 100% !important;
    min-block-size: 0;
    container-type: size;
  }

  /* Size side-by-side camera tracks from the allocated
     height, bounded by the space needed for the activity surface. Container
     units read the fixed shell, never rendered media or list content. */
  :host(.companion-landscape-immersive)
    .shell[data-stage-camera-column]
    > .stage-grid[data-stage-presentation="wide-short"]:not(
      :has(> [data-module-type="camera_preview"])
    ) {
    block-size: 100%;
    min-block-size: 0;
    --wzc-stage-camera-track: minmax(
      0,
      min(
        calc(
          (
              100cqb - var(
                  --wzc-stage-camera-bar-block-size,
                  var(--wzc-camera-navigation-block-size)
                ) - var(--wzc-stage-module-gap)
            ) *
            var(--wzc-camera-stage-aspect-ratio)
        ),
        calc(
          100cqi - min(
              50cqi,
              var(--wzc-stage-landscape-activity-min-inline-size)
            ) - var(--wzc-stage-module-gap)
        )
      )
    );
  }

  .companion-layout-toggle {
    position: absolute;
    z-index: 5;
    top: 0;
    left: 0;
    display: grid;
    place-items: center;
    inline-size: var(--wzc-camera-control-size);
    block-size: var(--wzc-camera-control-size);
    border: 0;
    padding: 0;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
  }

  .companion-layout-toggle img {
    inline-size: var(--wzc-camera-control-icon-size);
    block-size: var(--wzc-camera-control-icon-size);
    pointer-events: none;
  }
`;
