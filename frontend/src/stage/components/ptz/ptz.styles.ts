import { css } from "lit";
import { responsiveWidths } from "../../../styles/responsive-widths";
import { anchoredPopoverSurfaceStyles } from "../../../ui/popover/surface.styles";

export const ptzStyles = css`
  ${anchoredPopoverSurfaceStyles}
  :host {
    --wzc-ptz-overlay-size: var(--wzc-ptz-panel-size);
    display: block;
    position: relative;
    z-index: 4;
    inline-size: var(--wzc-ptz-overlay-size);
    block-size: var(--wzc-ptz-overlay-size);
    min-block-size: 0;
    pointer-events: none;
  }

  @container (width > ${responsiveWidths.medium}) {
    :host(:not([presentation="panel"])) {
      --wzc-ptz-overlay-size: calc(var(--wzc-ptz-panel-size) * 1.5);
    }
  }

  :host([presentation="overlay"]) {
    inline-size: max-content;
  }

  :host([presentation="overlay"]:not([expanded])) {
    display: none;
  }

  :host([presentation="drawer"]) {
    display: contents;
  }
  .ptz-drawer {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--wzc-color-text-1);
    pointer-events: auto;
    overflow: hidden;
    max-inline-size: none;
    max-block-size: none;
  }
  .drawer-surface {
    box-sizing: border-box;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    inline-size: 100%;
    max-block-size: var(--wzc-ptz-drawer-max-block-size);
    background: var(--wzc-task-dialog-background);
    border: 1px solid var(--wzc-color-border);
    border-radius: 0 var(--wzc-live-radius) var(--wzc-live-radius) 0;
    box-shadow: var(--wzc-live-shadow);
    overflow: hidden;
    container-type: inline-size;
  }
  .ptz-drawer[data-placement="fullscreen"] .drawer-surface {
    border-radius: var(--wzc-live-radius);
  }
  .ptz-drawer[data-placement="below"] .drawer-surface {
    border-radius: 0 0 var(--wzc-live-radius) var(--wzc-live-radius);
  }
  .ptz-drawer[data-placement="left"] .drawer-surface {
    border-radius: var(--wzc-live-radius) 0 0 var(--wzc-live-radius);
  }
  .drawer-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px;
    font-weight: 600;
  }
  .drawer-close {
    display: grid;
    place-items: center;
    inline-size: 44px;
    block-size: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    color: inherit;
    background: transparent;
    cursor: pointer;
    touch-action: manipulation;
  }
  .drawer-close svg {
    inline-size: 24px;
    block-size: 24px;
  }
  .drawer-close:focus-visible,
  .drawer-close:active {
    background: var(--wzc-color-fill-primary);
  }
  .drawer-surface .ptz-panel-presentation {
    block-size: auto;
    min-block-size: 0;
    padding: 8px;
    gap: 8px;
  }

  .drawer-surface .ptz-panel-directional {
    --wzc-ptz-drawer-control-size: min(
      var(--wzc-ptz-panel-module-control-size),
      max(
        var(--wzc-ptz-panel-size),
        calc(var(--wzc-ptz-drawer-max-block-size) - 84px)
      )
    );
    inline-size: var(--wzc-ptz-drawer-control-size);
    block-size: var(--wzc-ptz-drawer-control-size);
  }

  .preset-anchor,
  .preset-toggle {
    position: absolute;
    z-index: 2;
    inset: 50% auto auto 50%;
    translate: -50% -50%;
  }

  .preset-toggle {
    display: grid;
    place-items: center;
    inline-size: max(30px, var(--wzc-ptz-pad-center-size));
    block-size: max(30px, var(--wzc-ptz-pad-center-size));
    padding: 0;
    color: inherit;
    background: var(--wzc-ptz-overlay-pad-center-background);
    border: 1px solid var(--wzc-ptz-pad-divider-color);
    border-radius: 50%;
    cursor: pointer;
    touch-action: manipulation;
  }

  .preset-toggle ha-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    line-height: 0;
    pointer-events: none;
    --wzc-ptz-center-icon-size: calc(var(--wzc-ptz-overlay-size) * 0.23);
    --mdc-icon-size: var(--wzc-ptz-center-icon-size);
    inline-size: var(--wzc-ptz-center-icon-size);
    block-size: var(--wzc-ptz-center-icon-size);
  }
  .preset-toggle:disabled {
    cursor: wait;
  }
  .preset-toggle:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -3px;
  }
  .preset-toggle:active {
    background: var(--wzc-ptz-overlay-pad-center-hover-background);
  }

  .preset-menu {
    pointer-events: auto;
    inline-size: min(16rem, calc(100vw - 2rem));
    padding: 4px;
  }
  .preset-menu button {
    display: block;
    inline-size: 100%;
    min-block-size: 44px;
    padding: 8px 12px;
    text-align: start;
    color: inherit;
    background: transparent;
    border: 0;
    border-radius: var(--wzc-radius-small);
    overflow-wrap: anywhere;
    cursor: pointer;
    touch-action: manipulation;
  }
  .preset-menu button:focus-visible,
  .preset-menu button:active {
    background: var(--wzc-color-fill-primary);
  }

  :host([presentation="panel"]) {
    inline-size: 100%;
    block-size: 100%;
    pointer-events: auto;
  }

  .ptz-layer {
    display: grid;
    place-items: center;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
  }

  .ptz-layer:popover-open {
    --wzc-ptz-overlay-size: clamp(7.5rem, 36dvh, 10rem);
    position: fixed;
    inset: auto;
    right: calc(
      var(--wzc-safe-area-inset-right, 0px) +
        var(--wzc-camera-side-lane-inline-size) + var(--wzc-control-dock-gap)
    );
    bottom: calc(
      var(--wzc-safe-area-inset-bottom, 0px) +
        var(--wzc-camera-overlay-metadata-row-size)
    );
    inline-size: max-content;
    block-size: auto;
    margin: 0;
    padding: 0;
    border: 0;
    overflow: visible;
    background: transparent;
  }

  :host([drawer-side="left"]) .ptz-layer:popover-open {
    right: auto;
    left: calc(
      var(--wzc-safe-area-inset-left, 0px) +
        var(--wzc-camera-side-lane-inline-size) + var(--wzc-control-dock-gap)
    );
  }

  .preset-anchor {
    inline-size: max(30px, var(--wzc-ptz-pad-center-size));
    block-size: max(30px, var(--wzc-ptz-pad-center-size));
  }

  .preset-anchor .preset-toggle {
    position: static;
    translate: none;
    inline-size: 100%;
    block-size: 100%;
  }

  .circle-pad {
    position: relative;
    box-sizing: border-box;
    overflow: hidden;
    color: var(--wzc-ptz-pad-color);
    background: var(--wzc-ptz-pad-background);
    border: 0;
    border-radius: 50%;
    box-shadow: var(--wzc-ptz-pad-shadow);
  }

  .ptz-overlay-controls {
    display: flex;
    flex-direction: row-reverse;
    align-items: center;
    gap: var(--wzc-control-dock-gap);
    color: var(--wzc-ptz-overlay-pad-color);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
    transform-origin: center;
    --wzc-ptz-pad-background: var(--wzc-ptz-overlay-pad-background);
    --wzc-ptz-pad-color: var(--wzc-ptz-overlay-pad-color);
    --wzc-ptz-pad-button-background: var(
      --wzc-ptz-overlay-pad-button-background
    );
    --wzc-ptz-pad-divider-color: var(--wzc-ptz-overlay-pad-divider-color);
    --wzc-ptz-pad-center-background: var(
      --wzc-ptz-overlay-pad-center-background
    );
    --wzc-ptz-pad-hover-background: var(--wzc-ptz-overlay-pad-hover-background);
    --wzc-ptz-pad-active-background: var(
      --wzc-ptz-overlay-pad-active-background
    );
    --wzc-ptz-pad-active-color: var(--wzc-ptz-overlay-pad-active-color);
    --wzc-ptz-pad-shadow: var(--wzc-ptz-overlay-pad-shadow);
  }

  /* Paint only the dividers behind the wedges; a solid pad would erase
     the shared overlay transparency in both normal and hover states. */
  .ptz-control .circle-pad::before {
    position: absolute;
    inset: 0;
    content: "";
    pointer-events: none;
    background:
      linear-gradient(
        45deg,
        transparent calc(50% - 0.5px),
        var(--wzc-ptz-pad-divider-color) calc(50% - 0.5px) calc(50% + 0.5px),
        transparent calc(50% + 0.5px)
      ),
      linear-gradient(
        -45deg,
        transparent calc(50% - 0.5px),
        var(--wzc-ptz-pad-divider-color) calc(50% - 0.5px) calc(50% + 0.5px),
        transparent calc(50% + 0.5px)
      );
  }

  .ptz-dial {
    position: relative;
  }

  .ptz-dial,
  .ptz-control {
    inline-size: var(--wzc-ptz-overlay-size);
    block-size: var(--wzc-ptz-overlay-size);
  }

  .ptz-control {
    position: absolute;
    inset: 50% auto auto 50%;
    translate: -50% -50%;
  }

  .ptz-control .circle-pad {
    inline-size: 100%;
    block-size: 100%;
  }

  :host([drawer-side="left"]) .ptz-overlay-controls {
    flex-direction: row;
  }

  .ptz-overlay-controls[hidden] {
    display: none;
  }

  .ptz-overlay-controls.visible {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  button {
    margin: 0;
    font: inherit;
    -webkit-tap-highlight-color: transparent;
  }

  .wedge {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    padding: 0;
    color: inherit;
    background: var(--wzc-ptz-pad-button-background);
    border: 0;
    cursor: pointer;
    touch-action: none;
  }

  .wedge.up {
    clip-path: polygon(0.5% 0, 99.5% 0, 50% 49.5%);
  }

  .wedge.right {
    clip-path: polygon(100% 0.5%, 100% 99.5%, 50.5% 50%);
  }

  .wedge.down {
    clip-path: polygon(99.5% 100%, 0.5% 100%, 50% 50.5%);
  }

  .wedge.left {
    clip-path: polygon(0 99.5%, 0 0.5%, 49.5% 50%);
  }

  .wedge svg {
    position: absolute;
    z-index: 1;
    inline-size: var(--wzc-ptz-pad-arrow-size);
    block-size: var(--wzc-ptz-pad-arrow-size);
    pointer-events: none;
  }

  .wedge.up svg {
    inset-block-start: var(--wzc-ptz-pad-arrow-offset);
    inset-inline-start: 50%;
    translate: -50% 0;
  }

  .wedge.right svg {
    inset-block-start: 50%;
    inset-inline-end: var(--wzc-ptz-pad-arrow-offset);
    translate: 0 -50%;
  }

  .wedge.down svg {
    inset-block-end: var(--wzc-ptz-pad-arrow-offset);
    inset-inline-start: 50%;
    translate: -50% 0;
  }

  .wedge.left svg {
    inset-block-start: 50%;
    inset-inline-start: var(--wzc-ptz-pad-arrow-offset);
    translate: 0 -50%;
  }

  .ptz-zoom {
    display: grid;
    --wzc-ptz-zoom-gap: calc(var(--wzc-control-dock-gap) / 2);
    gap: var(--wzc-ptz-zoom-gap);
  }

  .zoom-button {
    inline-size: var(--wzc-camera-control-size);
    block-size: min(
      var(--wzc-camera-control-size),
      calc((var(--wzc-ptz-overlay-size) - var(--wzc-ptz-zoom-gap)) / 2)
    );
    padding: 0;
    color: inherit;
    background: var(--wzc-ptz-pad-center-background);
    border: 1px solid var(--wzc-ptz-pad-divider-color);
    border-radius: var(--wzc-radius-small);
    font-size: var(--wzc-ptz-pad-zoom-font-size);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    touch-action: none;
  }

  .wedge:active,
  .zoom-button:active,
  .center-half:active {
    color: var(--wzc-ptz-pad-active-color);
    background: var(--wzc-ptz-pad-active-background);
  }

  .wedge:focus-visible,
  .zoom-button:focus-visible,
  .center-half:focus-visible {
    background: var(--wzc-ptz-pad-hover-background);
    outline: none;
  }

  .center-hub {
    position: absolute;
    z-index: 2;
    inset-block-start: 50%;
    inset-inline-start: 50%;
    translate: -50% -50%;
    inline-size: var(--wzc-ptz-pad-center-size);
    block-size: var(--wzc-ptz-pad-center-size);
    overflow: hidden;
    color: inherit;
    background: var(--wzc-ptz-pad-center-background);
    border: 0;
    border-radius: 50%;
  }

  .center-hub {
    display: flex;
    flex-direction: column;
    gap: 1px;
    background: var(--wzc-ptz-pad-divider-color);
  }

  .center-half {
    flex: 1;
    inline-size: 100%;
    min-block-size: 0;
    padding: 0;
    color: inherit;
    background: var(--wzc-ptz-pad-center-background);
    border: 0;
    font-size: var(--wzc-ptz-pad-zoom-font-size);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    touch-action: none;
  }

  .ptz-toast {
    position: absolute;
    inset-inline: 1rem;
    inset-block-end: calc(var(--wzc-ptz-overlay-size) + 1rem);
    margin-inline: auto;
    inline-size: min(22rem, calc(100% - 2rem));
  }

  .ptz-panel-presentation {
    box-sizing: border-box;
    display: grid;
    grid-template-rows: auto auto;
    align-content: start;
    justify-items: center;
    gap: var(--wzc-ptz-panel-module-gap);
    inline-size: 100%;
    min-block-size: var(--wzc-ptz-panel-module-min-block-size);
    block-size: 100%;
    padding: var(--wzc-ptz-panel-module-padding);
    overflow: auto;
    overscroll-behavior-block: contain;
    pointer-events: auto;
  }

  :host([presentation="panel"]) .ptz-panel-presentation {
    min-block-size: 0;
  }

  .ptz-panel-directional {
    inline-size: var(--wzc-ptz-panel-module-control-size);
    block-size: var(--wzc-ptz-panel-module-control-size);
    --wzc-ptz-pad-background: var(--wzc-ptz-module-pad-background);
    --wzc-ptz-pad-color: var(--wzc-ptz-module-pad-color);
    --wzc-ptz-pad-button-background: var(
      --wzc-ptz-module-pad-button-background
    );
    --wzc-ptz-pad-center-background: var(
      --wzc-ptz-module-pad-center-background
    );
    --wzc-ptz-pad-divider-color: var(--wzc-ptz-module-pad-divider-color);
    --wzc-ptz-pad-hover-background: var(--wzc-ptz-module-pad-hover-background);
    --wzc-ptz-pad-active-background: var(
      --wzc-ptz-module-pad-active-background
    );
    --wzc-ptz-pad-active-color: var(--wzc-ptz-module-pad-active-color);
    --wzc-ptz-pad-shadow: var(--wzc-ptz-module-pad-shadow);
  }

  .ptz-panel-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--wzc-ptz-panel-module-gap);
    inline-size: 100%;
  }

  .ptz-panel-row .ptz-panel-directional {
    block-size: auto;
    min-inline-size: 0;
    aspect-ratio: 1;
  }

  .ptz-panel-row:has(> .ptz-focus) {
    display: grid;
    grid-template-columns:
      minmax(var(--wzc-round-button-size), 1fr)
      minmax(0, max-content)
      minmax(var(--wzc-round-button-size), 1fr);
  }

  .ptz-panel-row:has(> .ptz-focus) .ptz-panel-directional {
    grid-column: 2;
    max-inline-size: 100%;
  }

  .ptz-focus {
    grid-column: 3;
    justify-self: start;
    display: grid;
    justify-items: center;
    flex: none;
    gap: var(--wzc-ptz-preset-gap);
  }

  .ptz-focus-label {
    font-size: var(--wzc-font-size-small);
  }

  .focus-button {
    display: grid;
    place-items: center;
    inline-size: var(--wzc-round-button-size);
    block-size: var(--wzc-round-button-size);
    padding: 0;
    border: 1px solid var(--wzc-ptz-preset-border-color);
    border-radius: 50%;
    color: var(--wzc-ptz-preset-color);
    background: var(--wzc-ptz-preset-background);
    font-size: var(--wzc-ptz-pad-zoom-font-size);
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    touch-action: none;
  }

  .focus-button:focus-visible,
  .focus-button:active {
    background: var(--wzc-ptz-preset-hover-background);
  }

  .ptz-presets {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--wzc-ptz-preset-gap);
    inline-size: 100%;
  }

  button.ptz-preset {
    box-sizing: border-box;
    inline-size: auto;
    min-inline-size: var(--wzc-ptz-preset-min-inline-size);
    max-inline-size: 100%;
    block-size: var(--wzc-ptz-preset-block-size);
    padding-inline: var(--wzc-ptz-preset-inline-padding);
    color: var(--wzc-ptz-preset-color);
    background: var(--wzc-ptz-preset-background);
    border: 1px solid var(--wzc-ptz-preset-border-color);
    border-radius: var(--wzc-ptz-preset-radius);
    line-height: var(--wzc-line-height-condensed);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    touch-action: manipulation;
  }

  button.ptz-preset:disabled {
    color: var(--wzc-color-text-3);
    cursor: default;
  }

  .ptz-panel-toast {
    inline-size: min(24rem, 100%);
  }

  @media (hover: hover) and (pointer: fine) {
    .drawer-close:hover {
      background: var(--wzc-color-fill-primary);
    }
    .preset-toggle:hover {
      background: var(--wzc-ptz-overlay-pad-center-hover-background);
    }
    .preset-menu button:hover {
      background: var(--wzc-color-fill-primary);
    }
    .wedge:hover,
    .center-half:hover {
      background: var(--wzc-ptz-pad-hover-background);
    }

    button.ptz-preset:hover:not(:disabled),
    .focus-button:hover {
      background: var(--wzc-ptz-preset-hover-background);
    }
  }
`;
