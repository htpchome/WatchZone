import { css } from "lit";
import { administrationButtonStyles } from "../button.styles";

export const cameraGroupsPanelStyles = css`
  ${administrationButtonStyles}
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
  }
  [hidden] {
    display: none !important;
  }
  .guidance,
  .source,
  .empty,
  .hint {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    line-height: var(--wzc-line-height-normal);
  }
  .guidance {
    margin: 0 0 1rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-block: 0.65rem;
  }
  .catalog {
    display: grid;
    gap: var(--wzc-sortable-gap);
  }
  .group-tile {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.25rem;
    padding: 0.25rem 0.35rem 0.25rem 0.65rem;
    border: 1px solid var(--wzc-sortable-border-color);
    border-radius: var(--wzc-sortable-radius);
    background: var(--wzc-color-background);
  }
  .members {
    --wzc-sortable-tile-min-block-size: 2.75rem;
    --wzc-sortable-tile-padding: 0 0.35rem;
  }
  .member-name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--wzc-font-size-medium);
  }
  .member-picker {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
  }

  .copy {
    display: grid;
    min-inline-size: 0;
    gap: 0.15rem;
  }
  .copy strong,
  .copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .copy strong {
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
  }
  .wzc-icon-button {
    display: inline-grid;
    place-items: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    padding: 0.6rem;
    border: 0;
    border-radius: var(--wzc-radius-medium);
    color: var(--wzc-color-text-2);
    background: transparent;
  }
  .wzc-icon-button svg {
    inline-size: 100%;
    block-size: 100%;
  }
  .wzc-icon-button:active {
    background: var(--wzc-color-fill-primary);
  }
  @media (hover: hover) and (pointer: fine) {
    .wzc-icon-button:not(:disabled):hover {
      background: var(--wzc-color-fill-primary);
    }
  }
  form {
    display: grid;
    gap: 0.75rem;
    margin-block-start: 1rem;
    padding: 0.85rem;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-medium);
  }
  h3 {
    margin: 0;
    font-size: var(--wzc-font-size-medium);
  }
  h2 {
    margin: 0 0 0.75rem;
    font-size: 1.25rem;
  }
  .field {
    display: grid;
    min-inline-size: 0;
    gap: 0.3rem;
    font-size: var(--wzc-font-size-small);
  }
  input,
  select {
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: 2.75rem;
    padding: 0.5rem;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    background: var(--wzc-color-surface);
    color: var(--wzc-color-text-1);
    font: inherit;
  }
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  input:disabled,
  select:disabled {
    opacity: var(--wzc-control-disabled-opacity, 0.55);
    cursor: not-allowed;
  }

  dialog {
    box-sizing: border-box;
    inline-size: min(34rem, calc(100vw - 2rem));
    max-block-size: calc(100dvh - 2rem);
    padding: 1rem;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-task-dialog-radius);
    box-shadow: var(--wzc-task-dialog-shadow);
    background: var(--wzc-task-dialog-background);
    color: var(--wzc-color-text-1);
  }
  dialog::backdrop {
    background: var(--wzc-dialog-scrim-background);
    backdrop-filter: var(--wzc-dialog-scrim-backdrop-filter);
  }
  dialog header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-inline-start: -0.35rem;
  }
  dialog h2 {
    margin: 0;
  }
  dialog footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.75rem;
    margin-block-start: 1rem;
  }
  dialog .wzc-button.danger {
    background: var(--wzc-color-fill-error);
    color: var(--wzc-color-on-error);
  }
  .confirm-copy {
    display: grid;
    gap: 0.35rem;
    overflow-wrap: anywhere;
  }
  .source-removal-warning {
    color: var(--wzc-color-text-1);
    font-weight: var(--wzc-font-weight-semibold);
  }
  .hint {
    margin: 0;
  }
`;
