import { css } from "lit";
import { mediaBackdropStyles } from "../../ui/media-overlay/backdrop.styles";
import { selectPopoverStyles } from "../../ui/popover/select.styles";
import { responsiveWidths } from "../../styles/responsive-widths";

export const recordedVideoPlayerStyles = css`
  ${mediaBackdropStyles}
  ${selectPopoverStyles}
  :host {
    background: transparent;
    block-size: auto;
    display: block;
    inline-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
  }

  :host([overlay-controls]),
  :host([overlay-controls]) .player-frame {
    block-size: 100%;
  }

  :host([overlay-controls]) .viewport {
    block-size: 100%;
    aspect-ratio: auto;
    max-block-size: none;
  }

  :host([transport-overlay]) {
    position: relative;
    block-size: 100%;
    container: recorded-player / inline-size;
  }
  :host([transport-overlay]) .player-frame {
    position: relative;
    z-index: 2;
    block-size: 100%;
    border-radius: inherit;
    overflow: hidden;
  }
  :host([transport-overlay]) .viewport {
    block-size: 100%;
    aspect-ratio: auto;
  }
  :host([transport-overlay]) .viewport {
    border-radius: inherit;
  }
  :host([transport-overlay]) {
    border-radius: inherit;
  }
  :host([transport-overlay]) .playback-notice {
    inset-block-start: 52px;
  }
  :host([transport-overlay]) .transport-row {
    z-index: 2;
    position: absolute;
    inset: auto 0 0;
    border-end-start-radius: inherit;
    border-end-end-radius: inherit;
  }

  .details-viewport {
    position: absolute;
    inset-block-start: var(
      --wzc-recorded-details-top,
      calc(100% - var(--wzc-recorded-details-radius, 0px))
    );
    inset-block-end: var(--wzc-recorded-details-bottom, auto);
    inset-inline: 0;
    /* Clip the upward-moving panel at its seam while preserving side/bottom
       shadows. Only the panel itself contributes interactive hit targets. */
    clip-path: inset(0 -100vmax -100vmax);
    visibility: hidden;
    z-index: var(--wzc-recorded-details-layer, 1);
  }
  .details-panel {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    max-block-size: calc(
      var(--wzc-recorded-details-max-height, 60vh) +
        var(--wzc-recorded-details-radius, 0px)
    );
    background: var(--wzc-task-dialog-background);
    color: var(--wzc-color-text-1);
    border: 1px solid var(--wzc-color-border);
    border-block-start: 0;
    border-radius: 0 0 var(--wzc-recorded-details-radius, 0px)
      var(--wzc-recorded-details-radius, 0px);
    box-shadow: var(--wzc-recorded-details-shadow, none);
  }
  .details-content {
    min-block-size: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding-block-start: var(--wzc-recorded-details-radius, 0px);
  }
  .details-footer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 96px minmax(0, 1fr);
    align-items: center;
    flex: none;
    gap: 4px;
    padding-inline: 8px;
    border-end-start-radius: inherit;
    border-end-end-radius: inherit;
    overflow: hidden;
  }
  .details-close {
    justify-self: start;
  }
  .details-footer .details-actions {
    justify-self: end;
    padding: 0;
  }
  @container recorded-player (max-width: ${responsiveWidths.compact}) {
    .details-footer {
      grid-template-columns: 44px minmax(0, 1fr);
    }
    .details-close {
      grid-column: 1;
      grid-row: 1;
    }
    .details-footer .details-actions {
      grid-column: 2;
      grid-row: 1;
    }
    .details-footer .wzc-bottom-sheet-handle {
      grid-column: 1 / -1;
      grid-row: 2;
    }
  }
  .wzc-bottom-sheet-handle {
    block-size: 44px;
    display: grid;
    place-items: center;
    cursor: ns-resize;
    touch-action: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  .wzc-bottom-sheet-handle::before {
    content: "";
    inline-size: 40px;
    block-size: 4px;
    border-radius: var(--wzc-radius-pill);
    background: var(--wzc-color-border);
  }
  .details-panel:focus {
    outline: none;
  }
  .details-actions {
    display: flex;
    align-items: center;
    justify-content: end;
    gap: 4px;
    padding-inline: 8px;
  }
  .details-action {
    display: grid;
    place-items: center;
    inline-size: 44px;
    block-size: 44px;
    padding: 0;
    border: 0;
    border-radius: var(--wzc-radius-small);
    color: var(--wzc-color-text-1);
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
  }
  .details-action[aria-pressed="true"] {
    color: var(--wzc-color-primary);
  }
  .details-action:disabled {
    cursor: default;
    opacity: var(--wzc-control-disabled-opacity);
  }
  .details-action svg {
    inline-size: 24px;
    block-size: 24px;
  }
  .details-action:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
  }
  @media (hover: hover) and (pointer: fine) {
    .details-action:hover:not(:disabled) {
      background: var(--wzc-recorded-media-control-hover-background);
    }
  }

  .overlay-controls {
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    padding-inline: var(--wzc-camera-overlay-inset, 0.5rem);
    --wzc-media-controls-inline-alignment: end;
  }

  :host([recording-timeline]) {
    aspect-ratio: auto;
    background: var(--wzc-recording-scrubber-surface);
  }

  .player-frame {
    background: var(--wzc-recorded-media-background);
    display: flex;
    flex-direction: column;
    inline-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
  }

  .player-frame:fullscreen,
  .player-frame:-webkit-full-screen {
    block-size: 100%;
    inline-size: 100%;
  }

  .player-frame:fullscreen .viewport,
  .player-frame:-webkit-full-screen .viewport {
    aspect-ratio: auto;
    flex: 1 1 auto;
  }

  .transport-row {
    flex: none;
  }

  .viewport {
    background: var(--wzc-recorded-media-background);
    aspect-ratio: var(--wzc-recorded-media-presentation-aspect-ratio, 16 / 9);
    block-size: auto;
    max-block-size: none;
    display: grid;
    inline-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    overflow: hidden;
    position: relative;
    /* Match live media: vertical motion remains page scroll at 1x while the
       shared gesture owner receives double-tap and two-contact pinch input. */
    touch-action: pan-y;
  }

  .viewport.pannable {
    touch-action: none;
  }

  .viewport:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  slot[name="media-resize-handle"] {
    display: block;
  }

  .media-surface {
    block-size: 100%;
    grid-column: 1;
    grid-row: 1;
    inline-size: 100%;
    overflow: hidden;
    position: relative;
  }

  .media-host,
  video {
    block-size: 100%;
    display: block;
    inset: 0;
    inline-size: 100%;
    object-fit: contain;
    pointer-events: none;
    position: absolute;
  }

  video {
    block-size: 100%;
    inline-size: 100%;
    max-block-size: 100%;
    max-inline-size: 100%;
    transform-origin: center;
    user-select: none;
    will-change: transform;
  }

  .media-host canvas {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
    pointer-events: none;
  }

  .playback-unavailable video {
    visibility: hidden;
  }

  .unavailable-placeholder,
  .fallback-image {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
  }

  .unavailable-placeholder {
    display: grid;
    place-items: center;
    color: var(--wzc-color-text-3);
  }

  .unavailable-placeholder svg {
    inline-size: 4rem;
    block-size: 4rem;
  }

  .fallback-image {
    object-fit: contain;
    visibility: hidden;
  }

  .fallback-image.loaded {
    visibility: visible;
  }

  .archive-quality-controls {
    position: absolute;
    inset-block-start: 8px;
    inset-inline-end: 8px;
    z-index: 2;
  }

  .archive-quality {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-block-size: 30px;
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-media-overlay-radius);
    padding-inline: 0.5rem;
    background: var(--wzc-media-overlay-background);
    color: var(--wzc-media-overlay-color);
    font: inherit;
    cursor: pointer;
  }

  .archive-quality svg {
    inline-size: 1em;
    block-size: 1em;
  }

  .archive-quality-popover {
    --wzc-activity-popover-background: var(--wzc-media-overlay-background);
    --wzc-activity-popover-border-color: var(--wzc-media-overlay-border-color);
    --wzc-activity-popover-radius: var(--wzc-media-overlay-radius);
    color: var(--wzc-media-overlay-color);
  }

  .archive-quality-popover .option[aria-pressed="true"],
  .archive-quality-popover .option[aria-pressed="true"]:not(:disabled):hover,
  .archive-quality[aria-expanded="true"] {
    background: var(--wzc-media-overlay-hover-background);
    color: var(--wzc-color-on-primary);
  }

  .archive-quality:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  .playback-notice {
    position: absolute;
    inset-block-start: 0.75rem;
    inset-inline: 1rem;
    margin-inline: auto;
    inline-size: fit-content;
    max-inline-size: min(32rem, calc(100% - 2rem));
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.625rem 0.75rem;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-small);
    background: var(--wzc-task-dialog-background);
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-small);
    text-align: center;
    line-height: 1.35;
    pointer-events: none;
    z-index: 2;
  }

  .loading-presentation {
    align-items: center;
    background: var(--wzc-recorded-media-background);
    color: var(--wzc-recorded-media-loading-color);
    display: flex;
    flex-direction: column;
    font-size: var(--wzc-font-size-large);
    gap: 1.25rem;
    inset: 0;
    justify-content: center;
    pointer-events: none;
    position: absolute;
    z-index: 1;
  }

  .loading-presentation.retained {
    background: transparent;
  }

  .loading-spinner {
    block-size: 2.25rem;
    border: 0.3rem solid var(--wzc-recorded-media-loading-spinner-track);
    border-block-start-color: var(--wzc-recorded-media-loading-spinner-accent);
    border-radius: 50%;
    box-sizing: border-box;
    inline-size: 2.25rem;
  }

  .viewport.pannable {
    cursor: move;
  }

  .playback-options {
    align-items: center;
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    padding: 0.5rem;
  }

  .rate-label {
    color: var(--wzc-recorded-rate-color);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
  }

  .rate-control {
    box-sizing: content-box;
    display: grid;
    grid-template-columns: 1.75rem 3.25rem 1.75rem;
    align-items: center;
    inline-size: 6.75rem;
    min-block-size: 2rem;
    color: var(--wzc-recorded-rate-color);
    background: var(--wzc-recorded-rate-background);
    border: 1px solid var(--wzc-recorded-rate-border);
    border-radius: var(--wzc-radius-pill);
    box-shadow: var(--wzc-recorded-rate-shadow);
  }

  .rate-control button {
    appearance: none;
    display: grid;
    place-items: center;
    block-size: 100%;
    min-block-size: 2rem;
    min-inline-size: 0;
    padding: 0;
    color: inherit;
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    cursor: pointer;
    font: inherit;
    font-size: 1.1rem;
    line-height: 1;
    touch-action: manipulation;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }

  .rate-control button:disabled {
    cursor: default;
    opacity: 0.4;
  }

  .rate-control button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .rate-dropdown {
    contain: inline-size;
    display: block;
    block-size: 2rem;
    inline-size: 3.25rem;
    max-inline-size: 3.25rem;
    min-inline-size: 0;
  }

  .rate-control .rate-trigger {
    align-items: center;
    display: flex;
    gap: 0.1rem;
    inline-size: 100%;
    justify-content: center;
    color: var(--wzc-recorded-rate-color);
    font-size: var(--wzc-font-size-small);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    white-space: nowrap;
  }

  .rate-trigger ha-icon {
    --mdc-icon-size: 0.75rem;
    pointer-events: none;
  }

  wzc-recording-segment-manager {
    inline-size: 100%;
  }

  @media (hover: hover) and (pointer: fine) {
    .rate-control button:hover:not(:disabled) {
      color: var(--wzc-color-primary);
      background: var(--wzc-recorded-media-control-hover-background);
    }
  }
`;
