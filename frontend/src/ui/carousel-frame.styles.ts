import { css } from "lit";
import { responsiveWidths } from "../styles/responsive-widths";

export const carouselFrameStyles = css`
  :host {
    position: relative;
    --wzc-carousel-default-width: 220px;
    --wzc-carousel-action-size: 44px;
    --wzc-carousel-tab-width: 80px;
    --wzc-carousel-handle-height: 100px;
    --wzc-carousel-handle-width: 30px;
    --wzc-carousel-page-height: 32px;
    --wzc-carousel-tab-font-size: 0.75rem;
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    pointer-events: none;
    container: carousel-frame / inline-size;
    --wzc-carousel-accessory-radius: 0 var(--wzc-radius-medium)
      var(--wzc-radius-medium) 0;
  }
  :host([outside]) {
    --wzc-carousel-accessory-radius: var(--wzc-radius-medium) 0 0
      var(--wzc-radius-medium);
  }
  [hidden] {
    display: none !important;
  }
  .frame {
    --wzc-carousel-panel-size: var(
      --wzc-carousel-frame-width,
      var(--wzc-carousel-default-width)
    );
    position: relative;
    border-radius: inherit;
    block-size: 100%;
  }
  .frame[popover] {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    border: 0;
    overflow: visible;
    background: transparent;
    pointer-events: none;
    max-inline-size: none;
    max-block-size: none;
  }
  .frame::backdrop {
    display: none;
  }
  :host([outside]) .panel {
    inset-inline-start: auto;
    inset-inline-end: 100%;
    border-inline-end: 0;
    border-inline-start: 1px solid var(--wzc-media-overlay-border-color);
    /* Both camera joins and the upper tab join are flush. Only the exposed
       lower leading corner is rounded. */
    border-radius: 0;
    border-end-start-radius: inherit;
  }
  :host([outside]) .edge {
    inset-inline-start: auto;
    inset-inline-end: 100%;
  }
  :host([outside][open]) .edge {
    inset-inline-start: auto;
    inset-inline-end: calc(100% + var(--wzc-carousel-panel-size));
  }
  :host([outside]) .edge-actions {
    align-items: end;
  }
  :host([outside]) .tab,
  :host([outside]) .handle {
    border-inline-start: 1px solid var(--wzc-media-overlay-border-color);
    border-inline-end: 0;
    border-radius: var(--wzc-carousel-accessory-radius);
  }
  .panel {
    display: grid;
    grid-template-rows: var(--wzc-carousel-page-height) minmax(0, 1fr) var(
        --wzc-carousel-page-height
      );
    gap: 4px;
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: var(--wzc-carousel-panel-size);
    box-sizing: border-box;
    padding: 4px;
    border-inline-end: 1px solid var(--wzc-media-overlay-border-color);
    background: var(--wzc-media-overlay-background);
    overflow: hidden;
    pointer-events: auto;
    overscroll-behavior: contain;
  }
  .content {
    min-block-size: 0;
    min-inline-size: 0;
    overflow: hidden;
  }
  button {
    appearance: none;
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-media-overlay-radius);
    background: var(--wzc-media-overlay-background);
    color: var(--wzc-media-overlay-color);
    cursor: pointer;
    font: inherit;
    pointer-events: auto;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .page {
    position: relative;
    z-index: 1;
    inline-size: min(72%, 112px);
    block-size: var(--wzc-carousel-page-height);
    justify-self: center;
    display: grid;
    place-items: center;
    padding: 0;
  }
  .page svg,
  .handle svg {
    inline-size: 24px;
    block-size: 24px;
  }
  .page:disabled {
    cursor: default;
  }
  .page:disabled svg {
    opacity: var(--wzc-control-disabled-opacity);
  }
  .edge {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: var(--wzc-carousel-tab-width);
    pointer-events: none;
    display: grid;
    grid-template-rows: max-content minmax(0, 1fr);
    gap: 8px;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
  }
  :host([open]) .edge {
    inset-inline-start: var(--wzc-carousel-panel-size);
  }
  :host(:not([open])) .edge {
    grid-template-rows: minmax(0, 1fr);
  }
  nav {
    display: grid;
    gap: 4px;
  }
  .tab {
    min-block-size: var(--wzc-carousel-action-size);
    padding: 4px 2px;
    border-inline-start: 0;
    border-radius: 0 var(--wzc-radius-medium) var(--wzc-radius-medium) 0;
    font-size: var(--wzc-carousel-tab-font-size);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-inline-size: 0;
    text-align: center;
  }
  .tab[aria-selected="true"] {
    background: var(--wzc-media-overlay-hover-background);
  }
  .edge-actions {
    block-size: 100%;
    min-block-size: 0;
    display: flex;
    flex-flow: column nowrap;
    align-items: start;
    gap: 6px;
  }
  .accessories {
    flex-shrink: 0;
  }
  .handle {
    inline-size: var(--wzc-carousel-handle-width);
    block-size: var(--wzc-carousel-handle-height);
    min-block-size: 30px;
    flex: 0 1 var(--wzc-carousel-handle-height);
    margin-block: auto;
    display: grid;
    place-items: center;
    padding: 0;
    border-inline-start: 0;
    border-radius: 0 var(--wzc-radius-medium) var(--wzc-radius-medium) 0;
  }
  :host([outside]) .overlay-opener {
    position: absolute;
    inset-inline-start: 0;
    inset-block-start: 50%;
    margin: 0;
    transform: translateY(-50%);
    border-inline-start: 0;
    border-inline-end: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: 0 var(--wzc-radius-medium) var(--wzc-radius-medium) 0;
  }
  .accessories {
    inline-size: var(--wzc-carousel-action-size);
  }
  slot:not([name])::slotted(*) {
    display: block;
    block-size: 100%;
    min-block-size: 0;
  }
  slot[name="accessories"]::slotted(*) {
    display: grid;
    gap: 4px;
    pointer-events: auto;
  }
  button:focus-visible {
    outline: 2px solid var(--wzc-media-overlay-color);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    button:hover:not(:disabled) {
      background: var(--wzc-media-overlay-hover-background);
    }
  }
  @container carousel-frame (max-width: calc(${responsiveWidths.wide} - 1px)) {
    .frame,
    .overlay-opener {
      --wzc-carousel-default-width: 180px;
    }
  }
  @container carousel-frame (max-width: calc(${responsiveWidths.medium} - 1px)) {
    .frame,
    .overlay-opener {
      --wzc-carousel-default-width: 152px;
      --wzc-carousel-tab-width: 72px;
    }
  }
  @container carousel-frame (max-width: ${responsiveWidths.narrow}) {
    .frame,
    .overlay-opener {
      --wzc-carousel-default-width: 136px;
      --wzc-carousel-action-size: 36px;
      --wzc-carousel-tab-width: 64px;
      --wzc-carousel-handle-height: 88px;
      --wzc-carousel-handle-width: 28px;
      --wzc-carousel-page-height: 28px;
      --wzc-carousel-tab-font-size: 0.6875rem;
    }
  }
  @container carousel-frame (max-width: ${responsiveWidths.compact}) {
    .frame,
    .overlay-opener {
      --wzc-carousel-default-width: 120px;
      --wzc-carousel-action-size: 30px;
      --wzc-carousel-tab-width: 60px;
      --wzc-carousel-handle-height: 80px;
      --wzc-carousel-handle-width: 26px;
      --wzc-carousel-page-height: 26px;
    }
  }
  :host([orientation="horizontal"]) .panel {
    inset-inline: 0;
    inset-block-start: auto;
    inline-size: auto;
    block-size: var(--wzc-carousel-panel-size);
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: 32px minmax(0, 1fr) 32px;
    border-inline-end: 0;
    border-block-start: 1px solid var(--wzc-media-overlay-border-color);
  }
  :host([orientation="horizontal"]) .page {
    align-self: center;
    inline-size: 32px;
    block-size: min(72%, 112px);
  }
  :host([orientation="horizontal"]) .edge {
    inset-inline: 0;
    inset-block-start: auto;
    inset-block-end: 0;
    inline-size: auto;
    block-size: auto;
    display: flex;
    align-items: end;
    gap: 8px;
  }
  :host([orientation="horizontal"][open]) .edge {
    inset-block-end: var(--wzc-carousel-panel-size);
  }
  :host([orientation="horizontal"]) nav {
    display: flex;
    gap: 4px;
  }
  :host([orientation="horizontal"]) .tab {
    min-inline-size: var(--wzc-carousel-tab-width);
    border-radius: var(--wzc-radius-medium) var(--wzc-radius-medium) 0 0;
    border-block-end: 0;
    border-inline-start: 1px solid var(--wzc-media-overlay-border-color);
  }
  :host([orientation="horizontal"]) .edge-actions {
    block-size: auto;
    display: flex;
    flex-flow: row nowrap;
    align-items: end;
  }
  :host([orientation="horizontal"]) .handle {
    inline-size: var(--wzc-carousel-handle-height);
    flex: 0 0 auto;
    margin-block: 0;
    min-block-size: 0;
    block-size: var(--wzc-carousel-handle-width);
    border-radius: var(--wzc-radius-medium) var(--wzc-radius-medium) 0 0;
  }
  :host([orientation="horizontal"]) .accessories {
    inline-size: auto;
  }
  :host([orientation="horizontal"]) slot[name="accessories"]::slotted(*) {
    display: flex;
  }
`;
