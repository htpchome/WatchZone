import { css } from "lit";

export const carouselFrameStyles = css`
  :host {
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    pointer-events: none;
    --wzc-carousel-frame-width: clamp(120px, 28%, 220px);
  }
  [hidden] {
    display: none !important;
  }
  .frame {
    position: relative;
    block-size: 100%;
  }
  .panel {
    display: grid;
    grid-template-rows: 36px minmax(0, 1fr) 36px;
    gap: 4px;
    position: absolute;
    inset-block: 8px;
    inset-inline-start: 8px;
    inline-size: var(--wzc-carousel-frame-width);
    box-sizing: border-box;
    padding: 5px;
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-media-overlay-radius);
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
  .page {
    inline-size: 44px;
    block-size: 36px;
    justify-self: center;
    display: grid;
    place-items: center;
  }
  .page svg {
    inline-size: 24px;
    block-size: 24px;
  }
  .page:disabled {
    opacity: var(--wzc-media-overlay-dimmed-opacity);
    cursor: default;
  }
  :host([orientation="horizontal"]) .panel {
    inset-inline: 8px;
    inset-block-start: auto;
    inline-size: auto;
    block-size: var(--wzc-carousel-frame-width);
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: 44px minmax(0, 1fr) 44px;
  }
  :host([orientation="horizontal"]) .page {
    align-self: center;
  }
  :host([orientation="horizontal"]) .edge {
    inset-inline: 8px;
    inset-block-start: auto;
    inline-size: auto;
    block-size: 52px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  :host([orientation="horizontal"][open]) .edge {
    inset-block-end: calc(var(--wzc-carousel-frame-width) + 8px);
  }
  :host([orientation="horizontal"]) nav {
    display: flex;
  }
  :host([orientation="horizontal"]) .tab {
    min-inline-size: 76px;
  }
  :host([orientation="horizontal"]) .accessories {
    inline-size: auto;
  }
  :host([orientation="horizontal"]) slot[name="accessories"]::slotted(*) {
    display: flex;
  }
  slot:not([name])::slotted(*) {
    display: block;
    block-size: 100%;
    min-block-size: 0;
  }
  .edge {
    position: absolute;
    inset-block: 8px;
    inset-inline-start: 8px;
    inline-size: 76px;
    pointer-events: none;
    display: grid;
    grid-template-rows: max-content minmax(52px, 1fr) max-content;
    gap: 8px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  :host([open]) .edge {
    inset-inline-start: calc(var(--wzc-carousel-frame-width) + 8px);
  }
  nav {
    display: grid;
    gap: 4px;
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
  .tab {
    min-block-size: 44px;
    padding: 5px;
    font-size: 0.75rem;
    overflow-wrap: anywhere;
  }
  .tab[aria-selected="true"] {
    background: var(--wzc-media-overlay-hover-background);
  }
  .handle {
    grid-row: 2;
    align-self: center;
    inline-size: 44px;
    min-block-size: 52px;
    display: grid;
    place-items: center;
  }
  .handle svg {
    inline-size: 24px;
    block-size: 24px;
  }
  .accessories {
    grid-row: 3;
    inline-size: 44px;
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
    button:hover {
      background: var(--wzc-media-overlay-hover-background);
    }
  }
`;
