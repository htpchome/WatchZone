import { css } from "lit";

export const removalDialogStyles = css`
  .removal-dialog {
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
  .removal-dialog::backdrop {
    background: var(--wzc-dialog-scrim-background);
    backdrop-filter: var(--wzc-dialog-scrim-backdrop-filter);
  }
  .removal-dialog header {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-inline-start: -0.35rem;
  }
  .removal-dialog h2 {
    margin: 0;
  }
  .removal-dialog footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.75rem;
    margin-block-start: 1rem;
  }
  .removal-dialog .wzc-button.danger {
    background: var(--wzc-color-fill-error);
    color: var(--wzc-color-on-error);
  }
  .confirm-copy {
    display: grid;
    gap: 0.35rem;
    overflow-wrap: anywhere;
  }
  .removal-dialog .close-removal {
    display: grid;
    place-items: center;
    inline-size: 44px;
    block-size: 44px;
    padding: 10px;
    border: 0;
    border-radius: var(--wzc-radius-pill);
    color: inherit;
    background: transparent;
    cursor: pointer;
  }
  .close-removal svg {
    inline-size: 100%;
    block-size: 100%;
  }
`;
