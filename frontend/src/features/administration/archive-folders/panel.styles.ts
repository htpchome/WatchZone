import { css } from "lit";
import { administrationPanelShellStyles } from "../panel-shell.styles";

export const archiveFolderStyles = css`
  ${administrationPanelShellStyles}

  dialog h2 {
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

  li + li {
    margin-block-start: 8px;
  }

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

  .browser-path > span {
    flex: 1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .folder-row:hover {
    background: var(--wzc-color-surface-secondary);
  }

  .help {
    color: var(--wzc-color-text-2);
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
