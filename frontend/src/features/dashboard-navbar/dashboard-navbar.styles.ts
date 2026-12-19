import { css, unsafeCSS } from "lit";

import { APP_ID } from "../../core/constants";

export const navbarAttribute = `data-${APP_ID}-navbar`;
export const navbarHoldAttribute = `${navbarAttribute}-hold`;
export const navbarDoubleTapAttribute = `${navbarAttribute}-double-tap`;
export const navbarLinksClass = `${APP_ID}-navbar-links`;

const bottom = unsafeCSS(`[${navbarAttribute}="bottom"]`);
const added = unsafeCSS(`[${navbarAttribute}="bottom-added"]`);
const top = unsafeCSS(`[${navbarAttribute}="top"]`);
const replaceTabs = unsafeCSS(`[${navbarAttribute}-links]`);
const pending = unsafeCSS(`[${navbarAttribute}-pending]`);
const stacked = unsafeCSS(`[${navbarAttribute}-stacked]`);
const footer = unsafeCSS(`[${navbarAttribute}-footer]`);
const footerStacked = unsafeCSS(`[${navbarAttribute}-footer-stacked]`);
const bottomLinks = unsafeCSS(`[${navbarAttribute}-position="bottom"]`);
const links = unsafeCSS(`.${navbarLinksClass}`);

export const dashboardNavbarStyles = css`
  :host {
    --wzc-navbar-row-height: var(--wzc-ha-header-height);
    --wzc-navbar-footer-height: 48px;
  }

  :host(${pending}) {
    visibility: hidden;
  }

  :host(${stacked}) {
    --wzc-navbar-row-height: max(56px, var(--wzc-ha-header-height));
  }

  :host(${bottom}) {
    --wzc-navbar-row-height: 48px;
  }

  :host(${bottom}${stacked}) {
    --wzc-navbar-row-height: max(
      48px,
      calc(30px + 1.2 * var(--wzc-navbar-stacked-label-size))
    );
  }

  :host(${footerStacked}) {
    --wzc-navbar-footer-height: max(
      48px,
      calc(30px + 1.2 * var(--wzc-navbar-stacked-label-size))
    );
  }

  :host(:not(${added})) :is(.header .toolbar, .top-app-bar .row) {
    height: var(--wzc-navbar-row-height);
  }

  :host(${bottom}) :is(.header, .top-app-bar) {
    inset-block: auto 0;
    padding-top: 0;
    padding-bottom: var(--wzc-navbar-safe-bottom);
  }

  :host(${bottom})::before {
    content: "";
    position: fixed;
    inset-block-start: 0;
    inline-size: var(--wzc-navbar-header-width);
    block-size: var(--wzc-navbar-safe-top);
    background: var(--wzc-navbar-background);
    z-index: 4;
    pointer-events: none;
  }

  :host(ha-top-app-bar-fixed${bottom})::before {
    position: absolute;
    inset-inline-start: 0;
    inline-size: 100%;
  }

  :host(${bottom}) :is(.toolbar, .top-app-bar .row) {
    border-bottom: 0;
  }

  :host(${bottom}) hui-view-container {
    padding-top: calc(var(--wzc-navbar-safe-top) + var(--wzc-navbar-view-top));
  }

  :host(${bottom}) .top-app-bar-fixed-adjust {
    top: var(--wzc-navbar-safe-top);
    bottom: calc(
      var(--wzc-navbar-row-height) + var(--wzc-navbar-sub-row-height) +
        var(--wzc-navbar-safe-bottom)
    );
    padding-bottom: 0;
  }

  :host(${footer}) .top-app-bar-fixed-adjust {
    bottom: calc(
      var(--wzc-navbar-footer-height) + var(--wzc-navbar-safe-bottom)
    );
    padding-bottom: 0;
  }

  :host(${top}${stacked}) .top-app-bar-fixed-adjust {
    top: calc(
      var(--wzc-navbar-row-height) + var(--wzc-navbar-sub-row-height) +
        var(--wzc-navbar-safe-top)
    );
  }

  :host(${bottom}) hui-view-container {
    padding-bottom: calc(
      var(--wzc-navbar-row-height) + var(--wzc-navbar-safe-bottom) +
        var(--wzc-navbar-view-bottom)
    );
  }

  :host(${footer}) hui-view-container {
    padding-bottom: calc(
      var(--wzc-navbar-footer-height) + var(--wzc-navbar-safe-bottom) +
        var(--wzc-navbar-view-bottom)
    );
  }

  :host(${footer}) > ${links} {
    position: fixed;
    inset-block-end: 0;
    inline-size: var(--wzc-navbar-header-width);
    block-size: calc(
      var(--wzc-navbar-footer-height) + var(--wzc-navbar-safe-bottom)
    );
    box-sizing: border-box;
    display: flex;
    padding-block-end: var(--wzc-navbar-safe-bottom);
    padding-left: var(--wzc-navbar-safe-left);
    padding-right: var(--wzc-navbar-safe-right);
    background: var(--wzc-navbar-background);
    color: var(--wzc-navbar-text);
    z-index: 4;
  }

  :host(ha-top-app-bar-fixed${footer}) > ${links} {
    position: absolute;
    inline-size: 100%;
  }

  :host(${top}${stacked}) hui-view-container {
    padding-top: calc(
      var(--wzc-navbar-row-height) + var(--wzc-navbar-safe-top) +
        var(--wzc-navbar-view-top)
    );
  }

  :host(${replaceTabs}) .toolbar > ha-tab-group {
    display: none;
  }

  :host(${bottom}) .toolbar > ha-tab-group > ha-tab-group-tab {
    position: relative;
    block-size: var(--wzc-navbar-row-height);
  }

  :host(${bottom}) ha-tab-group-tab::part(base) {
    display: flex;
    align-items: center;
    block-size: 100%;
    padding-block: 0;
  }

  :host(${bottom}) .toolbar > ha-tab-group > ha-tab-group-tab[active] {
    border-block-end-color: transparent;
  }

  :host(${bottom}) .toolbar > ha-tab-group > ha-tab-group-tab[active]::after {
    content: "";
    position: absolute;
    inset: 0 0 auto;
    border-block-start: 2px solid var(--wzc-navbar-indicator);
    pointer-events: none;
  }

  :is(.toolbar, .top-app-bar .row) > ${links} {
    flex: 1 1 auto;
    min-inline-size: 0;
    block-size: 100%;
    display: flex;
    position: relative;
  }

  .top-app-bar .row > #navigation:has(~ ${links}) {
    flex: 0 1 auto;
  }

  .toolbar > .main-title:has(~ ${links}) {
    flex: 0 1 auto;
  }

  ${links} > div {
    display: flex;
    flex: 1 1 auto;
    overflow-x: auto;
    scrollbar-width: none;
    scroll-padding-inline: 36px;
  }

  ${links} > div > :is(a, button) {
    position: relative;
    flex: 0 0 auto;
    min-inline-size: 48px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding-inline: 16px;
    box-sizing: border-box;
    color: inherit;
    font-size: var(--wzc-navbar-label-size);
    font-weight: var(--wzc-navbar-label-weight);
    line-height: 1.2;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    opacity: 0.8;
  }

  ${links} > div > button {
    border: 0;
    background: transparent;
    font-family: inherit;
  }

  ${links} [${unsafeCSS(navbarHoldAttribute)}] {
    -webkit-touch-callout: none;
    user-select: none;
  }

  ${links} [${unsafeCSS(navbarDoubleTapAttribute)}] {
    touch-action: manipulation;
  }

  ${links} :is(a, button) > ha-icon {
    inline-size: 24px;
    block-size: 24px;
  }

  ${links} :is(a, button)${stacked} {
    flex-direction: column;
    font-size: var(--wzc-navbar-stacked-label-size);
  }

  ${links}${bottomLinks} :is(a, button)${stacked} {
    gap: 2px;
  }

  ${links}${bottomLinks} :is(a, button)${stacked} > ha-icon {
    inline-size: 20px;
    block-size: 20px;
  }

  ${links} a[aria-current="page"] {
    opacity: 1;
  }

  ${links} a[aria-current="page"]::after {
    content: "";
    position: absolute;
    inset: auto 0 0;
    border-block-start: 2px solid var(--wzc-navbar-indicator);
    pointer-events: none;
  }

  ${links}${bottomLinks} a[aria-current="page"]::after {
    inset-block: 0 auto;
  }

  ${links} > button {
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    inline-size: 36px;
    border: 0;
    background: var(--wzc-navbar-background);
    color: inherit;
    display: grid;
    place-items: center;
    cursor: pointer;
  }

  ${links} > button:first-of-type {
    inset-inline: 0 auto;
  }

  ${links} > button[hidden] {
    display: none;
  }

  ${links} > button::before {
    content: "";
    inline-size: 9px;
    block-size: 9px;
    border: solid currentColor;
    border-width: 0 2px 2px 0;
    rotate: -45deg;
  }

  ${links}:dir(rtl) > button::before,
  ${links}:dir(ltr) > button:first-of-type::before {
    rotate: 135deg;
  }

  ${links}:dir(rtl) > button:first-of-type::before {
    rotate: -45deg;
  }

  ${links} :is(a, button):focus-visible {
    outline: 2px solid var(--wzc-navbar-indicator);
    outline-offset: -4px;
  }
`;
