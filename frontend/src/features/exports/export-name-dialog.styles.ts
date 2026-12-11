import { css } from "lit";

export const exportNameDialogStyles = css`
  dialog {
    background: var(--wzc-task-dialog-background);
    border-radius: var(--wzc-task-dialog-radius);
    box-shadow: var(--wzc-task-dialog-shadow);
    backdrop-filter: var(--wzc-task-dialog-backdrop-filter);
  }

  form,
  section,
  label {
    display: grid;
  }

  section {
    gap: 1rem;
    padding: 0.5rem 1.25rem 1rem;
  }

  p {
    color: var(--wzc-color-text-2);
    line-height: 1.45;
  }

  label {
    gap: 0.4rem;
  }

  label span {
    font-size: var(--wzc-font-size-small);
    font-weight: var(--wzc-font-weight-semibold);
  }

  input {
    background: var(--wzc-color-surface);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    box-sizing: border-box;
    color: var(--wzc-color-text-1);
    font: inherit;
    min-block-size: 2.75rem;
    padding: 0.5rem 0.7rem;
  }

  input:focus-visible,
  .wzc-button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }

  footer {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    padding: 0 1.25rem 1.25rem;
  }

  footer button {
    background: var(--wzc-color-surface);
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    color: var(--wzc-color-text-1);
    font: inherit;
    min-block-size: 2.75rem;
    padding: 0.5rem 0.9rem;
  }
`;
