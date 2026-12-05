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
    --wzc-export-case-navigation-block-size: 3.25rem;
    position: relative;
    container-type: inline-size;
    block-size: 100%;
    inline-size: 100%;
    display: grid;
    grid-template-rows: var(--wzc-export-case-navigation-block-size) minmax(
        0,
        1fr
      );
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
    padding: 0.35rem var(--wzc-export-list-padding);
  }

  .case-tabs {
    align-items: center;
    display: inline-flex;
    justify-self: start;
    min-inline-size: min(14rem, 100%);
  }

  .case-tabs button {
    align-items: center;
    background: transparent;
    border: 0;
    border-block-end: 2px solid transparent;
    border-radius: 0;
    color: var(--wzc-color-text-2);
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-weight: var(--wzc-font-weight-semibold);
    gap: 0.4rem;
    justify-content: center;
    min-block-size: 2.75rem;
    padding: 0.45rem 0.65rem;
    -webkit-tap-highlight-color: transparent;
  }

  .case-tabs button > span:first-child,
  .case-tabs button > ha-icon {
    block-size: 1.15rem;
    display: grid;
    flex: 0 0 1.15rem;
    inline-size: 1.15rem;
    place-items: center;
  }

  .case-tabs button > span:last-child,
  .case-add span {
    line-height: 1.2;
  }

  .case-tabs button svg {
    block-size: 100%;
    display: block;
    inline-size: 100%;
  }

  .case-tabs button > ha-icon {
    --mdc-icon-size: 1.15rem;
  }

  .case-tabs button[aria-selected="true"] {
    border-block-end-color: var(--wzc-color-primary);
    color: var(--wzc-color-primary);
  }

  .case-tabs button:focus-visible,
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
    block-size: 2.75rem;
    color: var(--wzc-color-text-2);
    cursor: pointer;
    display: inline-flex;
    inline-size: 2.75rem;
    justify-content: center;
    padding: 0;
    -webkit-tap-highlight-color: transparent;
  }

  .case-control ha-icon {
    display: block;
    flex: 0 0 1.5rem;
    --mdc-icon-size: 1.5rem;
  }

  .case-add {
    background: var(--wzc-case-action-background);
    color: var(--wzc-color-primary);
    gap: 0.4rem;
    inline-size: auto;
    padding-inline: 0.75rem;
    white-space: nowrap;
  }

  .case-control:hover {
    background: var(--wzc-color-fill-primary);
    color: var(--wzc-color-primary);
  }

  @media (hover: hover) and (pointer: fine) {
    .case-tabs button:hover {
      color: var(--wzc-color-primary);
    }
  }

  .scroller {
    inline-size: 100%;
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior-y: auto;
  }

  .collection {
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

  .case-collection {
    box-sizing: border-box;
    display: grid;
    grid-auto-rows: minmax(min-content, max-content);
    gap: var(--wzc-export-list-gap);
    padding: var(--wzc-export-list-padding);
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
    block-size: 2.75rem;
    color: var(--wzc-color-text-2);
    cursor: pointer;
    display: grid;
    inline-size: 2.75rem;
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
    min-inline-size: 2.75rem;
    min-block-size: 2.75rem;
    display: grid;
    place-items: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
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

  dialog.wzc-phone-bottom-sheet {
    --wzc-bottom-sheet-radius: var(--wzc-task-dialog-radius);
  }

  dialog::backdrop {
    background: var(--wzc-dialog-scrim-background);
    backdrop-filter: var(--wzc-dialog-scrim-backdrop-filter);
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

  .dialog-heading {
    align-items: start;
    display: grid;
    gap: 0.75rem;
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .dialog-heading > div {
    display: grid;
    gap: 0.35rem;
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
    min-block-size: 2.75rem;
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

  .sheet-close {
    block-size: 2.75rem;
    inline-size: 2.75rem;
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
      gap: 0.15rem;
      padding-inline: 0;
    }

    .case-tabs {
      min-inline-size: 0;
    }

    .case-tabs button {
      gap: 0.25rem;
      padding-inline: 0.35rem;
    }

    .case-actions {
      gap: 0.1rem;
    }

    .case-add {
      gap: 0.25rem;
      padding-inline: 0.5rem;
    }

    .collection.grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .list .tile,
    .case-tile {
      grid-template-columns: 5rem minmax(0, 1fr);
      grid-template-rows: auto auto;
      block-size: auto;
    }

    .case-thumbnail,
    .list .thumbnail {
      grid-column: 1;
      grid-row: 1 / -1;
      block-size: 100%;
    }

    .list .details,
    .case-details {
      align-content: start;
      gap: 0.2rem;
      padding: 0.45rem 0.65rem 0.2rem;
    }

    .list .actions,
    .case-tile .case-item-actions {
      grid-column: 2;
      justify-content: end;
      gap: 0;
      padding: 0.1rem 0.35rem 0.35rem;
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
`;
