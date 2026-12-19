import { css, unsafeCSS } from "lit";

import { APP_ID } from "../../core/constants";

export const navbarAttribute = `data-${APP_ID}-navbar`;
export const navbarLinksClass = `${APP_ID}-navbar-links`;

const bottom = unsafeCSS(`[${navbarAttribute}="bottom"]`);
const top = unsafeCSS(`[${navbarAttribute}="top"]`);
const replaceTabs = unsafeCSS(`[${navbarAttribute}-links]`);
const stacked = unsafeCSS(`[${navbarAttribute}-stacked]`);
const links = unsafeCSS(`.${navbarLinksClass}`);

export const dashboardNavbarStyles = css`
  :host {
    --wzc-navbar-row-height: var(--wzc-ha-header-height);
  }

  :host(${stacked}) {
    --wzc-navbar-row-height: max(60px, var(--wzc-ha-header-height));
  }

  .header .toolbar {
    height: var(--wzc-navbar-row-height);
  }

  :host(${bottom}) .header {
    top: auto;
    bottom: 0;
    padding-top: 0;
    padding-bottom: var(--wzc-safe-area-inset-bottom);
  }

  :host(${bottom}) .toolbar {
    border-bottom: 0;
  }

  :host(${bottom}) hui-view-container {
    padding-top: calc(
      var(--wzc-safe-area-inset-top) + var(--wzc-navbar-view-top)
    );
    padding-bottom: calc(
      var(--wzc-navbar-row-height) + var(--wzc-safe-area-inset-bottom)
    );
  }

  :host(${top}${stacked}) hui-view-container {
    padding-top: calc(
      var(--wzc-navbar-row-height) + var(--wzc-safe-area-inset-top)
    );
  }

  :host(${replaceTabs}) .toolbar > ha-tab-group {
    display: none;
  }

  .toolbar > ${links} {
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;
    display: flex;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .toolbar > .main-title:has(~ ${links}) {
    flex: 0 1 auto;
  }

  ${links} > a {
    flex: 0 0 auto;
    min-width: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding-inline: 10px;
    box-sizing: border-box;
    border-block-end: 2px solid transparent;
    color: inherit;
    font-size: 0.875em;
    text-decoration: none;
    white-space: nowrap;
  }

  :host(${stacked}) ${links} > a {
    flex-direction: column;
  }

  ${links} > a[aria-current="page"] {
    border-block-end-color: currentColor;
  }

  :host(${bottom}) ${links} > a[aria-current="page"] {
    border-block-start: 2px solid currentColor;
    border-block-end-color: transparent;
  }

  ${links} > a:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -4px;
  }

  ${links} > a:active {
    opacity: 0.7;
  }
`;
