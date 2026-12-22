import { css } from "lit";

export const confirmRemovalDialogStyles = css`
  dialog {
    background: var(--wzc-task-dialog-background);
    block-size: fit-content;
    backdrop-filter: var(--wzc-task-dialog-backdrop-filter);
    inline-size: min(27rem, calc(100vw - 2rem));
    inset: 0;
    margin: auto;
  }

  dialog::backdrop {
    background: transparent;
    backdrop-filter: none;
  }

  p {
    padding: 0.5rem 1rem 1rem;
  }

  footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
    padding: 0 1rem 1rem;
  }
`;
