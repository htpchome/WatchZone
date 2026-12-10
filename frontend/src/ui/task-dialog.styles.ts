import { css } from "lit";

export const taskDialogStyles = css`
  dialog {
    background: var(--wzc-task-dialog-background);
    border-radius: var(--wzc-task-dialog-radius);
    box-shadow: var(--wzc-task-dialog-shadow);
    backdrop-filter: var(--wzc-task-dialog-backdrop-filter);
  }

  form {
    display: grid;
    gap: 1rem;
    padding: clamp(1rem, 5cqi, 1.5rem);
  }

  h2,
  p {
    margin: 0;
  }

  .description {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 0.75rem;
  }

  dialog.wzc-phone-bottom-sheet {
    --wzc-bottom-sheet-radius: var(--wzc-task-dialog-radius);
  }

  .dialog-icon {
    color: var(--wzc-color-primary);
    background: var(--wzc-color-fill-primary);
    display: grid;
    place-items: center;
    box-sizing: border-box;
    inline-size: 2.5rem;
    block-size: 2.5rem;
    border: 1px solid currentColor;
    border-radius: 50%;
  }

  .dialog-icon.danger {
    color: var(--wzc-color-error);
    background: var(--wzc-color-fill-error-quiet);
  }

  .dialog-icon svg {
    inline-size: 1.5rem;
    block-size: 1.5rem;
    fill: currentColor;
  }

  p {
    color: var(--wzc-color-text-2);
    line-height: 1.45;
  }

  footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
    margin-block-start: 0.25rem;
  }

  button {
    min-block-size: 2.5rem;
    padding-inline: 1rem;
    color: var(--wzc-color-text-1);
    background: transparent;
    border: 1px solid var(--wzc-color-border-control);
    border-radius: var(--wzc-radius-medium);
    font: inherit;
    cursor: pointer;
  }

  button.danger {
    color: var(--wzc-color-on-error);
    background: var(--wzc-color-fill-error);
    border-color: var(--wzc-color-border-danger);
  }

  button.positive {
    color: var(--wzc-color-on-success);
    background: var(--wzc-color-fill-success);
    border-color: var(--wzc-color-success);
  }

  footer button[type="button"]:not(.primary):not(.danger):not(.positive) {
    background: var(--wzc-color-surface-secondary);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  input:disabled {
    cursor: not-allowed;
  }
  button.primary {
    color: var(--wzc-color-text-reversed);
    background: var(--wzc-color-primary);
    border-color: var(--wzc-color-primary);
  }
`;
