import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

export const recordedVideoTransportStyles = css`
  :host {
    position: relative;
    display: block;
    box-sizing: border-box;
    container-name: recorded-transport;
    container-type: inline-size;
    inline-size: 100%;
    color: var(--wzc-recorded-transport-color);
    background: var(--wzc-recorded-transport-background);
    box-shadow: var(--wzc-media-overlay-shadow);
  }

  :host([viewport-edge]) {
    padding-block-end: env(safe-area-inset-bottom, 0px);
    padding-inline-start: env(safe-area-inset-left, 0px);
    padding-inline-end: env(safe-area-inset-right, 0px);
    background: var(--wzc-recorded-transport-background);
  }

  .transport {
    display: grid;
    grid-template-columns:
      var(--wzc-recorded-transport-control-size) minmax(2rem, 1fr)
      max-content max-content var(--wzc-recorded-transport-control-size)
      var(--wzc-recorded-transport-control-size);
    align-items: center;
    box-sizing: border-box;
    gap: var(--wzc-recorded-transport-gap);
    inline-size: 100%;
    padding: var(--wzc-recorded-transport-padding);
    color: inherit;
    background: transparent;
    border-radius: 0;
  }

  .transport.with-details {
    grid-template-columns:
      var(--wzc-recorded-transport-control-size) minmax(2rem, 1fr)
      max-content max-content repeat(
        3,
        var(--wzc-recorded-transport-control-size)
      );
  }

  .transport-button ha-icon {
    --mdc-icon-size: var(--wzc-recorded-transport-icon-size);
    pointer-events: none;
  }

  .resize-handle {
    pointer-events: none;
    position: absolute;
    inset-inline: 0;
    inset-block-end: 0;
    display: flex;
    justify-content: center;
    block-size: var(--wzc-recorded-overlay-handle-size, 12px);
  }

  .resize-handle slot,
  ::slotted(slot) {
    display: flex;
    justify-content: center;
    inline-size: 100%;
  }

  .transport-button {
    appearance: none;
    display: grid;
    box-sizing: border-box;
    place-items: center;
    inline-size: var(--wzc-recorded-transport-control-size);
    block-size: var(--wzc-recorded-transport-control-size);
    min-inline-size: 0;
    min-block-size: 0;
    padding: 0;
    color: var(--wzc-recorded-transport-icon-color);
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-small);
    cursor: pointer;
    flex: none;
    touch-action: manipulation;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .transport-button svg {
    display: block;
    inline-size: var(--wzc-recorded-transport-icon-size);
    block-size: var(--wzc-recorded-transport-icon-size);
    pointer-events: none;
  }

  .transport-button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 1px;
  }

  .transport-button:disabled {
    cursor: default;
    opacity: 0.7;
  }

  .audio-control {
    align-items: center;
    display: flex;
    gap: var(--wzc-recorded-transport-gap);
    min-inline-size: 0;
    position: relative;
  }

  .more-control {
    position: relative;
  }

  .more-popover {
    align-items: center;
    background: var(--wzc-recorded-transport-background);
    border-radius: var(--wzc-radius-small) var(--wzc-radius-small) 0 0;
    box-shadow: var(--wzc-media-overlay-shadow);
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 4px;
    inline-size: var(--wzc-recorded-transport-control-size);
    inset-block-end: calc(100% - 1px);
    inset-inline-end: 0;
    opacity: 0;
    pointer-events: none;
    position: absolute;
    visibility: hidden;
    z-index: 4;
  }

  .more-control.more-expanded .more-popover {
    opacity: 1;
    pointer-events: auto;
    visibility: visible;
  }

  .volume-popover {
    align-items: center;
    block-size: var(--wzc-recorded-transport-control-size);
    display: flex;
    inline-size: clamp(3.25rem, 8vw, 6rem);
  }

  .time {
    min-inline-size: 4.75rem;
    font-size: var(--wzc-font-size-small);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    text-align: center;
    white-space: nowrap;
  }

  input[type="range"] {
    appearance: none;
    box-sizing: border-box;
    inline-size: 100%;
    block-size: var(--wzc-recorded-transport-control-size);
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    background: transparent;
    cursor: pointer;
    touch-action: none;
  }

  input[type="range"]::-webkit-slider-runnable-track {
    block-size: 0.25rem;
    background: linear-gradient(
      to right,
      var(--wzc-recorded-transport-accent) 0%,
      var(--wzc-recorded-transport-accent)
        var(--wzc-recorded-range-progress, 0%),
      var(--wzc-recorded-transport-track) var(--wzc-recorded-range-progress, 0%),
      var(--wzc-recorded-transport-track) 100%
    );
    border-radius: var(--wzc-radius-pill);
  }

  input[type="range"]::-webkit-slider-thumb {
    appearance: none;
    inline-size: 0.8rem;
    block-size: 0.8rem;
    margin-block-start: -0.275rem;
    background: var(--wzc-recorded-transport-accent);
    border: 0;
    border-radius: 50%;
  }

  input[type="range"]::-moz-range-track {
    block-size: 0.25rem;
    background: var(--wzc-recorded-transport-track);
    border: 0;
    border-radius: var(--wzc-radius-pill);
  }

  input[type="range"]::-moz-range-progress {
    block-size: 0.25rem;
    background: var(--wzc-recorded-transport-accent);
    border-radius: var(--wzc-radius-pill);
  }

  input[type="range"]::-moz-range-thumb {
    inline-size: 0.8rem;
    block-size: 0.8rem;
    background: var(--wzc-recorded-transport-accent);
    border: 0;
    border-radius: 50%;
  }

  @media (hover: hover) and (pointer: fine) {
    .transport-button:hover:not(:disabled) {
      color: var(--wzc-recorded-transport-icon-hover-color);
    }
    .more-popover .transport-button:hover:not(:disabled) {
      background: var(--wzc-media-overlay-hover-background);
    }
  }

  @container recorded-transport (max-width: ${responsiveWidths.narrow}) {
    .transport {
      --wzc-recorded-transport-gap: 0.25rem;
      grid-template-columns:
        var(--wzc-recorded-transport-control-size) minmax(1.5rem, 1fr)
        max-content max-content
        var(--wzc-recorded-transport-control-size)
        var(--wzc-recorded-transport-control-size);
    }

    .time {
      min-inline-size: 4rem;
      font-size: 0.6875rem;
    }

    .volume-popover {
      align-items: center;
      background: var(--wzc-recorded-transport-background);
      border-radius: var(--wzc-radius-small) var(--wzc-radius-small) 0 0;
      box-shadow: var(--wzc-media-overlay-shadow);
      box-sizing: border-box;
      display: flex;
      block-size: 8rem;
      inline-size: var(--wzc-recorded-transport-control-size);
      inset-block-end: calc(100% - 1px);
      inset-inline-start: 50%;
      justify-content: center;
      opacity: 0;
      padding: 0;
      pointer-events: none;
      position: absolute;
      transform: translateX(-50%);
      visibility: hidden;
      z-index: 4;
    }

    .volume-popover .volume {
      block-size: var(--wzc-recorded-transport-control-size);
      flex: none;
      inline-size: 7rem;
      transform: rotate(-90deg);
    }

    .audio-control:not(.muted).volume-expanded .volume-popover {
      opacity: 1;
      pointer-events: auto;
      visibility: visible;
    }
  }

  @container recorded-transport (max-width: ${responsiveWidths.narrow}) {
    @media (hover: hover) and (pointer: fine) {
      .audio-control:not(.muted):hover .volume-popover,
      .audio-control:not(.muted):focus-within .volume-popover {
        opacity: 1;
        pointer-events: auto;
        visibility: visible;
      }
    }
  }
  @container recorded-transport (max-width: ${responsiveWidths.compact}) {
    .transport {
      grid-template-columns:
        var(--wzc-recorded-transport-control-size) minmax(0, 1fr)
        repeat(3, var(--wzc-recorded-transport-control-size));
      grid-template-rows: var(--wzc-recorded-transport-control-size);
      row-gap: 0;
    }
    .transport.with-details {
      grid-template-columns:
        var(--wzc-recorded-transport-control-size) minmax(0, 1fr)
        repeat(4, var(--wzc-recorded-transport-control-size));
    }
    [data-control="toggle_play"] {
      grid-column: 1;
      grid-row: 1;
    }
    .time {
      grid-column: 1 / 3;
      grid-row: 1;
      align-self: end;
      justify-self: start;
      margin-block-end: 2px;
      min-inline-size: 0;
      font-size: 10px;
      line-height: 12px;
      /* Align under Seek when space permits; keep long hour readouts clear
         of the centered resize grip in the smallest cameras. */
      padding-inline-start: min(
        calc(
          var(--wzc-recorded-transport-control-size) +
            var(--wzc-recorded-transport-gap)
        ),
        max(
          0px,
          calc(
            50cqi - var(--wzc-stage-resize-handle-visual-inline-size, 7rem) /
              2 - 12px - 18ch
          )
        )
      );
      pointer-events: none;
      text-align: start;
    }
    .timeline[type="range"] {
      grid-column: 2;
      grid-row: 1;
      padding-block-end: 12px;
    }
    .audio-control {
      grid-column: 3;
      grid-row: 1;
    }
    [data-control="fullscreen"] {
      grid-column: 4;
      grid-row: 1;
    }
    .more-control {
      grid-column: 5;
      grid-row: 1;
    }
    .details-toggle {
      grid-column: 6;
      grid-row: 1;
    }
  }
`;
