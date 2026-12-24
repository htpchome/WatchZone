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

  label {
    display: grid;
    gap: 4px;
    max-inline-size: 24rem;
  }

  select {
    padding: 10px;
    border: 1px solid var(--wzc-color-border);
    border-radius: 6px;
    background: var(--wzc-color-surface);
    color: inherit;
    font: inherit;
  }

  fieldset,
  .browser {
    border: 1px solid var(--wzc-color-border);
    border-radius: 8px;
    min-inline-size: 0;
    margin: 0 0 12px;
    padding: 12px;
  }

  .browser {
    margin: 12px 0 0;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .folder-name {
    overflow-wrap: anywhere;
  }

  ul {
    max-block-size: 16rem;
    overflow: auto;
    list-style: none;
    padding: 0;
  }

  li + li {
    margin-block-start: 4px;
  }
`;
