import { css } from "lit";

export const cardEditorStyles = css`
  :host {
    display: block;
    box-sizing: border-box;
    inline-size: 100%;
    color: var(--wzc-color-text-1);
    background: transparent;
  }

  [hidden] {
    display: none !important;
  }

  ha-input,
  ha-selector {
    inline-size: 100%;
  }

  .editor-guidance {
    margin: 0 0 0.75rem;
    padding: 0.75rem;
    color: var(--wzc-color-text-2);
    background: var(--wzc-color-fill-primary);
    border-radius: var(--wzc-radius-small);
  }
  .editor-guidance a {
    color: var(--wzc-color-primary);
  }

  ha-selector {
    display: block;
  }

  .editor-status {
    position: sticky;
    z-index: 5;
    inset-block-start: 0;
    margin-block-end: 0.75rem;
    padding-block-start: 0.25rem;
  }

  .section-title {
    margin-block-start: 1.5rem;
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-medium);
    line-height: var(--wzc-line-height-condensed);
  }

  .boolean-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    box-sizing: border-box;
    margin-block-start: 0.5rem;
  }

  .row-boolean-option {
    inline-size: 100%;
  }

  .row-boolean-option::part(base) {
    inline-size: 100%;
    flex-direction: row-reverse;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .row-boolean-option::part(label) {
    flex: 1;
    min-inline-size: 0;
    text-align: start;
    line-height: var(--wzc-line-height-normal);
  }

  .boolean-description {
    display: block;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .live-settings-toggles .boolean-row {
    padding-block: 0.4rem;
  }

  .divided-settings-list {
    border-block: 1px solid var(--wzc-accordion-border-color);
  }

  .review-settings-list > *,
  .preview-grid-settings-list > * {
    padding-block: 0.4rem;
  }

  .review-settings-list > * + *,
  .preview-grid-settings-list > * + *,
  .divided-settings-list > * + * {
    border-block-start: 1px solid var(--wzc-accordion-border-color);
  }

  .review-settings-list > .boolean-row {
    margin-block-start: 0;
    padding-block: 0;
  }

  .review-settings-list > .segmented-setting {
    margin-block-start: 0;
  }

  .divided-settings-list {
    margin-block-start: 1rem;
  }
  .divided-settings-list .boolean-row {
    margin: 0;
  }
  .minimal-camera-selectors {
    display: grid;
    gap: 0.75rem;
  }
  .minimal-camera-selectors > .segmented-setting {
    margin-block-start: 0;
  }

  .segmented-setting {
    display: grid;
    gap: 0.35rem;
    margin-block-start: 0.75rem;
  }

  .segmented-setting > .boolean-row {
    margin-block-start: 0;
  }

  .editor-settings-group {
    display: grid;
    gap: 0.75rem;
    margin-block-start: 1.5rem;
  }

  .editor-settings-group > .segmented-setting {
    margin-block-start: 0;
  }

  .editor-settings-group-heading {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 0.5rem;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
    line-height: var(--wzc-line-height-condensed);
  }

  .editor-settings-group-heading::after {
    content: "";
    flex: 1;
    border-block-start: 1px solid var(--wzc-accordion-border-color);
  }

  [data-setting="camera-only-carousel"]::part(option) {
    flex: 1 1 auto;
    min-inline-size: min-content;
    white-space: normal;
  }

  .segmented-setting-label {
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-medium);
  }

  .segmented-setting-description {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    line-height: var(--wzc-line-height-normal);
  }

  .segmented-setting-description a {
    color: var(--wzc-color-primary);
  }

  .stage-type-setting,
  .stage-layout-setting {
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .stage-layout-setting {
    margin-block-start: 1rem;
  }

  .stage-type-setting legend,
  .stage-layout-setting legend {
    margin-block-end: 0.45rem;
    padding: 0;
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-medium);
  }

  .stage-type-options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
    gap: 0.5rem;
  }

  :is(.stage-type-option, .editor-choice) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 0.5rem;
    box-sizing: border-box;
    min-block-size: 6.5rem;
    padding: 0.65rem;
    color: var(--wzc-color-text-1);
    background: transparent;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  :is(.stage-type-option, .editor-choice).selected {
    background: var(--wzc-color-fill-primary);
    border-color: var(--wzc-color-primary);
  }

  .stage-type-option.disabled {
    color: var(--wzc-color-text-3);
    cursor: not-allowed;
  }

  :is(.stage-type-option, .editor-choice) input {
    appearance: none;
    box-sizing: border-box;
    inline-size: 1rem;
    block-size: 1rem;
    margin: 0.05rem 0 0;
    background: var(--wzc-color-surface);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: 50%;
  }

  :is(.stage-type-option, .editor-choice) input:checked {
    background: var(--wzc-color-primary);
    border-color: var(--wzc-color-primary);
    box-shadow: inset 0 0 0 0.2rem var(--wzc-color-surface);
  }

  :is(.stage-type-option, .editor-choice) input:focus-visible,
  .stage-layout-option input:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  .stage-type-copy {
    display: grid;
    gap: 0.25rem;
    min-inline-size: 0;
  }

  .stage-type-copy strong {
    font-size: var(--wzc-font-size-small);
    line-height: var(--wzc-line-height-condensed);
  }

  .stage-type-copy small {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    line-height: var(--wzc-line-height-condensed);
  }

  .stage-type-option.disabled .stage-type-copy small {
    color: var(--wzc-color-text-3);
  }

  .optional-interaction {
    margin-block-start: 0.5rem;
  }

  .add-interaction {
    display: grid;
    justify-items: start;
    gap: 0.25rem;
    margin-block-start: 0.5rem;
  }

  .add-interaction-choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    padding-inline-start: 0.25rem;
  }

  .remove-interaction-action {
    display: flex;
    justify-content: flex-end;
    min-block-size: 2rem;
    padding-inline-end: 0.25rem;
  }

  .stage-layout-options {
    display: grid;
    grid-template-columns: repeat(
      auto-fit,
      minmax(min(13.5rem, 100%), 13.5rem)
    );
    gap: 0.5rem 1rem;
  }

  [data-stage-profile="default"] > .stage-layout-options > :first-child {
    grid-column: 1 / -1;
    inline-size: min(7.625rem, 100%);
  }

  [data-stage-profile="phone"] > .stage-layout-options {
    grid-template-columns: repeat(
      auto-fit,
      minmax(min(11.875rem, 100%), 11.875rem)
    );
    column-gap: 0.4rem;
  }

  .stage-layout-option {
    position: relative;
    display: grid;
    align-content: start;
    gap: 0.35rem;
    box-sizing: border-box;
    min-inline-size: 0;
    padding: 0.35rem 0.5rem;
    color: var(--wzc-color-text-1);
    background: transparent;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-medium);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  [data-stage-profile="default"] .stage-layout-option {
    min-block-size: 9.875rem;
  }

  .stage-layout-info {
    position: absolute;
    inset-block-start: 0.15rem;
    inset-inline-end: 0.25rem;
    display: grid;
    place-items: center;
    inline-size: 1.5rem;
    block-size: 1.5rem;
    padding: 0;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    background: transparent;
    color: var(--wzc-color-text-2);
    cursor: pointer;
  }

  .stage-layout-info svg {
    inline-size: 1.25rem;
    block-size: 1.25rem;
  }

  .stage-layout-info:hover,
  .stage-layout-info:focus-visible {
    color: var(--wzc-color-primary);
  }

  .stage-layout-info:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
  }

  .stage-layout-summary {
    margin: 0;
    padding-inline-start: 1.1em;
    text-align: start;
    text-wrap: wrap;
  }

  .stage-layout-thumbnails {
    display: flex;
    grid-column: 1 / -1;
    justify-content: center;
    align-items: center;
    gap: inherit;
  }

  .stage-layout-thumbnail {
    inline-size: auto;
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: 106px;
    object-fit: contain;
  }

  .stage-layout-thumbnail + .stage-layout-thumbnail {
    block-size: 45px;
  }

  .stage-layout-thumbnail[data-reversed] {
    scale: -1 1;
  }

  .stage-layout-choice {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: inherit;
    cursor: inherit;
  }

  .stage-layout-choice > span:first-of-type {
    overflow-wrap: anywhere;
  }

  [data-stage-profile="default"] .stage-layout-choice > span:first-of-type {
    padding-inline-end: 1.5rem;
  }

  .stage-layout-reverse {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    justify-self: end;
    gap: 0.35rem;
    cursor: inherit;
  }

  .stage-layout-option.selected {
    background: var(--wzc-color-fill-primary);
    border-color: var(--wzc-color-primary);
  }

  .stage-layout-option input {
    inline-size: 1rem;
    block-size: 1rem;
    margin: 0;
    accent-color: var(--wzc-color-primary);
  }

  @media (hover: hover) and (pointer: fine) {
    .stage-type-option:not(.disabled):hover,
    .stage-layout-option:hover {
      border-color: var(--wzc-color-primary);
    }
  }

  .camera-list-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    margin-block-end: 0.65rem;
  }

  .camera-list-heading span,
  .camera-tile-copy small,
  .capability-status,
  .character-count,
  .empty-camera-section {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .camera-tile-copy {
    display: grid;
    min-inline-size: 0;
    gap: 0.15rem;
  }

  .camera-tile-copy span,
  .camera-tile-copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .secondary-camera-heading {
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-small);
    line-height: var(--wzc-line-height-condensed);
  }

  .secondary-camera-list {
    display: grid;
    gap: var(--wzc-sortable-gap);
    margin-block-start: 0.5rem;
    margin-inline-start: 0.75rem;
  }

  .secondary-camera-tile {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    box-sizing: border-box;
    min-block-size: 2.75rem;
    padding: 0.25rem 0.35rem 0.25rem 0.65rem;
    color: var(--wzc-sortable-color);
    background: var(--wzc-sortable-background);
    border: 1px solid var(--wzc-sortable-border-color);
    border-inline-start: 0.25rem solid var(--wzc-sortable-accent-color);
    border-radius: var(--wzc-sortable-radius);
    box-shadow: var(--wzc-sortable-shadow);
  }

  [data-missing-camera] {
    --wzc-sortable-background: var(--wzc-color-fill-warning-quiet);
  }

  .camera-tile-copy .missing-camera-message {
    color: var(--wzc-color-warning-text);
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .secondary-camera-settings {
    display: grid;
    gap: 0.65rem;
    padding-block: 0.25rem;
  }

  .tile-action,
  .remove-light {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    inline-size: 2.25rem;
    block-size: 2.25rem;
    padding: 0.4rem;
    color: var(--wzc-color-text-2);
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-medium);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .tile-action svg,
  .remove-light svg {
    display: block;
    inline-size: 100%;
    pointer-events: none;
  }

  .tile-action:focus-visible,
  .remove-light:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  .camera-list-actions {
    margin-block-start: 0.75rem;
  }

  .remove-additional-camera {
    justify-self: end;
  }

  .field-error {
    color: var(--wzc-color-error);
  }

  dialog {
    box-sizing: border-box;
    inline-size: min(38rem, calc(100vw - 2rem));
    max-block-size: calc(100vh - 2rem);
    padding: 0;
    overflow: auto;
    color: var(--wzc-color-text-1);
    background: var(--wzc-task-dialog-background);
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-task-dialog-radius);
    box-shadow: var(--wzc-task-dialog-shadow);
    opacity: 1;
    backdrop-filter: var(--wzc-task-dialog-backdrop-filter);
  }

  dialog::backdrop {
    background: var(
      --wzc-editor-nested-scrim-background,
      var(--wzc-dialog-scrim-background)
    );
    backdrop-filter: var(
      --wzc-editor-nested-scrim-backdrop-filter,
      var(--wzc-dialog-scrim-backdrop-filter)
    );
  }

  dialog form {
    display: grid;
    min-block-size: 0;
  }

  dialog header {
    position: sticky;
    z-index: 1;
    inset-block-start: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    padding: 0.75rem 1rem;
    background: var(--wzc-task-dialog-background);
    border-block-end: 1px solid var(--wzc-color-border);
  }

  dialog h2,
  dialog h3 {
    margin: 0;
  }

  dialog h2 {
    grid-column: 2;
    grid-row: 1;
    font-size: 1.25rem;
    text-align: center;
  }

  dialog h3 {
    font-size: var(--wzc-font-size-medium);
  }

  .dialog-close {
    grid-column: 1;
    grid-row: 1;
    color: var(--wzc-color-text-2);
  }

  .elements-lens-selector {
    display: grid;
    gap: 4px;
    margin-bottom: 12px;
  }
  .elements-lens-selector select {
    min-height: 38px;
    color: var(--wzc-color-text-1);
    background: var(--wzc-color-surface);
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-small);
  }

  .camera-dialog-content {
    min-block-size: 0;
    padding: 0.75rem 1rem;
    overflow: auto;
    container-type: inline-size;
  }

  .camera-editor-dialog {
    overflow: hidden;
  }
  .camera-editor-dialog form {
    grid-template-rows: auto minmax(0, 1fr) auto;
    max-block-size: calc(100dvh - 2rem);
  }

  .camera-dialog-accordion {
    gap: 0.35rem;
  }

  .camera-section-fields {
    display: grid;
    gap: 0.5rem;
  }

  .additional-camera-settings,
  .additional-camera-help {
    padding: 0.75rem;
    background: var(--wzc-color-surface-secondary);
    border-inline-start: 3px solid var(--wzc-color-primary);
    border-radius: 0 var(--wzc-radius-large) var(--wzc-radius-large) 0;
  }
  .additional-camera-settings {
    gap: 0.65rem;
  }
  .additional-camera-help {
    --wzc-accordion-border-color: transparent;
    --wzc-accordion-background: transparent;
    padding: 0;
  }
  .add-additional-camera,
  .remove-additional-camera {
    justify-self: start;
  }
  .remove-additional-camera {
    justify-self: end;
  }
  .additional-layout-setting {
    min-inline-size: 0;
    padding: 0;
    margin: 0;
    border: 0;
  }
  .additional-layout-options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-block-start: 0.4rem;
  }
  .additional-layout-options .editor-choice {
    flex: 1;
  }

  .field-label {
    color: var(--wzc-color-text-1);
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-medium);
  }

  .camera-title-field {
    display: grid;
  }

  .character-count {
    white-space: nowrap;
  }

  .camera-options-fields {
    gap: 0.75rem;
  }
  .camera-option-copy {
    display: grid;
    gap: 0.2rem;
  }
  .camera-option-copy strong {
    font-size: var(--wzc-font-size-small);
  }
  .camera-option-copy small {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }
  .capability-notice {
    justify-self: start;
    max-inline-size: 100%;
    box-sizing: border-box;
    margin: 0;
    padding: 0.3rem 0.5rem;
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    background: var(--wzc-selection-bar-background);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
  }
  .ptz-subsetting {
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    padding-inline-start: 0.75rem;
    border: 0;
    border-inline-start: 3px solid var(--wzc-color-primary);
  }
  .ptz-subsetting legend {
    padding: 0;
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-medium);
  }
  .ptz-subsetting ha-selector {
    display: block;
    margin-block: 0.45rem;
  }
  .editor-choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-block: 0.45rem;
  }
  .editor-choice {
    min-block-size: 2.75rem;
    align-items: center;
  }
  .editor-choice strong {
    font-size: var(--wzc-font-size-small);
  }

  .empty-camera-section {
    margin: 0;
  }

  .linked-light-settings {
    display: grid;
    gap: 0.65rem;
  }

  .linked-light-row {
    display: grid;
    grid-template-columns: 1.5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.55rem;
    min-block-size: 2.75rem;
    padding: 0.35rem 0.45rem;
    background: var(--wzc-color-surface-secondary);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
  }

  .linked-light-row {
    border-inline-start: 3px solid var(--wzc-color-primary);
  }
  .linked-light-row > ha-icon {
    grid-column: 1;
    grid-row: 1;
  }
  .linked-light-copy {
    grid-column: 2;
    grid-row: 1;
  }
  .remove-light {
    grid-column: 3;
    grid-row: 1;
  }

  .linked-light-row > ha-icon,
  .add-light ha-icon {
    display: grid;
    color: var(--wzc-color-primary);
  }

  .linked-light-row ha-icon,
  .add-light ha-icon {
    inline-size: 1.25rem;
    block-size: 1.25rem;
  }

  .linked-light-copy {
    display: grid;
    min-inline-size: 0;
    gap: 0.1rem;
  }

  .linked-light-copy strong,
  .linked-light-copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .linked-light-copy small {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .light-icon-selector {
    grid-column: 1 / -1;
    grid-row: 2;
    min-inline-size: 0;
  }

  .remove-light {
    inline-size: 2.75rem;
    block-size: 2.75rem;
  }

  .add-light-form {
    display: grid;
    gap: 0.65rem;
    padding: 0.75rem;
    background: var(--wzc-color-surface-secondary);
    border-inline-start: 3px solid var(--wzc-color-primary);
    border-radius: var(--wzc-radius-large);
  }

  .add-light-heading {
    font-size: var(--wzc-font-size-small);
  }

  .add-light-fields {
    display: grid;
    grid-template-columns: 1fr;
    align-items: start;
    gap: 0.65rem;
  }

  .add-light-field {
    display: grid;
    grid-template-rows: auto minmax(3.5rem, auto);
    align-items: stretch;
    gap: 0.3rem;
    min-inline-size: 0;
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-medium);
  }

  .add-light-field ha-selector {
    align-self: stretch;
  }

  .add-light-feedback {
    margin: 0;
    padding: 0.4rem 0.55rem;
    color: var(--wzc-color-error);
    background: var(--wzc-color-fill-error-quiet);
    border: 1px solid var(--wzc-color-border-danger);
    border-radius: var(--wzc-radius-medium);
  }

  .add-light {
    justify-self: start;
  }

  .add-light-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  .remove-camera-dialog {
    inline-size: min(27rem, calc(100vw - 2rem));
  }

  .remove-camera-dialog header {
    display: block;
  }

  .remove-camera-dialog h2 {
    text-align: start;
  }

  .remove-camera-content {
    padding: 1rem;
    color: var(--wzc-color-text-2);
    line-height: var(--wzc-line-height-normal);
  }

  dialog footer {
    position: sticky;
    inset-block-end: 0;
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
    padding: 0.85rem 1rem;
    background: var(--wzc-task-dialog-background);
  }

  @media (hover: hover) and (pointer: fine) {
    .tile-action:hover,
    .remove-light:hover {
      background: var(--wzc-color-fill-primary);
    }
  }

  @media (hover: none) {
    .tile-action:hover,
    .remove-light:hover {
      background: transparent;
    }
  }
`;
