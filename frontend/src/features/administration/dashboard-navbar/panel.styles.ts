import { css } from "lit";

export const navbarPanelStyles = css`
  :host {
    display: block;
  }
  :host([hidden]) {
    display: none;
  }
  section {
    border: 1px solid var(--wzc-color-border);
    border-radius: 12px;
    background: var(--wzc-color-background);
    padding: 16px;
  }
  h2 {
    font-size: 20px;
  }
  h2,
  h3 {
    margin-block: 0;
  }
  form,
  section,
  fieldset,
  .link,
  .fields {
    display: grid;
    gap: 12px;
  }
  fieldset {
    margin: 0;
    min-inline-size: 0;
  }
  fieldset,
  .link {
    border: 1px solid var(--wzc-card-native-border-color);
    border-radius: var(--wzc-card-native-radius);
    padding: 12px;
  }
  label {
    display: grid;
    gap: 4px;
  }
  label:has(input[type="checkbox"]) {
    display: flex;
    align-items: center;
    gap: 8px;
    min-block-size: 36px;
  }
  input,
  select {
    box-sizing: border-box;
    min-block-size: 40px;
    max-inline-size: 100%;
    min-inline-size: 0;
    border: 1px solid var(--wzc-card-native-border-color);
    border-radius: 6px;
    padding: 8px;
    background: var(--wzc-color-surface);
    color: var(--wzc-color-text-1);
    font: inherit;
  }
  input[type="checkbox"] {
    inline-size: 18px;
    min-block-size: 18px;
    accent-color: var(--wzc-color-primary);
  }
  .fields {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 175px), 1fr));
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .views {
    padding-inline-start: 16px;
  }
  summary {
    cursor: pointer;
    padding-block: 8px;
  }
  summary:focus-visible,
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  p {
    margin: 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li + li {
    margin-block-start: 6px;
  }
`;
