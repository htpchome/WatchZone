import { css } from "lit";

export const frigateCameraImportStyles = css`
  :host {
    display: block;
    margin-block-start: 0.75rem;
  }

  section {
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-radius-card);
    padding: 0.75rem;
  }

  .header,
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .header {
    justify-content: space-between;
  }

  h3 {
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
  }

  h3,
  p {
    margin: 0;
  }

  p,
  small {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
  }

  .picker,
  .progress {
    margin-block-start: 0.75rem;
    border-block-start: 1px solid var(--wzc-color-border);
  }

  .progress {
    padding-block-start: 0.625rem;
  }

  progress {
    display: block;
    inline-size: 100%;
    margin-block-start: 0.375rem;
    accent-color: var(--wzc-color-primary);
  }

  .choices {
    max-block-size: 15rem;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  label {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-block-size: 2.5rem;
    box-sizing: border-box;
    padding: 0.375rem 0.25rem;
  }

  .select-all {
    font-weight: var(--wzc-font-weight-medium);
  }

  .choices label {
    border-block-start: 1px solid var(--wzc-color-border);
  }

  input {
    flex-shrink: 0;
    inline-size: 1rem;
    block-size: 1rem;
    margin: 0;
    accent-color: var(--wzc-color-primary);
  }

  .camera-label {
    display: grid;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .actions {
    justify-content: flex-end;
    margin-block-start: 0.5rem;
  }
`;
