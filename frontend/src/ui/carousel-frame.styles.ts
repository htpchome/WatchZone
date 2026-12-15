import { css } from "lit";
import { responsiveWidths } from "../styles/responsive-widths";
import { bottomSheetGripStyles } from "./bottom-sheet/bottom-sheet.styles";

export const carouselFrameStyles = css`
  :host {
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    pointer-events: none;
    container: carousel-frame / inline-size;
  }
  :host([effective-placement="overlay"]) {
    border-radius: var(--wzc-carousel-camera-radius, 0px);
    clip-path: inset(0 round var(--wzc-carousel-camera-radius, 0px));
  }
  [hidden] {
    display: none !important;
  }
  .frame {
    --wzc-carousel-default-width: 220px;
    --wzc-carousel-panel-size: var(
      --wzc-carousel-frame-width,
      var(--wzc-carousel-default-width)
    );
    --wzc-carousel-action-size: 44px;
    --wzc-carousel-tab-width: 80px;
    --wzc-carousel-handle-height: 100px;
    --wzc-carousel-handle-width: 30px;
    --wzc-carousel-drawer-grip-hit-size: 24px;
    --wzc-carousel-page-height: 32px;
    --wzc-carousel-tab-font-size: 0.75rem;
    --wzc-carousel-control-background: var(--wzc-media-overlay-background);
    --wzc-carousel-control-hover-background: var(
      --wzc-media-overlay-hover-background
    );
    --wzc-carousel-control-color: var(--wzc-media-overlay-color);
    --wzc-carousel-control-border: 1px solid
      var(--wzc-media-overlay-border-color);
    --wzc-carousel-control-radius: var(--wzc-media-overlay-radius);
    position: relative;
    block-size: 100%;
  }
  .drawer-clip,
  .drawer-surface {
    display: contents;
  }
  .panel {
    display: grid;
    grid-template-rows: var(--wzc-carousel-page-height) minmax(0, 1fr) var(
        --wzc-carousel-page-height
      );
    gap: 4px;
    position: absolute;
    inset-block: 0;
    left: 0;
    inline-size: var(--wzc-carousel-panel-size);
    box-sizing: border-box;
    padding: 4px;
    border-right: 1px solid var(--wzc-media-overlay-border-color);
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
    left: 0;
    inline-size: var(--wzc-carousel-tab-width);
    pointer-events: none;
    display: grid;
    grid-template-rows: max-content minmax(0, 1fr);
    gap: 8px;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
  }
  :host([open]) .edge:not(.opener) {
    left: var(--wzc-carousel-panel-size);
  }
  :host(:not([open])) .edge,
  .edge.opener {
    grid-template-rows: minmax(0, 1fr);
    left: 0;
  }
  nav {
    display: grid;
    gap: 4px;
  }
  .tab {
    min-block-size: var(--wzc-carousel-action-size);
    padding: 4px 2px;
    border-left: 0;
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
    flex-flow: column wrap;
    justify-content: center;
    align-content: start;
    align-items: start;
    gap: 6px;
  }
  .edge-actions > * {
    flex-shrink: 0;
  }
  .handle {
    inline-size: var(--wzc-carousel-handle-width);
    block-size: var(--wzc-carousel-handle-height);
    display: grid;
    place-items: center;
    padding: 0;
    border-left: 0;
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
  :host([effective-placement="overlay"]) slot[name="accessories"]::slotted(*) {
    --wzc-stage-stack-button-size: var(--wzc-carousel-action-size);
    --wzc-stage-stack-button-color: var(--wzc-media-overlay-color);
    --wzc-stage-stack-button-hover-color: var(--wzc-stage-stack-button-color);
    --wzc-toolbar-icon-button-active-background: var(
      --wzc-media-overlay-hover-background
    );
    --wzc-toolbar-icon-button-background: var(--wzc-media-overlay-background);
    --wzc-toolbar-icon-button-border: 1px solid
      var(--wzc-media-overlay-border-color);
    --wzc-toolbar-icon-button-radius: var(--wzc-media-overlay-radius);
  }
  :host(:not([effective-placement="overlay"]))
    slot[name="accessories"]::slotted(*) {
    gap: var(--wzc-stage-stack-navigation-gap);
  }
  button:focus-visible {
    outline: 2px solid var(--wzc-media-overlay-color);
    outline-offset: -2px;
  }
  @media (hover: hover) and (pointer: fine) {
    button:hover:not(:disabled, .drawer-close) {
      background: var(--wzc-media-overlay-hover-background);
    }
  }
  :host([side="right"]:not([orientation="horizontal"])) .panel {
    left: auto;
    right: 0;
    border-left: 1px solid var(--wzc-media-overlay-border-color);
    border-right: 0;
  }
  :host([side="right"]:not([orientation="horizontal"])) .edge {
    left: auto;
    right: 0;
  }
  :host([side="right"][open]:not([orientation="horizontal"]))
    .edge:not(.opener) {
    left: auto;
    right: var(--wzc-carousel-panel-size);
  }
  :host([side="right"]:not([orientation="horizontal"])) :is(.tab, .handle) {
    border-left: 1px solid var(--wzc-media-overlay-border-color);
    border-right: 0;
    border-radius: var(--wzc-radius-medium) 0 0 var(--wzc-radius-medium);
  }
  :host(
      :not([orientation="horizontal"]):is(
        [side="right"]:not(:dir(rtl)),
        [side="left"]:dir(rtl)
      )
    )
    .opener
    .edge-actions,
  :host(
      [effective-placement="overlay"]:not([orientation="horizontal"]):is(
          [side="right"]:not(:dir(rtl)),
          [side="left"]:dir(rtl)
        )
    )
    .edge-actions {
    align-items: end;
    align-content: end;
  }
  @container carousel-frame (max-width: calc(${responsiveWidths.wide} - 1px)) {
    .frame {
      --wzc-carousel-default-width: 180px;
    }
  }
  @container carousel-frame (max-width: calc(${responsiveWidths.medium} - 1px)) {
    .frame {
      --wzc-carousel-default-width: 152px;
      --wzc-carousel-tab-width: 72px;
    }
  }
  @container carousel-frame (max-width: ${responsiveWidths.narrow}) {
    .frame {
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
    .frame {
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
  :host([orientation="horizontal"][open]) .edge:not(.opener) {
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
    border-left: 1px solid var(--wzc-media-overlay-border-color);
  }
  :host([orientation="horizontal"]) .edge-actions {
    block-size: auto;
    display: flex;
    flex-flow: row nowrap;
    align-items: end;
  }
  :host([orientation="horizontal"]) .handle {
    inline-size: var(--wzc-carousel-handle-height);
    block-size: var(--wzc-carousel-handle-width);
    border-radius: var(--wzc-radius-medium) var(--wzc-radius-medium) 0 0;
  }
  :host([orientation="horizontal"]) .accessories {
    inline-size: auto;
  }
  :host([orientation="horizontal"]) slot[name="accessories"]::slotted(*) {
    display: flex;
  }
  :host(
      :is(
        [effective-placement="side_drawer"],
        [effective-placement="bottom_drawer"]
      )
    )
    .frame {
    --wzc-carousel-control-background: var(--wzc-selection-bar-background);
    --wzc-carousel-control-hover-background: var(
      --wzc-media-tile-hover-background
    );
    --wzc-carousel-control-color: var(--wzc-selection-bar-color);
    --wzc-carousel-control-border: 1px solid var(--wzc-color-border);
    --wzc-carousel-control-radius: var(--wzc-radius-medium);
  }
  .frame[popover] {
    position: fixed;
    inset: auto;
    left: var(--wzc-carousel-anchor-left);
    top: var(--wzc-carousel-anchor-top);
    inline-size: var(--wzc-carousel-anchor-width);
    block-size: var(--wzc-carousel-anchor-height);
    overflow: visible;
    padding: 0;
    margin: 0;
    border: 0;
    max-inline-size: none;
    max-block-size: none;
    background: transparent;
    color: inherit;
    pointer-events: none;
  }
  :host(:not([effective-placement="overlay"])) .drawer-clip {
    display: block;
    position: absolute;
    left: var(--wzc-carousel-drawer-left);
    top: var(--wzc-carousel-drawer-top);
    inline-size: var(--wzc-carousel-drawer-width);
    block-size: var(--wzc-carousel-drawer-height);
  }
  .frame[data-moving] .drawer-clip {
    overflow: clip;
  }
  :host(:not([effective-placement="overlay"])) .drawer-surface {
    display: grid;
    min-inline-size: 0;
    min-block-size: 0;
    block-size: 100%;
    background: var(--wzc-task-dialog-background);
    border-radius: var(--wzc-carousel-drawer-radius);
    box-shadow: var(--wzc-shadow-medium);
    overflow: hidden;
    pointer-events: auto;
  }
  :host(:not([effective-placement="overlay"])) .content {
    --wzc-carousel-tile-background: var(--wzc-media-tile-background);
    --wzc-carousel-tile-border-color: var(--wzc-color-border);
    --wzc-carousel-tile-color: var(--wzc-color-text-1);
    --wzc-carousel-thumbnail-background: var(
      --wzc-media-placeholder-background
    );
    --wzc-carousel-thumbnail-color: var(--wzc-color-text-2);
  }
  :host(:not([effective-placement="overlay"]))
    .drawer-surface
    button:not(.stage-stack-button, .drawer-close) {
    border: var(--wzc-carousel-control-border);
    background: var(--wzc-carousel-control-background);
    border-radius: var(--wzc-carousel-control-radius);
    color: var(--wzc-carousel-control-color);
  }
  :host(:not([effective-placement="overlay"]))
    .drawer-surface
    button:focus-visible {
    outline-color: var(--wzc-color-primary);
  }
  :host(:not([effective-placement="overlay"]))
    .drawer-surface
    .tab[aria-selected="true"] {
    background: var(--wzc-selection-bar-active-background);
    color: var(--wzc-selection-bar-active-color);
  }
  @media (hover: hover) and (pointer: fine) {
    :host(:not([effective-placement="overlay"]))
      .drawer-surface
      button:hover:not(
        .stage-stack-button,
        .drawer-close,
        :disabled,
        [aria-selected="true"]
      ) {
      background: var(--wzc-carousel-control-hover-background);
    }
    .drawer-tabs > .stage-stack-button:hover:not(.active, :disabled) {
      color: var(--wzc-stage-stack-button-hover-color);
    }
  }
  :host(:not([effective-placement="overlay"])) .drawer-surface .panel,
  :host(:not([effective-placement="overlay"])) .drawer-surface .edge {
    position: static;
    background: transparent;
    border: 0;
  }
  :host([effective-placement="side_drawer"]) .drawer-surface {
    --wzc-carousel-drawer-radius: var(
        --wzc-carousel-camera-radius,
        var(--wzc-radius-medium)
      )
      0 0 var(--wzc-carousel-camera-radius, var(--wzc-radius-medium));
    grid-template-columns:
      var(--wzc-carousel-drawer-grip-hit-size) var(--wzc-carousel-tab-width)
      var(--wzc-carousel-panel-size);
    --wzc-carousel-grip-column: 1;
    --wzc-carousel-panel-column: 3;
    grid-template-rows: minmax(0, 1fr);
  }
  :host([effective-placement="side_drawer"][side="right"]) .drawer-surface {
    --wzc-carousel-drawer-radius: 0
      var(--wzc-carousel-camera-radius, var(--wzc-radius-medium))
      var(--wzc-carousel-camera-radius, var(--wzc-radius-medium)) 0;
  }
  :host(
      [effective-placement="side_drawer"]:is(
        [side="right"]:not(:dir(rtl)),
        [side="left"]:dir(rtl)
      )
    )
    .drawer-surface {
    grid-template-columns:
      var(--wzc-carousel-panel-size) var(--wzc-carousel-tab-width)
      var(--wzc-carousel-drawer-grip-hit-size);
    --wzc-carousel-grip-column: 3;
    --wzc-carousel-panel-column: 1;
  }
  :host([effective-placement="side_drawer"]) .drawer-surface .panel {
    grid-area: 1 / var(--wzc-carousel-panel-column);
  }
  :host([effective-placement="side_drawer"]) .drawer-surface .edge {
    grid-area: 1 / 2;
    grid-template-rows: max-content minmax(0, 1fr);
    box-sizing: border-box;
    padding: 44px 0 4px;
    border-right: 1px solid var(--wzc-color-border);
    gap: 4px;
  }
  :host([effective-placement="side_drawer"][side="right"])
    .drawer-surface
    .edge {
    border-left: 1px solid var(--wzc-color-border);
    border-right: 0;
  }
  .drawer-tabs {
    gap: var(--wzc-stage-stack-navigation-gap);
  }
  .drawer-tabs > .stage-stack-button:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  :host([effective-placement="side_drawer"]) .drawer-tabs {
    justify-items: center;
  }
  :host([effective-placement="side_drawer"]) .accessories {
    inline-size: var(--wzc-stage-stack-button-size);
  }
  :host([effective-placement="side_drawer"]) .tab {
    padding-inline: 1px;
    white-space: normal;
    overflow-wrap: anywhere;
    text-overflow: clip;
  }
  :host([effective-placement="side_drawer"]) .drawer-surface .edge-actions {
    align-items: center;
    flex-wrap: nowrap;
    justify-content: start;
  }
  :host([effective-placement="bottom_drawer"]) .drawer-surface {
    --wzc-carousel-drawer-radius: 0 0
      var(--wzc-carousel-camera-radius, var(--wzc-radius-medium))
      var(--wzc-carousel-camera-radius, var(--wzc-radius-medium));
    grid-template-rows: max-content minmax(0, 1fr) 48px;
  }
  :host([effective-placement="bottom_drawer"]) .content {
    --wzc-carousel-item-inline-size: 184px;
  }
  :host([effective-placement="bottom_drawer"])
    .frame[data-docked="true"]
    .drawer-surface {
    --wzc-carousel-drawer-radius: var(
      --wzc-carousel-camera-radius,
      var(--wzc-radius-medium)
    );
  }
  :host([effective-placement="bottom_drawer"]) .drawer-surface .panel {
    grid-row: 2;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    grid-template-columns: var(--wzc-carousel-page-height) minmax(0, 1fr) var(
        --wzc-carousel-page-height
      );
    inline-size: auto;
    padding: 4px;
  }
  :host([effective-placement="bottom_drawer"]) .page {
    align-self: center;
    inline-size: 100%;
    block-size: min(72%, 112px);
  }
  :host([effective-placement="bottom_drawer"]) .drawer-surface .edge {
    grid-row: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
    inline-size: auto;
    gap: 4px;
    padding: 4px;
    border-block-end: 1px solid var(--wzc-color-border);
  }
  :host([effective-placement="bottom_drawer"]) nav {
    display: flex;
    flex-wrap: wrap;
    gap: var(--wzc-stage-stack-navigation-gap);
  }
  :host([effective-placement="bottom_drawer"]) .tab {
    padding-inline: 6px;
  }
  :host([effective-placement="bottom_drawer"]) .drawer-surface .edge-actions {
    block-size: auto;
    margin-inline-start: auto;
  }
  :host([effective-placement="bottom_drawer"]) .accessories {
    inline-size: auto;
  }
  :host([effective-placement="bottom_drawer"])
    slot[name="accessories"]::slotted(*) {
    display: flex;
  }
  .swipe-handle {
    display: grid;
    place-items: center;
    align-self: stretch;
    touch-action: none;
    cursor: grab;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
  }
  .swipe-handle:active {
    cursor: grabbing;
  }
  .swipe-handle::before {
    content: "";
  }
  :host([effective-placement="side_drawer"]) .drawer-close {
    grid-area: 1 / var(--wzc-carousel-grip-column);
    align-self: start;
    justify-self: left;
    z-index: 1;
  }
  :host([effective-placement="side_drawer"][side="right"]) .drawer-close {
    justify-self: right;
  }
  :host([effective-placement="side_drawer"]) .swipe-handle {
    grid-area: 1 / var(--wzc-carousel-grip-column);
  }
  :host([effective-placement="side_drawer"]) .swipe-handle::before {
    background: var(--wzc-color-border);
    border-radius: var(--wzc-radius-pill);
    inline-size: 4px;
    block-size: 53%;
  }
  .drawer-footer {
    position: relative;
    display: flex;
    align-items: center;
    padding-inline: 4px;
  }
  .drawer-footer .swipe-handle {
    position: absolute;
    inset: 0;
  }
  .drawer-footer .swipe-handle::before {
    ${bottomSheetGripStyles}
    inline-size: 44%;
  }
  .drawer-footer .drawer-close {
    position: relative;
  }
  .opener {
    z-index: 2;
  }
  /* Fill only the rounded camera cutouts at a settled, flush join. */
  .frame:not([data-moving]) .drawer-clip::before,
  .frame:not([data-moving]) .drawer-clip::after {
    position: absolute;
    inline-size: var(--wzc-carousel-camera-radius, 0px);
    block-size: var(--wzc-carousel-camera-radius, 0px);
    pointer-events: none;
  }
  :host([effective-placement="side_drawer"])
    .frame[data-join-top]:not([data-moving])
    .drawer-clip::before {
    content: "";
    left: var(--wzc-carousel-join-left, 100%);
    right: var(--wzc-carousel-join-right, auto);
    inset-block-start: 0;
    background: radial-gradient(
      circle at var(--wzc-carousel-side-corner) bottom,
      transparent calc(var(--wzc-carousel-camera-radius, 0px) - 0.5px),
      var(--wzc-task-dialog-background) var(--wzc-carousel-camera-radius, 0px)
    );
  }
  :host([effective-placement="side_drawer"])
    .frame[data-join-bottom]:not([data-moving])
    .drawer-clip::after {
    content: "";
    left: var(--wzc-carousel-join-left, 100%);
    right: var(--wzc-carousel-join-right, auto);
    inset-block-end: 0;
    background: radial-gradient(
      circle at var(--wzc-carousel-side-corner) top,
      transparent calc(var(--wzc-carousel-camera-radius, 0px) - 0.5px),
      var(--wzc-task-dialog-background) var(--wzc-carousel-camera-radius, 0px)
    );
  }
  :host([effective-placement="side_drawer"]) .drawer-clip {
    --wzc-carousel-side-corner: right;
  }
  :host([effective-placement="side_drawer"][side="right"]) .drawer-clip {
    --wzc-carousel-side-corner: left;
    --wzc-carousel-join-left: auto;
    --wzc-carousel-join-right: 100%;
  }
  :host([effective-placement="bottom_drawer"])
    .frame[data-join-bottom]:not([data-moving])
    .drawer-clip::before,
  :host([effective-placement="bottom_drawer"])
    .frame[data-join-bottom]:not([data-moving])
    .drawer-clip::after {
    content: "";
    inset-block-end: 100%;
  }
  :host([effective-placement="bottom_drawer"]) .drawer-clip::before {
    left: 0;
    background: radial-gradient(
      circle at top right,
      transparent calc(var(--wzc-carousel-camera-radius, 0px) - 0.5px),
      var(--wzc-task-dialog-background) var(--wzc-carousel-camera-radius, 0px)
    );
  }
  :host([effective-placement="bottom_drawer"]) .drawer-clip::after {
    right: 0;
    background: radial-gradient(
      circle at top left,
      transparent calc(var(--wzc-carousel-camera-radius, 0px) - 0.5px),
      var(--wzc-task-dialog-background) var(--wzc-carousel-camera-radius, 0px)
    );
  }
`;
