import { css } from "lit";

import { responsiveWidths } from "../../../styles/responsive-widths";

export const exportsStyles = css`
  :host {
    box-sizing: border-box;
    display: block;
    block-size: 100%;
    inline-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
    font-family: var(--wzc-font-family);
  }

  .viewport {
    position: relative;
    container-type: inline-size;
    block-size: 100%;
    inline-size: 100%;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    max-block-size: var(
      --wzc-export-list-max-block-size,
      calc(
        5 * var(--wzc-event-tile-block-size) + 5 * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      )
    );
    min-block-size: var(
      --wzc-export-list-min-block-size,
      calc(
        var(--wzc-export-list-visible-rows, 3) *
          var(--wzc-event-tile-block-size) +
          var(--wzc-export-list-visible-rows, 3) * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      )
    );
    overflow: hidden;
  }

  .case-navigation {
    align-items: center;
    background: transparent;
    box-sizing: border-box;
    display: grid;
    gap: 0.5rem;
    grid-template-columns: minmax(0, 1fr) auto;
    min-inline-size: 0;
    padding-inline: var(--wzc-export-list-padding);
  }

  .case-tabs {
    align-items: center;
    display: inline-flex;
    justify-self: start;
    min-inline-size: min(14rem, 100%);
  }

  .case-tabs button > span:first-child,
  .case-tabs button > ha-icon {
    block-size: var(--wzc-navigation-icon-size);
    display: grid;
    flex: 0 0 var(--wzc-navigation-icon-size);
    inline-size: var(--wzc-navigation-icon-size);
    place-items: center;
  }

  .case-tabs button > span:last-child {
    line-height: var(--wzc-navigation-line-height);
  }

  .case-tabs button svg {
    block-size: 100%;
    display: block;
    inline-size: 100%;
  }

  .case-tabs button > ha-icon {
    --mdc-icon-size: var(--wzc-navigation-icon-size);
  }

  .case-control:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 1px;
  }

  .case-actions {
    align-items: center;
    display: flex;
    gap: 0.25rem;
  }

  .case-control {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-button);
    block-size: var(--wzc-navigation-control-size);
    color: var(--wzc-color-text-2);
    cursor: pointer;
    display: inline-flex;
    inline-size: var(--wzc-navigation-control-size);
    justify-content: center;
    padding: 0;
    -webkit-tap-highlight-color: transparent;
  }

  .case-control ha-icon,
  .case-control svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
    display: block;
    flex: 0 0 1.5rem;
    --mdc-icon-size: 1.5rem;
  }

  .case-control:hover {
    background: var(--wzc-color-fill-primary);
    color: var(--wzc-color-primary);
  }

  .scroller {
    inline-size: 100%;
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior-y: auto;
  }

  .collection,
  .case-collection {
    box-sizing: border-box;
    display: grid;
    grid-auto-rows: minmax(min-content, max-content);
    gap: var(--wzc-export-list-gap);
    inline-size: 100%;
    padding: var(--wzc-export-list-padding);
    padding-block-end: calc(
      var(--wzc-export-list-padding) + var(--wzc-media-safe-area-underlap)
    );
  }

  .collection.grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-items: start;
  }

  .case-tile {
    align-items: stretch;
    background: var(--wzc-media-tile-background);
    border: 0;
    border-radius: var(--wzc-export-tile-radius, var(--wzc-radius-medium));
    box-shadow: var(--wzc-export-tile-shadow, var(--wzc-shadow-small));
    display: grid;
    color: inherit;
    font: inherit;
    grid-template-columns: minmax(7rem, 10rem) minmax(0, 1fr) auto auto;
    min-block-size: var(--wzc-export-tile-block-size);
    min-inline-size: 0;
    overflow: hidden;
    padding: 0;
    position: relative;
    text-align: start;
    inline-size: 100%;
  }

  .case-tile-open {
    background: transparent;
    border: 0;
    cursor: pointer;
    inset: 0;
    padding: 0;
    position: absolute;
    z-index: 1;
  }

  .case-tile-open:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .case-thumbnail {
    background: var(--wzc-media-placeholder-background);
    block-size: 100%;
    min-block-size: var(--wzc-export-tile-block-size);
    min-inline-size: 0;
    overflow: hidden;
    color: var(--wzc-color-text-2);
    display: grid;
    place-items: center;
  }

  .case-thumbnail img,
  .case-thumbnail video {
    block-size: 100%;
    inline-size: 100%;
    object-fit: cover;
  }

  .case-thumbnail svg {
    block-size: 2rem;
    inline-size: 2rem;
  }

  .case-details {
    align-content: center;
    display: grid;
    gap: 0.25rem;
    min-inline-size: 0;
    padding: 0.65rem 0.75rem;
  }

  .case-description-preview {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }

  .case-chevron {
    align-self: center;
    margin-inline-end: 0.65rem;
  }

  .case-detail {
    box-sizing: border-box;
    display: grid;
    gap: 0.25rem;
    min-inline-size: 0;
  }

  .case-summary {
    background: transparent;
    display: grid;
    gap: 0.35rem;
    min-inline-size: 0;
    padding: 0.35rem var(--wzc-export-list-padding) 0.5rem;
  }

  .case-summary-heading {
    align-items: center;
    display: grid;
    gap: 0.35rem;
    grid-template-columns: 2.75rem minmax(0, 1fr) auto;
    min-inline-size: 0;
  }

  .case-summary-copy {
    display: grid;
    gap: 0.25rem;
    min-inline-size: 0;
  }

  .case-title {
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
    line-height: 1.3;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .case-back {
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-button);
    block-size: var(--wzc-navigation-control-size);
    color: var(--wzc-color-text-2);
    cursor: pointer;
    display: grid;
    inline-size: var(--wzc-navigation-control-size);
    padding: 0;
    place-items: center;
  }

  .case-back:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 1px;
  }

  .case-description {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    line-height: 1.4;
    margin: 0;
    overflow-wrap: anywhere;
    padding-inline-start: 3.1rem;
  }

  .empty {
    color: var(--wzc-color-text-2);
    padding: 1rem;
    text-align: center;
  }

  .tile {
    position: relative;
    display: grid;
    align-items: stretch;
    min-block-size: var(--wzc-export-tile-block-size);
    overflow: hidden;
    background: var(--wzc-media-tile-background);
    border: 0;
    border-radius: var(--wzc-export-tile-radius, var(--wzc-radius-medium));
    box-shadow: var(--wzc-export-tile-shadow, var(--wzc-shadow-small));
  }

  .list .tile {
    grid-template-columns: minmax(7rem, 10rem) minmax(0, 1fr) auto;
  }

  .grid .tile {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto;
  }

  .grid .provider-name {
    margin-block-start: 0.15rem;
  }

  .tile-player {
    appearance: none;
    position: absolute;
    z-index: 1;
    inset: 0;
    padding: 0;
    background: transparent;
    border: 0;
    cursor: pointer;
  }

  @media (hover: hover) and (pointer: fine) {
    .tile:hover,
    .case-tile:hover {
      background: var(--wzc-media-tile-hover-background);
    }
  }

  .thumbnail {
    position: relative;
    display: grid;
    place-items: center;
    block-size: var(--wzc-export-tile-block-size);
    min-inline-size: 0;
    overflow: hidden;
    background: var(--wzc-media-placeholder-background);
    color: var(--wzc-media-placeholder-color);
    touch-action: pan-y;
    -webkit-touch-callout: none;
    user-select: none;
  }

  .list .thumbnail {
    align-self: stretch;
    block-size: auto;
  }

  .list .thumbnail img,
  .case-thumbnail img {
    position: absolute;
    inset: 0;
  }

  .case-thumbnail {
    position: relative;
  }

  .grid .thumbnail {
    aspect-ratio: 16 / 9;
    block-size: auto;
    inline-size: 100%;
  }

  .thumbnail img,
  .thumbnail video {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }

  .thumbnail video {
    inset: 0;
    position: absolute;
  }

  .thumbnail > svg {
    inline-size: 2rem;
    block-size: 2rem;
  }

  .processing {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 0.4rem;
    color: var(--wzc-color-text-reversed);
    background: color-mix(
      in srgb,
      var(--wzc-media-overlay-surface) 72%,
      transparent
    );
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    text-align: center;
  }

  .tile.draft {
    opacity: 0.88;
  }

  .tile.draft.failed {
    box-shadow: inset 0 0 0 1px var(--wzc-color-error);
  }

  .draft-status {
    align-items: center;
    border: 1px solid currentcolor;
    border-radius: var(--wzc-radius-pill);
    display: inline-flex;
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    gap: 0.35rem;
    justify-self: start;
    padding: 0.2rem 0.55rem;
  }

  .draft-status.progress {
    color: var(--wzc-color-text-2);
  }

  .draft-status.failed {
    background: var(--wzc-color-fill-error-quiet);
    color: var(--wzc-color-error);
  }

  .draft-status ha-spinner {
    flex: 0 0 auto;
  }

  .details {
    display: grid;
    align-content: center;
    gap: 0.28rem;
    min-inline-size: 0;
    padding: 0.65rem 0.75rem;
  }

  .grid .details {
    align-content: start;
    gap: 0.15rem;
    padding: 0.45rem 0.65rem;
  }

  .title {
    min-inline-size: 0;
    font-weight: var(--wzc-font-weight-semibold);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .metadata {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .actions {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: end;
    flex-wrap: wrap;
    gap: 0.2rem;
    padding: 0.45rem;
  }

  .grid .actions {
    padding-block-end: 0.3rem;
    padding-block-start: 0;
  }

  .action {
    flex: 0 0 2.75rem;
    min-inline-size: var(--wzc-navigation-control-size);
    min-block-size: var(--wzc-navigation-control-size);
    display: grid;
    place-items: center;
    inline-size: var(--wzc-navigation-control-size);
    block-size: var(--wzc-navigation-control-size);
    padding: 0;
    color: var(--wzc-color-text-2);
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-button);
  }

  .action ha-icon {
    --mdc-icon-size: 1.25rem;
  }

  @media (hover: hover) and (pointer: fine) {
    .action:hover:not(:disabled) {
      color: var(--wzc-color-primary);
      background: var(--wzc-color-fill-primary);
    }

    .action.delete:hover:not(:disabled) {
      color: var(--wzc-color-error);
      background: var(--wzc-color-fill-error-quiet);
    }
  }

  .action:focus-visible,
  .tile-player:focus-visible,
  dialog button:focus-visible,
  dialog input:focus-visible,
  dialog select:focus-visible,
  dialog textarea:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  dialog {
    box-sizing: border-box;
    inline-size: min(26rem, calc(100vw - 2rem));
    padding: 0;
    color: var(--wzc-color-text-1);
    background: var(--wzc-task-dialog-background);
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-task-dialog-radius);
    box-shadow: var(--wzc-task-dialog-shadow);
    font: inherit;
    opacity: 1;
    backdrop-filter: var(--wzc-task-dialog-backdrop-filter);
  }

  .dialog-content {
    display: grid;
    gap: 0.75rem;
    padding: 1rem;
  }

  .dialog-content h3,
  .dialog-content p {
    margin: 0;
  }

  .dialog-content label {
    color: var(--wzc-color-text-2);
    display: grid;
    font-size: var(--wzc-font-size-small);
    gap: 0.35rem;
  }

  .dialog-content input,
  .dialog-content select,
  .dialog-content textarea {
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: var(--wzc-navigation-control-size);
    padding: 0.5rem 0.65rem;
    color: var(--wzc-color-text-1);
    background: var(--wzc-color-background);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-small);
    font: inherit;
  }

  .dialog-content textarea {
    min-block-size: 5rem;
    resize: vertical;
  }

  .dialog-actions {
    display: flex;
    justify-content: end;
    gap: 0.5rem;
  }

  .dialog-actions button {
    min-block-size: 2.5rem;
    padding: 0.4rem 0.8rem;
    color: var(--wzc-color-text-1);
    background: var(--wzc-color-surface-secondary);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-button);
    font: inherit;
  }

  .dialog-actions .danger {
    color: var(--wzc-color-on-error);
    background: var(--wzc-color-fill-error);
    border-color: var(--wzc-color-fill-error);
  }

  @container (max-width: ${responsiveWidths.medium}) {
    .collection.grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (max-width: ${responsiveWidths.narrow}) {
    .case-navigation {
      display: flex;
      flex-wrap: wrap;
      gap: 0.15rem;
      padding-inline: 0;
    }

    .case-tabs {
      flex: none;
      min-inline-size: 0;
    }

    .case-actions {
      gap: 0.1rem;
      margin-inline-start: auto;
    }

    .collection.grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .list .tile,
    .case-tile {
      grid-template-columns: minmax(0, 42%) minmax(0, 1fr);
      grid-template-rows: auto auto;
      block-size: auto;
    }

    .case-thumbnail,
    .list .thumbnail {
      grid-column: 1;
      grid-row: 1 / -1;
      align-self: stretch;
      block-size: auto;
      inline-size: 100%;
      min-block-size: 0;
    }

    .list .details,
    .case-details {
      align-content: center;
      gap: 0.2rem;
      padding: 0.4rem 0.6rem;
    }

    .provider-name {
      display: none;
    }

    .list .actions,
    .case-tile .case-item-actions {
      grid-column: 2;
      grid-row: 2;
      justify-content: end;
      gap: 0;
      padding: 0;
    }

    .case-chevron {
      display: none;
    }

    .case-summary-heading {
      grid-template-columns: 2.75rem minmax(0, 1fr);
    }

    .case-summary .case-item-actions {
      grid-column: 2;
      justify-content: start;
      padding: 0;
    }

    .list .tile.draft {
      grid-template-rows: minmax(0, 1fr);
    }

    .list .draft .actions {
      display: none;
    }
  }

  /* Thumbnail is an explicit module presentation, independent of card width. */
  .thumbnail-presentation {
    --wzc-media-tile-background: var(
      --wzc-carousel-tile-background,
      var(--wzc-media-overlay-surface)
    );
    --wzc-media-tile-hover-background: var(--wzc-media-tile-background);
    --wzc-export-thumbnail-text: var(
      --wzc-carousel-tile-color,
      var(--wzc-media-overlay-color)
    );
    --wzc-export-tile-radius: var(--wzc-media-overlay-radius);
    --wzc-export-tile-shadow: none;
    color: var(--wzc-export-thumbnail-text);
    min-block-size: 0;
    max-block-size: none;
    --wzc-export-list-padding: 4px;
    --wzc-export-list-gap: 8px;
  }

  .thumbnail-presentation .case-navigation {
    gap: 0;
    padding: 0;
  }

  .thumbnail-presentation .case-tabs {
    inline-size: 100%;
  }

  .thumbnail-presentation
    :is(.case-control, .case-title, .metadata, .case-description, .empty) {
    color: var(--wzc-export-thumbnail-text);
  }

  .thumbnail-presentation .case-tabs .tab {
    color: var(--wzc-export-thumbnail-text);
    flex: 1;
    gap: 0;
    min-inline-size: 0;
    padding-inline: 4px;
    font-size: var(--wzc-font-size-small);
  }

  .thumbnail-presentation .case-tabs .tab > span:first-child,
  .thumbnail-presentation .case-tabs .tab > ha-icon {
    display: none;
  }

  .thumbnail-presentation .collection,
  .thumbnail-presentation .case-collection {
    grid-template-columns: minmax(0, 1fr);
  }

  .thumbnail-presentation .scroller {
    container-type: size;
  }

  .thumbnail-presentation .tile,
  .thumbnail-presentation .case-tile {
    box-sizing: border-box;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) 23px auto;
    min-block-size: 0;
    max-block-size: calc(100cqb - 2 * var(--wzc-export-list-padding));
    border: 1px solid
      var(
        --wzc-carousel-tile-border-color,
        var(--wzc-media-overlay-border-color)
      );
    block-size: auto;
    padding: 4px;
  }

  .thumbnail-presentation .thumbnail,
  .thumbnail-presentation .case-thumbnail {
    grid-column: 1;
    grid-row: 1;
    aspect-ratio: 16 / 9;
    block-size: auto;
    min-block-size: 0;
    max-block-size: 100%;
    inline-size: 100%;
    border-radius: var(--wzc-radius-small);
    background: var(
      --wzc-carousel-thumbnail-background,
      var(--wzc-media-placeholder-background)
    );
    color: var(
      --wzc-carousel-thumbnail-color,
      var(--wzc-media-placeholder-color)
    );
  }

  .thumbnail-presentation .details,
  .thumbnail-presentation .case-details {
    grid-column: 1;
    grid-row: 2;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px;
    padding: 3px 0 0;
    font-size: var(--wzc-font-size-small);
  }

  .thumbnail-presentation time {
    flex: none;
    white-space: nowrap;
  }

  .thumbnail-presentation .case-chevron {
    display: none;
  }

  .thumbnail-presentation :is(.tile, .case-tile) > .actions {
    display: grid;
    grid-column: 1;
    grid-row: 3;
    grid-template-columns: repeat(auto-fit, minmax(30px, 1fr));
    grid-auto-rows: 30px;
    gap: 2px;
    padding: 2px 0 0;
  }

  .thumbnail-presentation :is(.action, .action-slot) {
    block-size: 30px;
    inline-size: 30px;
    min-block-size: 30px;
    min-inline-size: 30px;
    justify-self: center;
    color: var(--wzc-export-thumbnail-text);
  }

  .thumbnail-presentation .action ha-icon {
    --mdc-icon-size: 18px;
    block-size: 18px;
    inline-size: 18px;
  }

  .thumbnail-presentation
    .wzc-paged-carousel[data-carousel-orientation="horizontal"]
    :is(.tile, .case-tile) {
    block-size: auto;
  }

  .thumbnail-presentation
    .wzc-paged-carousel[data-carousel-orientation="horizontal"]
    :is(.details, .case-details) {
    align-items: center;
    padding-block: 0;
  }

  .thumbnail-presentation .case-summary-heading {
    grid-template-columns: 44px minmax(0, 1fr);
  }

  .thumbnail-presentation .case-summary-heading > .case-item-actions {
    display: grid;
    grid-column: 1 / -1;
    grid-row: 2;
    grid-template-columns: repeat(3, minmax(30px, 1fr));
    gap: 2px;
    padding: 0;
  }

  .thumbnail-presentation .case-description {
    padding-inline-start: 0;
  }

  .thumbnail-presentation:has(
      > .scroller[data-carousel-orientation="horizontal"]
    )
    .case-navigation {
    display: grid;
  }

  .thumbnail-presentation:has(
      > .scroller[data-carousel-orientation="horizontal"]
    )
    :is(.case-control, .case-back, .case-tabs .tab) {
    block-size: 30px;
    min-block-size: 30px;
  }

  .thumbnail-presentation:has(
      > .scroller[data-carousel-orientation="horizontal"]
    )
    .case-summary {
    padding-block: 2px;
  }

  .thumbnail-presentation:has(
      > .scroller[data-carousel-orientation="horizontal"]
    )
    .case-summary-heading {
    gap: 4px;
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .thumbnail-presentation:has(
      > .scroller[data-carousel-orientation="horizontal"]
    )
    .case-summary-heading
    > .case-item-actions {
    grid-column: 3;
    grid-row: 1;
  }

  .thumbnail-presentation.case-open {
    grid-template-rows: auto auto minmax(0, 1fr);
  }

  .thumbnail-presentation .details,
  .thumbnail-presentation .case-details {
    box-sizing: border-box;
    min-block-size: 23px;
    line-height: 20px;
  }

  .thumbnail-presentation .title,
  .thumbnail-presentation .case-title {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    line-height: 20px;
  }

  .thumbnail-presentation .thumbnail .draft-status {
    position: absolute;
    inset: 0;
    display: grid;
    justify-items: center;
    align-content: center;
    border: 0;
    border-radius: 0;
    background: var(--wzc-media-tile-background);
    color: var(--wzc-export-thumbnail-text);
    font-size: var(--wzc-font-size-small);
    padding: 4px;
    box-sizing: border-box;
  }
`;
