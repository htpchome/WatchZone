import { css } from "lit";

export const navbarPanelStyles = css`
  :host {
    display: block;
  }
  :host([hidden]) {
    display: none;
  }
  section {
    display: grid;
    gap: 16px;
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-card-native-radius);
    background: var(--wzc-color-background);
    padding: 16px;
  }
  h2 {
    margin: 0;
    font-size: 20px;
  }
  p {
    margin: 0;
  }
  .description,
  small,
  .navbar-meta {
    color: var(--wzc-color-text-2);
  }
  .navbar-list {
    list-style: none;
    margin: 0;
    padding: 0;
    border-block: 1px solid var(--wzc-color-border);
  }
  .navbar-list li + li {
    border-block-start: 1px solid var(--wzc-color-border);
  }
  .navbar-row,
  .link-heading {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 12px;
    align-items: center;
    gap: 12px;
    inline-size: 100%;
    min-block-size: 58px;
    border: 0;
    padding: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  .navbar-row:hover,
  .link-heading:hover {
    background: var(--wzc-color-surface);
  }
  .navbar-row span,
  .link-heading span,
  label {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .navbar-row small,
  .link-heading small {
    display: block;
    margin-block-start: 3px;
  }
  .navbar-meta {
    max-inline-size: 11ch;
    font-size: var(--wzc-font-size-small);
    text-align: end;
  }
  .chevron {
    justify-self: center;
    inline-size: 7px;
    block-size: 7px;
    border: solid currentColor;
    border-width: 0 2px 2px 0;
    rotate: -45deg;
  }
  .chevron:dir(rtl) {
    rotate: 135deg;
  }
  form,
  .settings-group,
  .link-edit,
  .fields {
    display: grid;
    gap: 12px;
  }
  form {
    gap: 18px;
  }
  .settings-group {
    margin: 0;
    min-inline-size: 0;
    padding: 12px 0 0;
    border: 0;
    border-block-end: 1px solid var(--wzc-color-border);
    padding-block-end: 16px;
  }
  legend {
    padding: 0;
    font-weight: var(--wzc-font-weight-semibold);
  }
  .name-field {
    max-inline-size: 24rem;
  }
  .link {
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-card-native-radius);
  }
  .link-heading {
    min-block-size: 48px;
    padding-inline: 12px;
    border-radius: inherit;
  }
  .link-heading .chevron {
    grid-column: 3;
    rotate: 45deg;
  }
  .link-heading[aria-expanded="true"] .chevron {
    rotate: -135deg;
  }
  .link-edit {
    padding: 0 12px 12px;
  }
  label {
    display: grid;
    gap: 4px;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 8px;
    min-block-size: 44px;
    cursor: pointer;
  }
  input:not([type="checkbox"], [type="radio"]),
  select {
    box-sizing: border-box;
    min-block-size: 44px;
    inline-size: 100%;
    min-inline-size: 0;
    border: 1px solid var(--wzc-card-native-border-color);
    border-radius: 6px;
    padding-inline: 10px;
    background: var(--wzc-color-surface);
    color: var(--wzc-color-text-1);
    font: inherit;
  }
  input:is([type="checkbox"], [type="radio"]) {
    inline-size: 18px;
    block-size: 18px;
    flex: none;
    margin: 0;
    accent-color: var(--wzc-color-primary);
  }
  .fields {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    align-items: end;
  }
  ha-yaml-editor,
  ha-form,
  ha-icon-picker {
    display: block;
    min-inline-size: 0;
  }
  .editor-mode {
    display: flex;
    justify-content: flex-end;
  }
  .add-interaction {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .remove-interaction {
    justify-self: end;
  }
  .link-icon {
    display: grid;
    gap: 6px;
  }
  .link-edit .fields {
    align-items: start;
  }
  .link-icon button {
    justify-self: start;
  }
  .actions,
  .device-options,
  .scope-options {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .device-options,
  .scope-options {
    column-gap: 18px;
  }
  .dashboard-section h3 {
    margin: 0;
    padding-block: 10px;
    font-size: var(--wzc-font-size-small);
    color: var(--wzc-color-text-2);
  }
  .views {
    padding-inline-start: 16px;
  }
  details {
    border-block-start: 1px solid var(--wzc-color-border);
  }
  summary {
    cursor: pointer;
    padding-block: 12px;
  }
  .delete-navbar {
    margin-inline-start: auto;
  }
  .conflict,
  .error {
    padding: 10px 12px;
    border-inline-start: 3px solid var(--wzc-color-error);
    background: var(--wzc-color-surface);
    line-height: 1.4;
  }
  :is(.navbar-row, .link-heading, summary, input, select):focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
`;
