import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

export const administrationStyles = css`
  :host {
    display: block;
    box-sizing: border-box;
    height: 100%;
    overflow: auto;
    color: var(--wzc-color-text-1);
    background: var(--wzc-color-surface);
    font-family: inherit;
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    padding: 16px 24px;
    border-bottom: 1px solid var(--wzc-color-border);
  }
  h1 {
    font-size: 22px;
    margin: 0;
  }
  h2 {
    font-size: 20px;
    margin: 0 0 12px;
  }
  h3 {
    font-size: 16px;
    margin: 24px 0 8px;
  }
  p {
    line-height: 1.5;
    color: var(--wzc-color-text-2);
  }
  .back {
    color: var(--wzc-color-primary);
    text-decoration: none;
    margin-inline-end: 12px;
  }
  .version {
    color: var(--wzc-color-text-2);
    font-size: 13px;
  }
  main {
    max-width: 880px;
    margin: auto;
    padding: 16px 24px 32px;
  }
  nav {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 20px;
  }
  .wzc-button {
    border: 1px solid var(--wzc-color-border);
    border-radius: 20px;
    background: var(--wzc-color-background);
    color: var(--wzc-color-primary);
    min-height: 40px;
    padding: 8px 18px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
  }

  section {
    border: 1px solid var(--wzc-color-border);
    border-radius: 12px;
    background: var(--wzc-color-background);
    padding: 20px;
  }
  .search {
    display: grid;
    gap: 8px;
  }
  input[type="search"] {
    width: 100%;
    padding: 10px 12px;
    min-height: 44px;
    font: inherit;
    color: inherit;
    border: 1px solid var(--wzc-color-border);
    border-radius: 8px;
    background: var(--wzc-color-surface);
  }
  input[type="checkbox"] {
    flex: none;
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--wzc-color-primary);
  }
  input:focus-visible,
  a:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 3px;
  }
  .camera-list {
    max-height: 360px;
    overflow: auto;
    overscroll-behavior: contain;
    border-block: 1px solid var(--wzc-color-border);
  }
  .camera-row {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 64px;
    padding: 10px 4px;
    cursor: pointer;
  }
  .camera-row + .camera-row {
    border-top: 1px solid var(--wzc-color-border);
  }
  .camera-row:has(input:disabled) {
    cursor: default;
    opacity: 0.6;
  }
  .camera-row span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  strong {
    font-weight: 500;
  }
  small {
    display: block;
    color: var(--wzc-color-text-2);
    margin-top: 4px;
  }
  .count {
    font-size: 13px;
  }
  .logging {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 20px;
  }
  .log-list {
    max-height: 400px;
    overflow: auto;
    overscroll-behavior: contain;
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--wzc-color-border);
    border-radius: 8px;
  }
  .log-list li {
    padding: 12px;
    overflow-wrap: anywhere;
  }
  .log-list li + li {
    border-top: 1px solid var(--wzc-color-border);
  }
  .log-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--wzc-color-text-2);
  }
  .log-level {
    font-weight: 600;
  }
  [data-level="WARNING"] .log-level {
    color: var(--wzc-color-warning);
  }
  [data-level="ERROR"] .log-level,
  [data-level="CRITICAL"] .log-level {
    color: var(--wzc-color-error);
  }
  .log-message {
    color: var(--wzc-color-text-1);
    margin: 6px 0;
    line-height: 1.4;
  }
  [role="alert"] {
    color: var(--wzc-color-error);
  }
  @media (max-width: ${responsiveWidths.narrow}) {
    header {
      padding: 16px;
    }
    main {
      padding: 16px 12px 24px;
    }
    section {
      padding: 16px;
    }
    .version {
      width: 100%;
    }
  }
`;
