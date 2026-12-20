import { emptyStateStyles } from "../empty-state.styles";
import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

const reviewStateIconProperties = css`
  --wzc-review-state-block-size: 1.25rem;
  --wzc-review-state-border-radius: var(--wzc-radius-pill);
  --wzc-review-state-gap: 0;
  --wzc-review-state-inline-size: 1.25rem;
  --wzc-review-state-justify-content: center;
  --wzc-review-state-label-display: none;
  --wzc-review-state-min-block-size: 1.25rem;
  --wzc-review-state-padding: 0;
  border: 0;
`;

const reviewStateIndicatorIconProperties = css`
  block-size: 1.25rem;
  inline-size: 1.25rem;
`;

export const activityListStyles = css`
  ${emptyStateStyles}
  :host {
    container-name: activity-list;
    container-type: inline-size;
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
  }

  .viewport {
    position: relative;
    box-sizing: border-box;
    display: grid;
    grid-template-rows: var(--wzc-media-day-header-block-size) minmax(0, 1fr);
    block-size: 100%;
    max-block-size: var(
      --wzc-activity-list-max-block-size,
      calc(
        var(--wzc-media-day-header-block-size) + 5 *
          var(--wzc-event-tile-block-size) + 5 * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      )
    );
    min-block-size: var(
      --wzc-activity-list-min-block-size,
      calc(
        var(--wzc-media-day-header-block-size) +
          var(--wzc-activity-list-natural-rows, 3) *
          var(--wzc-event-tile-block-size) +
          var(--wzc-activity-list-natural-rows, 3) * var(--wzc-event-list-gap) +
          var(--wzc-media-day-header-gap) + var(--wzc-event-list-padding)
      )
    );
    overflow: hidden;
  }

  .viewport.compact,
  .viewport.compact-dense {
    --wzc-activity-actions-display: none;
    --wzc-activity-badge-grid-column: 2 / 4;
    --wzc-activity-review-aside-grid-column: 3;
    --wzc-activity-tile-grid-columns: var(--wzc-event-thumbnail-inline-size)
      minmax(0, max-content) minmax(0, 1fr) 0;
  }

  .viewport.compact-dense {
    --wzc-event-thumbnail-inline-size: 9.6rem;
    --wzc-event-tile-block-size: 5.4rem;
    --wzc-review-state-block-size: 1.25rem;
    --wzc-review-state-border-radius: var(--wzc-radius-pill);
    --wzc-review-state-gap: 0;
    --wzc-review-state-inline-size: 1.25rem;
    --wzc-review-state-justify-content: center;
    --wzc-review-state-label-display: none;
    --wzc-review-state-margin-block-start: 0.15rem;
    --wzc-review-state-min-block-size: 1.25rem;
    --wzc-review-state-padding: 0;
  }

  .viewport.reviews:not(.compact-dense):not(.thumbnail-presentation) {
    --wzc-event-tile-block-size: var(--wzc-review-tile-block-size);
    --wzc-event-metadata-safety-inline-size: 9rem;
    --wzc-review-state-padding: 0.09rem 0.1rem;
    --wzc-review-state-gap: 0.0625rem;
    --wzc-event-thumbnail-inline-size: max-content;
  }

  .reviews:not(.compact-dense, .thumbnail-presentation) .thumbnail-wrap {
    inline-size: auto;
    justify-self: start;
  }

  .reviews:not(.compact-dense) .badges {
    padding-block-start: var(--wzc-event-content-padding);
  }

  .reviews .timestamp,
  .reviews .timestamp > .metadata {
    gap: 0.0625rem;
    margin-block-start: 0;
  }

  .reviews .timestamp {
    align-items: flex-start;
    flex-direction: column;
  }

  .timestamp-time {
    flex-shrink: 0;
  }

  .timestamp-date {
    min-inline-size: 0;
  }

  .review-footer {
    align-items: center;
    block-size: 1.5rem;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1.25rem;
    inset-block-end: 0.12rem;
    grid-column: 2 / -1;
    inset-inline-start: 0;
    inset-inline-end: var(--wzc-event-action-margin);
    min-inline-size: 0;
    pointer-events: none;
    position: absolute;
    z-index: 2;
  }

  .review-footer .review-state {
    justify-self: start;
    max-inline-size: none;
    margin-block-start: 0;
    margin-inline-end: auto;
  }

  .review-footer-actions {
    align-items: center;
    display: flex;
    flex: 0 0 auto;
    gap: 1.25rem;
    margin-inline-start: auto;
  }

  .reviews:not(.compact-dense) .review-footer .review-info {
    background: transparent;
    block-size: 1.5rem;
    border: 0;
    flex: 0 0 auto;
    inline-size: 1.5rem;
    inset: auto;
    justify-content: center;
    padding: 0;
    position: relative;
  }

  .viewport.compact-dense .metadata.zone {
    display: none;
  }

  .viewport.compact-dense .review-state {
    border: 0;
  }

  .viewport.compact-dense .review-state-indicator {
    block-size: 1.25rem;
    inline-size: 1.25rem;
  }

  .viewport.compact-dense .badges {
    padding-block-start: var(--wzc-event-content-padding);
  }

  :is(.viewport.compact, .viewport.compact-dense) .analysis-title {
    align-items: center;
    background: transparent;
    border: 0;
    block-size: 1.5rem;
    bottom: 0.12rem;
    inline-size: 1.5rem;
    inset-inline-end: calc(var(--wzc-event-action-margin) + 1.5rem + 1.25rem);
    justify-content: center;
    padding: 0;
    position: absolute;
  }

  :is(.viewport.compact, .viewport.compact-dense) .analysis-title ha-icon {
    --mdc-icon-size: 1.25rem;
  }

  :is(.viewport.compact, .viewport.compact-dense) .analysis-title::before {
    inset: 50% auto auto 50%;
    min-inline-size: 2.75rem;
    transform: translate(-50%, -50%);
  }

  :is(.viewport.compact, .viewport.compact-dense) .analysis-title span {
    display: none;
  }

  :is(.viewport.compact, .viewport.compact-dense)
    .review-aside:has(.analysis-title)
    :is(.export-status, .export-progress-value) {
    align-self: center;
    grid-row: 2;
    margin-block-start: 0;
  }

  :is(.viewport.compact, .viewport.compact-dense) .badges wzc-badge {
    flex: 0 0 auto;
  }

  :is(.viewport.compact, .viewport.compact-dense) .review-aside {
    grid-row: 2;
    justify-self: end;
    max-inline-size: 100%;
  }

  .scroller {
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior-y: auto;
    padding: 0 var(--wzc-event-list-padding)
      calc(var(--wzc-event-list-padding) + var(--wzc-media-safe-area-underlap));
  }

  .list {
    display: block;
    margin-block-start: var(--wzc-media-day-header-gap);
  }

  .unloaded-space {
    min-block-size: 0;
    pointer-events: none;
  }

  .skeleton-list,
  .day-group {
    display: grid;
    gap: var(--wzc-event-list-gap);
  }

  .list.virtualized {
    display: block;
    position: relative;
  }

  .day-group.virtualized {
    display: block;
    position: relative;
  }

  .day-group.virtualized .tile {
    inset-inline: 0;
    position: absolute;
  }

  .day-group.virtualized:not(:first-child) .tile {
    inset-block-start: calc(
      var(--wzc-media-day-separator-block-size) +
        var(--wzc-media-day-header-gap)
    );
  }

  .day-group:not(.virtualized) > wzc-media-day-header {
    margin-block-end: calc(
      var(--wzc-media-day-header-gap) - var(--wzc-event-list-gap)
    );
  }

  .day-group:not(.virtualized) + .day-group {
    margin-block-start: var(--wzc-event-list-gap);
  }

  .skeleton-row {
    display: block;
    block-size: var(--wzc-event-tile-block-size);
    background: var(--wzc-event-tile-background);
    border-radius: var(--wzc-event-tile-radius);
    box-shadow: var(--wzc-event-tile-shadow);
  }

  .tile {
    align-items: stretch;
    background: var(--wzc-event-tile-background);
    border: var(--wzc-event-tile-border-width) solid
      var(--wzc-event-tile-border-color);
    border-radius: var(--wzc-event-tile-radius);
    box-shadow: var(--wzc-event-tile-shadow);
    box-sizing: border-box;
    container: activity-tile / inline-size;
    display: grid;
    column-gap: var(--wzc-event-tile-gap);
    grid-template-columns: var(
      --wzc-activity-tile-grid-columns,
      var(--wzc-event-thumbnail-inline-size)
        var(--wzc-event-metadata-column-size) minmax(0, 1fr) auto
    );
    grid-template-rows: max-content minmax(0, 1fr);
    row-gap: 0.15rem;
    block-size: var(--wzc-event-tile-block-size);
    overflow: hidden;
    position: relative;
  }

  .no-shadows .skeleton-row,
  .no-shadows .tile {
    box-shadow: none;
  }

  .tile-player {
    appearance: none;
    background: transparent;
    border: 0;
    cursor: pointer;
    inset: 0;
    padding: 0;
    position: absolute;
    z-index: 1;
  }

  .tile-player:focus-visible {
    border-radius: inherit;
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -2px;
  }

  .square .tile,
  .square .thumbnail,
  .square .thumbnail-wrap {
    border-radius: 0;
  }

  .thumbnail-wrap {
    aspect-ratio: 16 / 9;
    background: var(--wzc-event-thumbnail-placeholder-background);
    block-size: 100%;
    border-radius: var(--wzc-event-thumbnail-radius);
    box-sizing: border-box;
    inline-size: 100%;
    color: var(--wzc-event-thumbnail-placeholder-color);
    min-block-size: 0;
    overflow: hidden;
    position: relative;
    touch-action: pan-y;
    -webkit-touch-callout: none;
    user-select: none;
    grid-column: 1;
    grid-row: 1 / -1;
    z-index: 0;
  }

  .thumbnail-wrap.alert {
    --wzc-activity-thumbnail-outline-color: var(--wzc-activity-alert-color);
  }

  .thumbnail-wrap.detection {
    --wzc-activity-thumbnail-outline-color: var(--wzc-activity-detection-color);
  }

  .thumbnail-wrap.alert::after,
  .thumbnail-wrap.detection::after {
    border: var(--wzc-activity-thumbnail-outline-width) solid
      var(--wzc-activity-thumbnail-outline-color);
    border-radius: inherit;
    box-sizing: border-box;
    content: "";
    inset: 0;
    pointer-events: none;
    position: absolute;
    z-index: 2;
  }

  .thumbnail,
  .inline-preview,
  .placeholder {
    block-size: 100%;
    border-radius: inherit;
    inline-size: 100%;
  }

  .thumbnail:not(.loaded) {
    visibility: hidden;
  }

  .thumbnail,
  .inline-preview {
    position: absolute;
    inset: 0;
    object-fit: cover;
    object-position: center;
  }

  .thumbnail {
    background: var(--wzc-event-thumbnail-placeholder-background);
    color: var(--wzc-event-thumbnail-placeholder-color);
  }

  .inline-preview {
    pointer-events: none;
  }

  .ribbon {
    display: grid;
    grid-template-columns: repeat(
      var(--wzc-latest-ribbon-columns),
      minmax(0, 1fr)
    );
    gap: var(--wzc-stage-activity-gap);
  }

  .ribbon .tile {
    display: block;
    aspect-ratio: 1;
    block-size: auto;
    min-inline-size: 0;
    min-block-size: 0;
    padding: 0;
    background: var(--wzc-media-placeholder-background);
  }

  .ribbon .thumbnail-wrap {
    aspect-ratio: 1;
    border-radius: inherit;
  }

  .thumbnail-preview {
    background: var(--wzc-media-preview-surface);
    border: 1px solid var(--wzc-media-preview-border);
    border-radius: var(--wzc-media-preview-radius);
    box-shadow: var(--wzc-media-preview-shadow);
    box-sizing: border-box;
    color: var(--wzc-color-text-1);
    inset: auto;
    margin: 0;
    overflow: hidden;
    padding: 0;
    pointer-events: none;
    position: fixed;
  }

  .thumbnail-preview img {
    aspect-ratio: 16 / 9;
    display: block;
    inline-size: 100%;
    object-fit: cover;
  }

  .preview-label {
    display: block;
    padding: 0.25rem 0.4rem;
    font-family: var(--wzc-font-family);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
  }

  .placeholder {
    align-items: center;
    background: var(--wzc-event-thumbnail-placeholder-background);
    color: var(--wzc-event-thumbnail-placeholder-color);
    display: flex;
    justify-content: center;
  }

  .placeholder svg {
    block-size: auto;
    inline-size: var(--wzc-event-thumbnail-placeholder-icon-size);
    opacity: 0.55;
  }

  .duration {
    background: var(--wzc-event-duration-background);
    border-radius: var(--wzc-radius-small);
    bottom: 0.3rem;
    right: 0.6rem;
    color: var(--wzc-event-duration-color);
    font-size: var(--wzc-font-size-small);
    inset-inline-end: 0.2rem;
    line-height: 1;
    padding: 0.18rem 0.25rem;
    position: absolute;
    z-index: 3;
  }

  .in-progress {
    background: var(--wzc-color-fill-warning-quiet);
    border: 1px solid var(--wzc-color-border-warning);
    border-radius: var(--wzc-radius-small);
    bottom: 0.2rem;
    color: var(--wzc-color-warning-text);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
    inset-inline-start: 50%;
    line-height: 1;
    max-inline-size: calc(100% - 4rem);
    overflow: hidden;
    padding: 0.18rem 0.35rem;
    pointer-events: none;
    position: absolute;
    text-overflow: ellipsis;
    transform: translateX(-50%);
    white-space: nowrap;
    z-index: 3;
  }

  .ribbon .in-progress {
    box-sizing: border-box;
    max-inline-size: calc(100% - 0.5rem);
  }

  .review-state {
    align-items: center;
    appearance: none;
    background: transparent;
    border: 1px solid currentcolor;
    border-radius: var(
      --wzc-review-state-border-radius,
      var(--wzc-radius-small)
    );
    block-size: var(--wzc-review-state-block-size, auto);
    box-sizing: border-box;
    display: inline-flex;
    gap: var(--wzc-review-state-gap, 0.225rem);
    inline-size: var(--wzc-review-state-inline-size, auto);
    inset-block-end: var(--wzc-review-state-inset-block-end, auto);
    inset-inline-start: var(--wzc-review-state-inset-inline-start, auto);
    justify-content: var(--wzc-review-state-justify-content, flex-start);
    min-block-size: var(--wzc-review-state-min-block-size, 1.1625rem);
    max-inline-size: 100%;
    margin-block-start: var(--wzc-review-state-margin-block-start, 0.15rem);
    padding: var(
      --wzc-review-state-padding,
      0.09rem 0.3375rem 0.09rem 0.225rem
    );
    cursor: pointer;
    color: var(--wzc-review-state-color);
    pointer-events: auto;
    position: var(--wzc-review-state-position, relative);
    z-index: 2;
    -webkit-tap-highlight-color: transparent;
  }

  .review-state.icon-only {
    ${reviewStateIconProperties}
  }

  .review-state.icon-only .review-state-indicator {
    ${reviewStateIndicatorIconProperties}
  }

  .review-state::before {
    content: "";
    inset: 50% auto auto 50%;
    min-block-size: 2.75rem;
    min-inline-size: 2.75rem;
    position: absolute;
    transform: translate(-50%, -50%);
  }

  .review-state-indicator {
    display: inline-grid;
    flex: 0 0 auto;
    inline-size: 0.9375rem;
    block-size: 0.9375rem;
    place-items: center;
    color: inherit;
  }

  .review-state.reviewed {
    --wzc-review-state-color: var(--wzc-review-reviewed-color);
  }

  .review-state.unreviewed {
    --wzc-review-state-color: var(--wzc-review-unreviewed-color);
  }

  .review-state svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }

  .review-state-label {
    display: var(--wzc-review-state-label-display, inline);
    font-size: 0.5625rem;
    font-weight: var(--wzc-font-weight-semibold);
    line-height: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (hover: hover) {
    .review-state:hover:not(:disabled) {
      background: var(--wzc-color-surface);
    }

    .review-state:hover:not(:disabled) .review-state-indicator {
      transform: scale(1.06);
    }
  }

  .review-state:focus-visible {
    outline: none;
  }

  .review-state:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  .review-state:disabled {
    cursor: progress;
    opacity: var(--wzc-control-disabled-opacity);
  }

  .details {
    align-self: start;
    grid-column: 2;
    grid-row: 2;
    min-inline-size: 0;
    overflow: hidden;
    padding-block: 0 var(--wzc-event-content-padding);
    pointer-events: none;
  }

  .review-aside {
    align-content: stretch;
    display: grid;
    grid-column: var(--wzc-activity-review-aside-grid-column, 3);
    grid-row: 1 / -1;
    grid-template-rows: 1fr var(--wzc-event-action-size) 1fr;
    min-inline-size: 0;
  }

  .analysis-title,
  .export-status {
    align-items: center;
    border-radius: var(--wzc-radius-pill);
    box-sizing: border-box;
    display: inline-flex;
    gap: 0.35rem;
    justify-self: start;
    line-height: var(--wzc-line-height-condensed);
    max-inline-size: 100%;
    block-size: var(--wzc-event-action-size);
    min-inline-size: 0;
    padding: 0.25rem 0.65rem;
  }

  .analysis-title {
    appearance: none;
    background: var(--wzc-color-surface);
    border: 1px solid var(--wzc-color-border-control);
    color: var(--wzc-event-secondary-color);
    cursor: pointer;
    grid-row: 2;
    pointer-events: auto;
    position: relative;
    z-index: 2;
  }

  .analysis-title ha-icon {
    flex: 0 0 auto;
    --mdc-icon-size: 1rem;
  }

  .analysis-title::before {
    content: "";
    inset: 50% 0 auto;
    min-block-size: 2.75rem;
    position: absolute;
    transform: translateY(-50%);
  }

  .analysis-title span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .export-status,
  .export-progress-value {
    box-sizing: border-box;
    font-size: var(--wzc-font-size-small);
    max-inline-size: min(24rem, 100%);
    pointer-events: none;
    position: relative;
    z-index: 2;
  }

  .review-aside:has(.analysis-title) .export-status,
  .review-aside:has(.analysis-title) .export-progress-value {
    align-self: start;
    grid-row: 3;
    margin-block-start: 0.2rem;
  }

  .review-aside:not(:has(.analysis-title)) .export-status,
  .review-aside:not(:has(.analysis-title)) .export-progress-value {
    align-self: center;
    grid-row: 2;
  }

  .export-status {
    border: 1px solid currentcolor;
    font-weight: var(--wzc-font-weight-semibold);
  }

  .reviews:not(.compact-dense) .export-status {
    block-size: 1.5rem;
    padding-block: 0.1rem;
  }

  .export-status.progress {
    background: var(--wzc-color-surface-secondary);
    color: var(--wzc-color-text-2);
  }

  .export-spinner {
    block-size: 1rem;
    display: grid;
    flex: 0 0 1rem;
    inline-size: 1rem;
    place-items: center;
    position: relative;
  }

  .export-spinner ha-spinner {
    position: absolute;
    transform: scale(0.62);
    transform-origin: center;
  }

  .export-progress-value {
    color: var(--wzc-color-text-2);
    display: grid;
    gap: 0.2rem;
  }

  .export-progress-value ha-progress-bar {
    inline-size: 100%;
  }

  .export-status.success {
    background: var(--wzc-color-fill-success-quiet);
    color: var(--wzc-color-success);
  }

  .export-status.failed {
    background: var(--wzc-color-fill-error-quiet);
    color: var(--wzc-color-error);
  }

  .analysis-title:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  @media (hover: hover) {
    .analysis-title:hover {
      background: var(--wzc-color-surface-secondary);
    }
  }

  .badges {
    align-items: center;
    display: flex;
    flex-wrap: nowrap;
    gap: 0.25rem;
    grid-column: var(--wzc-activity-badge-grid-column, 2 / 4);
    grid-row: 1;
    min-inline-size: 0;
    overflow: hidden;
    padding-block-start: calc(var(--wzc-event-content-padding) + 0.65rem);
    padding-inline-end: var(--wzc-event-action-margin);
  }

  .badges wzc-badge {
    --wzc-badge-font-size: var(--wzc-event-badge-font-size);
    --wzc-badge-padding: var(--wzc-event-badge-padding);
  }

  .badges wzc-badge[hidden] {
    display: none;
  }

  .metadata {
    align-items: center;
    color: var(--wzc-event-secondary-color);
    display: flex;
    font-size: var(--wzc-font-size-small);
    gap: var(--wzc-event-metadata-gap);
    line-height: var(--wzc-line-height-condensed);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .metadata + .metadata {
    margin-block-start: var(--wzc-event-metadata-row-gap);
  }

  .metadata-icon {
    display: inline-flex;
    flex: 0 0 auto;
  }

  .metadata-icon svg {
    block-size: var(--wzc-event-metadata-icon-size);
    inline-size: var(--wzc-event-metadata-icon-size);
  }

  .metadata > span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .actions {
    align-self: center;
    display: var(--wzc-activity-actions-display, flex);
    gap: var(--wzc-media-action-gap);
    grid-column: 4;
    grid-row: 1 / -1;
    margin-inline-end: var(--wzc-event-action-margin);
    position: relative;
    z-index: 2;
  }

  .reviews .actions .wzc-activity-action {
    --wzc-event-action-size: var(--wzc-recorded-media-footer-action-size);
  }

  .reviews .actions ha-icon {
    --mdc-icon-size: var(--wzc-recorded-media-footer-action-icon-size);
  }

  .reviews .tile:has(.review-footer .review-info) .actions {
    margin-block-end: 1.5rem;
  }

  .review-info {
    align-items: center;
    appearance: none;
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    block-size: 1.5rem;
    bottom: 0.12rem;
    color: var(--wzc-event-secondary-color);
    display: inline-flex;
    inline-size: 1.5rem;
    inset-inline-end: var(--wzc-event-action-margin);
    justify-content: center;
    padding: 0;
    pointer-events: auto;
    position: absolute;
    z-index: 2;
  }

  .review-info::before {
    content: "";
    inset: 50% auto auto 50%;
    min-block-size: 2.75rem;
    min-inline-size: 2.75rem;
    position: absolute;
    transform: translate(-50%, -50%);
  }

  .review-info svg {
    block-size: 1.25rem;
    inline-size: 1.25rem;
  }

  @media (hover: hover) {
    .tile:hover {
      background: var(--wzc-event-tile-hover-background);
    }

    .review-info:hover {
      color: var(--wzc-color-primary);
    }
  }

  .loading {
    align-items: center;
    block-size: 100%;
    color: var(--wzc-event-secondary-color);
    display: flex;
    justify-content: center;
    text-align: center;
  }

  .visually-hidden {
    position: absolute;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    inline-size: 1px;
    block-size: 1px;
    white-space: nowrap;
  }

  @container activity-list (max-width: ${responsiveWidths.wide}) {
    .tile {
      grid-template-columns:
        var(--wzc-event-thumbnail-inline-size)
        clamp(
          var(--wzc-event-metadata-safety-inline-size),
          16cqi,
          var(--wzc-event-metadata-column-size)
        )
        minmax(0, 1fr) auto;
    }
  }

  @container activity-list (width > ${responsiveWidths.compact}) and (max-width: ${responsiveWidths.narrow}) {
    .reviews.standard .tile {
      grid-template-columns:
        var(--wzc-event-thumbnail-inline-size)
        minmax(0, var(--wzc-event-metadata-safety-inline-size))
        minmax(0, 1fr) auto;
    }
  }

  @container activity-list (max-width: ${responsiveWidths.narrow}) {
    .analysis-title {
      align-items: center;
      background: transparent;
      border: 0;
      block-size: 1.5rem;
      bottom: 0.12rem;
      inline-size: 1.5rem;
      inset-inline-end: calc(var(--wzc-event-action-margin) + 1.5rem + 1.25rem);
      justify-content: center;
      padding: 0;
      position: absolute;
    }

    .analysis-title ha-icon {
      --mdc-icon-size: 1.25rem;
    }

    .analysis-title::before {
      inset: 50% auto auto 50%;
      min-inline-size: 2.75rem;
      transform: translate(-50%, -50%);
    }

    .analysis-title span {
      display: none;
    }

    .review-aside:has(.analysis-title) .export-status,
    .review-aside:has(.analysis-title) .export-progress-value {
      align-self: center;
      grid-row: 2;
      margin-block-start: 0;
    }

    @media (hover: hover) {
      .analysis-title:hover {
        background: transparent;
        color: var(--wzc-color-primary);
      }
    }
  }

  @container activity-list (max-width: ${responsiveWidths.compact}) {
    .viewport {
      --wzc-activity-actions-display: none;
      --wzc-activity-badge-grid-column: 2 / 4;
      --wzc-activity-review-aside-grid-column: 3;
      --wzc-activity-tile-grid-columns: var(--wzc-event-thumbnail-inline-size)
        minmax(0, max-content) minmax(0, 1fr) 0;
    }

    .reviews:not(.compact-dense) .tile {
      --wzc-event-tile-gap: 0.15rem;
      column-gap: var(--wzc-event-tile-gap);
      grid-template-columns:
        var(--wzc-event-thumbnail-inline-size)
        minmax(0, max-content) minmax(0, 1fr) 0;
    }

    .reviews:not(.compact-dense) .details {
      grid-column: 2 / 4;
    }

    .badges wzc-badge {
      flex: 0 0 auto;
    }

    .review-aside {
      grid-row: 2;
      justify-self: end;
      max-inline-size: 100%;
    }
  }

  /* Two thirds of the canonical 480px compact width: tiles below 320px. */
  @container activity-tile (max-width: calc(${responsiveWidths.compact} * 2 / 3 - 1px)) {
    .review-state {
      ${reviewStateIconProperties}
    }

    .review-state-indicator {
      ${reviewStateIndicatorIconProperties}
    }
  }

  .viewport.thumbnail-presentation {
    --wzc-event-tile-background: var(
      --wzc-carousel-tile-background,
      var(--wzc-media-overlay-surface)
    );
    --wzc-event-tile-hover-background: var(--wzc-event-tile-background);
    --wzc-event-tile-border-width: 1px;
    --wzc-event-tile-border-color: var(
      --wzc-carousel-tile-border-color,
      var(--wzc-media-overlay-border-color)
    );
    --wzc-event-tile-radius: var(--wzc-media-overlay-radius);
    --wzc-event-tile-shadow: none;
    --wzc-event-thumbnail-radius: var(--wzc-media-overlay-radius);
    --wzc-event-thumbnail-placeholder-background: var(
      --wzc-carousel-thumbnail-background,
      var(--wzc-media-overlay-surface)
    );
    --wzc-event-thumbnail-placeholder-color: var(
      --wzc-carousel-thumbnail-color,
      var(--wzc-media-overlay-color)
    );
    --wzc-event-secondary-color: var(
      --wzc-carousel-tile-color,
      var(--wzc-color-text-2)
    );
    color: var(--wzc-carousel-tile-color, var(--wzc-media-overlay-color));
    --wzc-event-list-gap: 8px;
    --wzc-event-list-padding: 4px;
    --wzc-media-day-header-gap: 0px;

    grid-template-rows: minmax(0, 1fr);
    min-block-size: 0;
    max-block-size: none;
  }

  .viewport.thumbnail-presentation .scroller {
    --wzc-event-tile-block-size: calc((100cqi - 18px) * 9 / 16 + 30px);
  }

  .thumbnail-presentation .scroller[data-carousel-orientation="horizontal"] {
    padding-block-start: var(--wzc-event-list-padding);
  }

  .thumbnail-presentation
    .scroller[data-carousel-orientation="horizontal"]
    .list {
    flex: none;
    inline-size: max-content;
  }

  .thumbnail-presentation
    .scroller[data-carousel-orientation="horizontal"]
    .skeleton-list {
    display: flex;
  }

  .thumbnail-presentation
    .scroller[data-carousel-orientation="horizontal"]
    .skeleton-row {
    inline-size: var(--wzc-carousel-item-inline-size, 144px);
    block-size: calc(
      var(--wzc-carousel-item-inline-size, 144px) * 9 / 16 + 30px
    );
  }

  .thumbnail-presentation
    .scroller[data-carousel-orientation="horizontal"]
    .thumbnail-footer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }

  .viewport.thumbnail-presentation .tile {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) 20px;
    gap: 0;
    padding: 4px;
  }

  .viewport.thumbnail-presentation .thumbnail-wrap {
    border-radius: var(--wzc-media-overlay-radius);
    grid-column: 1;
    grid-row: 1;
  }

  .viewport.thumbnail-presentation .duration {
    display: none;
  }

  .thumbnail-footer {
    align-items: center;
    display: flex;
    gap: 4px;
    grid-column: 1;
    grid-row: 2;
    justify-content: space-between;
    min-inline-size: 0;
    font-size: var(--wzc-font-size-small);
    line-height: 1;
  }

  .thumbnail-footer span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .thumbnail-footer time {
    flex: 0 0 auto;
  }

  .viewport.thumbnail-presentation .analysis-title {
    grid-area: 1 / 1 / -1 / -1;
    align-self: start;
    justify-self: start;
    margin: 0;
    z-index: 2;
    align-items: start;
    background: transparent;
    border: 0;
    block-size: 44px;
    inline-size: 44px;
    inset: 4px auto auto 4px;
    justify-content: start;
    padding: 0;
    position: absolute;
  }

  .viewport.thumbnail-presentation .analysis-title::before {
    display: none;
  }

  .viewport.thumbnail-presentation .analysis-title ha-icon {
    --mdc-icon-size: 20px;
    background: var(--wzc-media-overlay-background);
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-radius-pill);
    block-size: 24px;
    color: var(--wzc-media-overlay-color);
    display: grid;
    inline-size: 24px;
    place-items: center;
  }

  .viewport.thumbnail-presentation .analysis-title span {
    display: none;
  }

  .viewport.thumbnail-presentation .wzc-paged-carousel-track.virtualized .tile {
    position: absolute;
  }
`;
