import { css } from "lit";

import { administrationButtonStyles } from "../button.styles";
import { administrationPanelShellStyles } from "../panel-shell.styles";

export const cameraGroupsPanelStyles = css`
  ${administrationPanelShellStyles}
  ${administrationButtonStyles}
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--wzc-color-text-1);
  }
  [hidden] {
    display: none !important;
  }
  .source,
  .empty,
  .hint {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    line-height: var(--wzc-line-height-normal);
  }
  .guidance {
    color: var(--wzc-color-text-2);
    line-height: var(--wzc-line-height-normal);
    margin: 8px 0 12px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-block-start: 0.75rem;
  }
  .catalog {
    display: grid;
    gap: 0.5rem;
  }
  .group-tile {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0.25rem;
    min-block-size: 3.5rem;
    box-sizing: border-box;
    padding: 0.35rem 0.5rem 0.35rem 0.85rem;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-accordion-radius);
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
    align-items: end;
    gap: 0.5rem;
  }

  .copy {
    display: grid;
    min-inline-size: 0;
    gap: 0.15rem;
    overflow-wrap: anywhere;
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
    margin: 0;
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
    border: 1px solid var(--wzc-color-border);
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

  .source-removal-warning {
    color: var(--wzc-color-text-1);
    font-weight: var(--wzc-font-weight-semibold);
  }
  .hint {
    margin: 0;
  }
`;
