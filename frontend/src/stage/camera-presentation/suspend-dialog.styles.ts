import { css } from "lit";
export const cameraSuspendDialogStyles = css`
  .dialog-icon.suspend {
    color: var(--wzc-color-error);
    background: var(--wzc-color-fill-error-quiet);
  }
  .dialog-icon.resume {
    color: var(--wzc-color-success);
    background: var(--wzc-color-fill-success-quiet);
  }
  .warning {
    padding: 0.75rem;
    color: var(--wzc-suspend-warning-color);
    background: var(--wzc-suspend-warning-background);
    border: 1px solid var(--wzc-suspend-warning-border-color);
    border-radius: var(--wzc-radius-medium);
  }
`;
