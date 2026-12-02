import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";
import { mediaOverlayControlButtonStyles } from "../../ui/controls/overlay-control.styles";

const cameraControlsPrivateStyles = css`
  :host {
    display: grid;
    place-items: center;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
    container-type: size;
  }

  .desktop-controls {
    display: grid;
    align-items: center;
    justify-items: end;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
  }

  wzc-media-controls {
    display: grid;
    align-items: center;
    justify-items: var(--wzc-media-controls-inline-alignment);
    inline-size: var(--wzc-camera-side-lane-inline-size);
    block-size: 100%;
    pointer-events: none;
    --wzc-media-controls-inline-alignment: start;
  }

  .compact-controls {
    display: none;
  }

  @container (max-width: ${responsiveWidths.narrow}) {
    .desktop-controls {
      display: none;
    }

    .compact-controls {
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      box-sizing: border-box;
      inline-size: 100%;
      block-size: var(--wzc-compact-control-block-size);
      padding-inline: var(--wzc-compact-control-gutter);
      color: var(--wzc-media-overlay-color);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
    }

    .compact-controls.visible {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
    }

    .compact-leading,
    .compact-trailing {
      display: flex;
      align-items: stretch;
      block-size: var(--wzc-compact-control-block-size);
      pointer-events: auto;
    }

    .compact-leading {
      justify-self: start;
    }

    .compact-trailing {
      justify-self: end;
    }

    .compact-button.control-button {
      inline-size: var(--wzc-compact-control-inline-size);
      block-size: var(--wzc-compact-control-block-size);
      color: var(--wzc-media-overlay-color);
      background: var(--wzc-compact-control-background);
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }

    .compact-button.control-button svg {
      inline-size: var(--wzc-compact-control-icon-size);
      block-size: var(--wzc-compact-control-icon-size);
    }

    .audio-control,
    .more-control {
      position: relative;
      block-size: var(--wzc-compact-control-block-size);
    }

    .volume-popover,
    .more-popover {
      position: absolute;
      z-index: 4;
      inset-inline-start: 50%;
      inset-block-end: calc(100% - 1px);
      box-sizing: border-box;
      inline-size: var(--wzc-compact-control-inline-size);
      background: var(--wzc-compact-control-background);
      box-shadow: var(--wzc-media-overlay-shadow);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translateX(-50%);
    }

    .volume-popover {
      display: flex;
      align-items: center;
      justify-content: center;
      block-size: var(--wzc-compact-popover-block-size);
    }

    .volume-popover .volume {
      appearance: none;
      box-sizing: border-box;
      flex: none;
      inline-size: calc(var(--wzc-compact-popover-block-size) - 1rem);
      block-size: var(--wzc-compact-control-inline-size);
      margin: 0;
      padding: 0;
      background: transparent;
      cursor: pointer;
      touch-action: none;
      transform: rotate(-90deg);
    }

    .volume-popover .volume::-webkit-slider-runnable-track {
      block-size: 0.25rem;
      background: linear-gradient(
        to right,
        var(--wzc-media-volume-accent) 0%,
        var(--wzc-media-volume-accent) var(--wzc-live-range-progress, 0%),
        var(--wzc-media-volume-track) var(--wzc-live-range-progress, 0%),
        var(--wzc-media-volume-track) 100%
      );
      border-radius: var(--wzc-radius-pill);
    }

    .volume-popover .volume::-webkit-slider-thumb {
      appearance: none;
      inline-size: 0.8rem;
      block-size: 0.8rem;
      margin-block-start: -0.275rem;
      background: var(--wzc-media-volume-accent);
      border: 0;
      border-radius: 50%;
    }

    .volume-popover .volume::-moz-range-track {
      block-size: 0.25rem;
      background: var(--wzc-media-volume-track);
      border: 0;
      border-radius: var(--wzc-radius-pill);
    }

    .volume-popover .volume::-moz-range-progress {
      block-size: 0.25rem;
      background: var(--wzc-media-volume-accent);
      border-radius: var(--wzc-radius-pill);
    }

    .volume-popover .volume::-moz-range-thumb {
      inline-size: 0.8rem;
      block-size: 0.8rem;
      background: var(--wzc-media-volume-accent);
      border: 0;
      border-radius: 50%;
    }

    .audio-control.volume-expanded .volume-popover,
    .more-control.more-expanded .more-popover {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
    }

    .more-popover {
      display: flex;
      flex-direction: column;
    }

    .more-popover .compact-button {
      flex: none;
    }

    .compact-button:focus-visible,
    .volume:focus-visible {
      outline: 2px solid var(--wzc-color-primary);
      outline-offset: -2px;
    }

    @media (hover: hover) and (pointer: fine) {
      .audio-control:hover .volume-popover,
      .audio-control:focus-within .volume-popover,
      .more-control:hover .more-popover,
      .more-control:focus-within .more-popover {
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
      }
    }
  }
`;

export const cameraControlsStyles = [
  mediaOverlayControlButtonStyles,
  cameraControlsPrivateStyles,
];
