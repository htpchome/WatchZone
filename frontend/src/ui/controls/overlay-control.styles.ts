import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

const overlayControlBaseStyles = css`
  .round-button,
  .control-button {
    appearance: none;
    box-sizing: border-box;
    cursor: pointer;
    display: grid;
    font: inherit;
    padding: 0;
    place-items: center;
    touch-action: var(--wzc-control-touch-action, manipulation);
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .round-button:focus-visible,
  .control-button:focus-visible {
    outline: 2px solid var(--wzc-color-primary, currentcolor);
    outline-offset: 2px;
  }

  .round-button:disabled,
  .control-button:disabled {
    cursor: not-allowed;
    opacity: var(--wzc-control-disabled-opacity, 0.55);
  }
`;

/** One responsive size contract shared by every media-overlay control. */
export const mediaOverlayControlSizingStyles = css`
  :host,
  .control-button,
  .round-button,
  .wzc-media-overlay-button {
    --wzc-control-size: var(--wzc-camera-control-size);
    --wzc-control-icon-size: var(--wzc-camera-control-icon-size);
    --wzc-overlay-control-gap: 0.4rem;
    --wzc-overlay-control-inline-padding: 0.55rem;
    --wzc-overlay-control-text-size: 0.78rem;
    --wzc-overlay-control-status-size: 0.72rem;
    --wzc-overlay-control-label-size: 0.68rem;
  }

  .round-button {
    --wzc-round-button-size: var(--wzc-control-size);
    --wzc-overlay-control-min-size: var(--wzc-control-size);
  }

  @container (max-width: ${responsiveWidths.compact}) {
    :host,
    .control-button,
    .round-button,
    .wzc-media-overlay-button {
      --wzc-overlay-control-gap: 0.3rem;
      --wzc-overlay-control-inline-padding: 0.42rem;
      --wzc-overlay-control-text-size: 0.7rem;
      --wzc-overlay-control-status-size: 0.64rem;
      --wzc-overlay-control-label-size: 0.68rem;
    }
  }
`;

/** Responsive badge geometry for status presented inside media overlays. */
export const mediaOverlayBadgeSizingStyles = css`
  .source-indicator {
    --wzc-badge-font-size: var(--wzc-font-size-small);
    --wzc-badge-padding: 0.25em 0.6em;
  }

  @container (max-width: ${responsiveWidths.compact}) {
    .source-indicator {
      --wzc-badge-font-size: 0.65rem;
      --wzc-badge-padding: 0.18em 0.45em;
    }
  }

  @container (max-height: 360px) {
    .source-indicator {
      --wzc-badge-font-size: 0.625rem;
      --wzc-badge-padding: 0.16em 0.4em;
    }
  }

  @container (max-height: 240px) {
    .source-indicator {
      --wzc-badge-font-size: 0.55rem;
      --wzc-badge-padding: 0.12em 0.36em;
    }
  }
`;

/** Shared media-overlay surface for source and transport status pills. */
export const mediaOverlayBadgeSurfaceStyles = css`
  .source-indicator {
    --wzc-badge-color: var(--wzc-media-overlay-color);
    --wzc-badge-background: var(--wzc-media-overlay-background);
    --wzc-badge-border-color: var(--wzc-media-overlay-border-color);
    --wzc-badge-shadow: var(--wzc-media-overlay-shadow);
  }
`;

/** Shared geometry and interaction contract for circular overlay controls. */
export const roundButtonStyles = [
  overlayControlBaseStyles,
  mediaOverlayControlSizingStyles,
  css`
    .round-button {
      position: relative;
      z-index: 1;
      inline-size: var(
        --wzc-round-button-size,
        var(--wzc-camera-control-size, 2.75rem)
      );
      block-size: var(
        --wzc-round-button-size,
        var(--wzc-camera-control-size, 2.75rem)
      );
      min-inline-size: var(--wzc-overlay-control-min-size, 2.75rem);
      min-block-size: var(--wzc-overlay-control-min-size, 2.75rem);
      color: var(--wzc-round-button-color, currentcolor);
      background: var(--wzc-round-button-background, transparent);
      border: 0;
      border-radius: 50%;
      box-shadow: inset 0 0 0 1px
        var(--wzc-round-button-border-color, currentcolor);
      --wzc-control-touch-action: var(
        --wzc-round-button-touch-action,
        manipulation
      );
    }

    .round-button > svg,
    .round-button > ha-icon {
      display: block;
      inline-size: var(--wzc-round-button-icon-size, 60%);
      block-size: var(--wzc-round-button-icon-size, 60%);
      margin: 0;
      pointer-events: none;
    }

    .round-button > ha-icon {
      --mdc-icon-size: 100%;
    }

    @media (hover: hover) and (pointer: fine) {
      .round-button:hover:not(:disabled) {
        background: var(
          --wzc-round-button-hover-background,
          var(--wzc-round-button-background, transparent)
        );
      }
    }

    @media (hover: none) {
      .round-button:hover,
      .round-button:active {
        background: var(--wzc-round-button-background, transparent);
      }
    }
  `,
];

/** One surface and state palette for controls painted over camera media. */
export const mediaOverlaySurfaceStyles = css`
  .wzc-media-overlay-surface {
    --wzc-round-button-color: var(--wzc-media-overlay-color);
    --wzc-round-button-background: var(--wzc-media-overlay-background);
    --wzc-round-button-border-color: var(--wzc-media-overlay-border-color);
    --wzc-round-button-hover-background: var(
      --wzc-media-overlay-hover-background
    );
  }

  .control-button,
  .wzc-media-overlay-surface {
    color: var(--wzc-control-color, var(--wzc-media-overlay-color));
    background: var(
      --wzc-control-background,
      var(--wzc-media-overlay-background)
    );
  }

  .control-button.active,
  .wzc-media-overlay-surface.active {
    background: var(--wzc-media-overlay-hover-background);
    color: var(--wzc-media-overlay-color);
  }

  @media (hover: hover) and (pointer: fine) {
    .control-button:hover:not(:disabled),
    button.wzc-media-overlay-surface:hover:not(:disabled) {
      background: var(
        --wzc-control-hover-background,
        var(--wzc-media-overlay-hover-background)
      );
      color: var(--wzc-control-hover-color, var(--wzc-media-overlay-color));
    }
  }
`;

/** Shared geometry and states for square media-overlay controls. */
export const mediaOverlayControlButtonStyles = [
  overlayControlBaseStyles,
  mediaOverlayControlSizingStyles,
  mediaOverlaySurfaceStyles,
  css`
    .control-button {
      border: 1px solid
        var(--wzc-control-border-color, var(--wzc-media-overlay-border-color));
      border-radius: var(--wzc-media-action-radius);
      box-shadow: var(--wzc-control-shadow, var(--wzc-media-overlay-shadow));
      inline-size: var(--wzc-control-size, var(--wzc-camera-control-size));
      block-size: var(--wzc-control-size, var(--wzc-camera-control-size));
      min-inline-size: 0;
      min-block-size: 0;
    }

    .control-button svg {
      block-size: var(--wzc-control-icon-size);
      fill: currentcolor;
      inline-size: var(--wzc-control-icon-size);
      overflow: visible;
      pointer-events: none;
    }
  `,
];
