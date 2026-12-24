import { css } from "lit";

export const archiveFolderStyles = css`
  section {
    background: var(--wzc-color-background);
    border: 1px solid var(--wzc-color-border);
    border-radius: 12px;
    padding: 20px;
  }

  h2 {
    margin: 0;
    font-size: 1.25rem;
  }

  p {
    margin: 8px 0 12px;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .camera-list > li {
    border: 1px solid var(--wzc-color-border);
    border-radius: 8px;
  }

  li + li {
    margin-block-start: 8px;
  }

  .camera-row,
  .folder-row {
    display: flex;
    inline-size: 100%;
    align-items: center;
    gap: 10px;
    background: transparent;
    border: none;
    border-radius: 8px;
    padding: 12px;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-align: start;
  }

  .camera-row > span:first-child,
  .browser-path > span {
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .camera-row:hover,
  .camera-row[aria-expanded="true"],
  .folder-row:hover {
    background: var(--wzc-color-surface-secondary);
  }

  small {
    display: block;
  }

  small,
  .help {
    color: var(--wzc-color-text-2);
  }

  .disclosure {
    inline-size: 7px;
    block-size: 7px;
    border-inline-end: 2px solid currentColor;
    border-block-end: 2px solid currentColor;
    transform: rotate(45deg);
    margin: 0 4px 4px;
  }

  [aria-expanded="true"] .disclosure {
    transform: rotate(225deg);
    margin-block: 4px 0;
  }

  .camera-settings {
    padding: 12px;
    border-block-start: 1px solid var(--wzc-color-border);
  }

  .switch-row,
  .browser-path,
  .folder-row {
    justify-content: space-between;
  }

  .actions,
  .switch-row,
  .browser-path {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .switch-row input {
    appearance: none;
    box-sizing: border-box;
    inline-size: 34px;
    block-size: 20px;
    border: 1px solid var(--wzc-color-border);
    border-radius: 999px;
    background: var(--wzc-color-surface-secondary);
    color: var(--wzc-color-text-2);
    cursor: pointer;
    display: grid;
    align-items: center;
    padding: 2px;
  }

  .switch-row input::before {
    content: "";
    inline-size: 14px;
    block-size: 14px;
    border-radius: 50%;
    background: currentColor;
  }

  .switch-row input:checked {
    border-color: var(--wzc-color-primary);
    color: var(--wzc-color-primary);
    justify-items: end;
  }

  fieldset {
    border: 1px solid var(--wzc-color-border);
    border-radius: 8px;
    min-inline-size: 0;
    margin: 0 0 12px;
    padding: 12px;
  }

  .folder-name {
    overflow-wrap: anywhere;
  }

  .browser-folders {
    margin-block-start: 8px;
    max-block-size: min(18rem, 42dvh);
    overflow: auto;
  }

  .folder-row {
    border: 1px solid var(--wzc-color-border);
    overflow-wrap: anywhere;
  }
`;
