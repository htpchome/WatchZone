import { css } from "lit";

import { responsiveWidths } from "../../styles/responsive-widths";

export const administrationPanelShellStyles = css`
  section {
    --wzc-admin-row-gap: 0.5rem;
    --wzc-admin-row-padding: 0.35rem 0.5rem 0.35rem 0.85rem;
    --wzc-admin-row-content-size: 3.45rem;
    --wzc-admin-row-copy-gap: 0.15rem;
    --wzc-accordion-gap: var(--wzc-admin-row-gap);
    --wzc-accordion-header-padding: var(--wzc-admin-row-padding);
    --wzc-accordion-header-min-block-size: var(--wzc-admin-row-content-size);
    --wzc-accordion-subtitle-gap: var(--wzc-admin-row-copy-gap);
    --wzc-accordion-subtitle-line-height: var(--wzc-line-height-normal);
    border: 1px solid var(--wzc-color-border);
    border-radius: var(--wzc-card-native-radius);
    background: var(--wzc-color-background);
    padding: 20px;
  }

  section > h2 {
    margin: 0;
    font-size: 1.25rem;
    line-height: var(--wzc-line-height-condensed);
  }

  h3 {
    font-size: var(--wzc-font-size-medium);
    line-height: var(--wzc-line-height-normal);
  }

  p {
    color: var(--wzc-color-text-2);
    line-height: var(--wzc-line-height-normal);
  }

  [role="alert"] {
    color: var(--wzc-color-error);
  }

  section > .guidance {
    margin: 8px 0 12px;
  }

  .admin-list {
    display: grid;
    align-content: start;
    gap: var(--wzc-admin-row-gap);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .admin-row {
    box-sizing: border-box;
    min-block-size: calc(var(--wzc-admin-row-content-size) + 2px);
    padding: var(--wzc-admin-row-padding);
    border: 1px solid var(--wzc-accordion-border-color);
    border-radius: var(--wzc-accordion-radius);
    background: var(--wzc-accordion-background);
  }

  .admin-row-copy {
    display: grid;
    min-inline-size: 0;
    gap: var(--wzc-admin-row-copy-gap);
    overflow-wrap: anywhere;
    line-height: var(--wzc-line-height-condensed);
  }

  .admin-row-copy strong {
    font-size: var(--wzc-font-size-medium);
    font-weight: var(--wzc-font-weight-semibold);
  }

  .admin-row-copy small {
    color: var(--wzc-color-text-2);
    font-size: var(--wzc-font-size-small);
    font-weight: initial;
    line-height: var(--wzc-line-height-normal);
  }

  @media (max-width: ${responsiveWidths.narrow}) {
    section {
      padding: 16px;
    }
  }
`;
