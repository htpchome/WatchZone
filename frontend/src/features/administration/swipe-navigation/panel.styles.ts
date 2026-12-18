import { css } from "lit";

export const panelStyles = css`
  section {
    border: 1px solid var(--wzc-color-border);
    border-radius: 12px;
    background: var(--wzc-color-background);
    padding: 16px;
  }
  h2 {
    font-size: 20px;
    margin: 0 0 12px;
  }
  p {
    line-height: 1.5;
    color: var(--wzc-color-text-2);
  }
  fieldset {
    border: 0;
    min-inline-size: 0;
    padding: 0;
    margin: 0;
  }
  label {
    display: flex;
    align-items: center;
    min-height: 44px;
    gap: 12px;
    overflow-wrap: anywhere;
  }
  .view {
    margin-inline-start: 12px;
    border-block-start: 1px solid var(--wzc-color-border);
  }
  input {
    flex: none;
    height: 20px;
    width: 20px;
    margin: 0;
    accent-color: var(--wzc-color-primary);
  }
  select {
    min-height: 36px;
    padding-inline: 8px;
    border: 1px solid var(--wzc-color-border);
    border-radius: 6px;
    background: var(--wzc-color-background);
    color: inherit;
    font: inherit;
  }
  select:disabled {
    opacity: 0.5;
  }
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 3px;
  }
  .wzc-button {
    min-height: 40px;
    padding: 8px 18px;
    border-radius: 20px;
  }
  [role="alert"] {
    color: var(--wzc-color-error);
  }
`;
