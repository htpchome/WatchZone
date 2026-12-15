import { css } from "lit";
import { emptyStateStyles } from "../../../ui/empty-state.styles";

export const recordingHourlyStyles = css`
  ${emptyStateStyles}
  :host {
    box-sizing: border-box;
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    color: var(--wzc-recording-color);
    font-family: var(--wzc-font-family);
  }

  .viewport {
    --wzc-media-day-header-block-size: 4.25rem;
    position: relative;
    box-sizing: border-box;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    block-size: 100%;
    max-block-size: var(
      --wzc-recording-list-max-block-size,
      calc(
        var(--wzc-media-day-header-block-size) + 5 *
          var(--wzc-event-tile-block-size) + 5 * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      )
    );
    min-block-size: var(
      --wzc-recording-list-min-block-size,
      calc(
        var(--wzc-media-day-header-block-size) +
          var(--wzc-recording-list-visible-rows, 3) *
          var(--wzc-event-tile-block-size) +
          var(--wzc-recording-list-visible-rows, 3) *
          var(--wzc-event-list-gap) + var(--wzc-media-day-header-gap) +
          var(--wzc-event-list-padding)
      )
    );
    overflow: hidden;
  }

  [hidden] {
    display: none !important;
  }

  .scroller {
    grid-column: 1;
    grid-row: 2;
    min-inline-size: 0;
    min-block-size: 0;
  }

  .scroller {
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior-y: auto;
    padding: 0 var(--wzc-recording-list-padding)
      calc(
        var(--wzc-recording-list-padding) + var(--wzc-media-safe-area-underlap)
      );
  }

  .list {
    display: grid;
    gap: var(--wzc-recording-list-gap);
    margin-block-start: var(--wzc-media-day-header-gap);
  }

  .tile {
    position: relative;
    display: grid;
    grid-template-columns:
      var(--wzc-recording-icon-column-size) minmax(0, 1fr)
      auto;
    align-items: center;
    min-block-size: var(--wzc-recording-tile-block-size);
    overflow: hidden;
    color: inherit;
    background: var(--wzc-recording-tile-background);
    border: var(--wzc-recording-tile-border-width) solid
      var(--wzc-recording-tile-border-color);
    border-radius: var(--wzc-recording-tile-radius);
    box-shadow: var(--wzc-recording-tile-shadow);
  }

  .tile-player {
    position: absolute;
    z-index: 1;
    inset: 0;
    padding: 0;
    cursor: pointer;
    background: transparent;
    border: 0;
  }

  .tile-player:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .movie {
    position: relative;
    display: grid;
    align-self: stretch;
    place-items: center;
    color: var(--wzc-recording-icon-color);
    background: var(--wzc-recording-icon-background);
  }

  .group-position {
    position: absolute;
    inset-inline-end: 0.25rem;
    inset-block-end: 0.2rem;
    display: grid;
    place-items: center;
    min-inline-size: 1rem;
    block-size: 1rem;
    padding-inline: 0.15rem;
    color: var(--wzc-recording-secondary-color);
    background: var(--wzc-recording-action-background);
    border-radius: var(--wzc-radius-pill);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    line-height: 1;
  }

  .movie svg {
    inline-size: var(--wzc-recording-icon-size);
    block-size: var(--wzc-recording-icon-size);
  }

  .details {
    display: grid;
    gap: 0.25rem;
    min-inline-size: 0;
    padding: var(--wzc-recording-content-padding);
  }

  .range {
    overflow: hidden;
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .duration {
    color: var(--wzc-recording-secondary-color);
    font-size: var(--wzc-font-size-small);
  }

  .download {
    appearance: none;
    position: relative;
    z-index: 2;
    display: grid;
    place-items: center;
    inline-size: var(--wzc-recording-action-size);
    block-size: var(--wzc-recording-action-size);
    margin-inline: var(--wzc-recording-action-margin);
    padding: 0;
    font: inherit;
    line-height: 0;
    cursor: pointer;
    color: var(--wzc-recording-action-color);
    background: var(--wzc-recording-action-background);
    border: 1px solid var(--wzc-recording-action-border-color);
    border-radius: var(--wzc-radius-medium);
    -webkit-tap-highlight-color: transparent;
  }

  .download:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  .download ha-icon {
    display: block;
    --mdc-icon-size: 1.35rem;
    inline-size: 1.35rem;
    block-size: 1.35rem;
  }

  .skeleton {
    color: var(--wzc-recording-skeleton-color);
    pointer-events: none;
  }

  .skeleton .movie,
  .skeleton .duration,
  .skeleton .download {
    color: var(--wzc-recording-skeleton-color);
  }

  .skeleton .download {
    cursor: default;
  }

  @media (hover: hover) {
    .tile:not(.skeleton):hover {
      background: var(--wzc-recording-tile-hover-background);
    }

    .download:hover {
      color: var(--wzc-recording-action-hover-color);
    }
  }

  :host([presentation="thumbnail"]) {
    --wzc-recording-color: var(
      --wzc-carousel-tile-color,
      var(--wzc-media-overlay-color)
    );
    --wzc-recording-secondary-color: var(--wzc-recording-color);
    --wzc-recording-tile-background: var(
      --wzc-carousel-tile-background,
      var(--wzc-media-overlay-surface)
    );
    --wzc-recording-tile-hover-background: var(--wzc-recording-tile-background);
    --wzc-recording-tile-border-width: 1px;
    --wzc-recording-tile-border-color: var(
      --wzc-carousel-tile-border-color,
      var(--wzc-media-overlay-border-color)
    );
    --wzc-recording-tile-radius: var(--wzc-media-overlay-radius);
    --wzc-recording-tile-shadow: none;
    --wzc-recording-icon-background: transparent;
    --wzc-recording-icon-color: var(
      --wzc-carousel-thumbnail-color,
      var(--wzc-media-overlay-color)
    );
    container-type: inline-size;
  }

  :host([presentation="thumbnail"]) .viewport {
    grid-template-rows: minmax(0, 1fr);
    min-block-size: 0;
    max-block-size: none;
  }

  :host([presentation="thumbnail"]) .scroller {
    grid-row: 1;
    padding: 4px;
  }

  :host([presentation="thumbnail"]) .list {
    gap: 8px;
    margin-block-start: 0;
  }

  :host([presentation="thumbnail"]) .tile {
    block-size: calc((100cqi - 18px) * 9 / 16 + 30px);
    box-sizing: border-box;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) 20px;
    min-block-size: 0;
    padding: 4px;
  }

  :host([presentation="thumbnail"]) .movie {
    background: var(
      --wzc-carousel-thumbnail-background,
      var(--wzc-media-overlay-background)
    );
    border-radius: var(--wzc-media-overlay-radius);
    grid-row: 1;
    min-block-size: 0;
  }

  :host([presentation="thumbnail"]) .movie svg {
    inline-size: clamp(28px, 28cqi, 52px);
    block-size: clamp(28px, 28cqi, 52px);
    fill: currentColor;
  }

  :host([presentation="thumbnail"]) .details {
    align-items: center;
    display: flex;
    gap: 4px;
    grid-row: 2;
    justify-content: space-between;
    padding: 0;
    font-size: var(--wzc-font-size-small);
    line-height: 1;
  }

  :host([presentation="thumbnail"]) .hour-kind {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :host([presentation="thumbnail"]) time {
    flex: 0 0 auto;
  }

  :host([presentation="thumbnail"]) .download {
    display: none;
  }
`;
