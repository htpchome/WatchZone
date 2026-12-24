import { css } from "lit";

import { mediaOverlayButtonStyles } from "../../../ui/media-overlay/button.styles";

const cameraSwitcherPrivateStyles = css`
  :host {
    display: block;
    position: relative;
    z-index: 5;
    min-inline-size: 0;
    pointer-events: none;
  }

  .switcher {
    position: relative;
    color: var(--wzc-media-overlay-color);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  .switcher.visible {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  button {
    inline-size: 100%;
    padding: 0 var(--wzc-overlay-control-inline-padding);
    font-size: var(--wzc-overlay-control-text-size);
    font-weight: 600;
    text-align: start;
  }

  .trigger {
    --wzc-picker-chevron-size: min(1.125rem, var(--wzc-control-icon-size));
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--wzc-picker-chevron-size);
    align-items: center;
    gap: 0.25rem;
    padding-inline: 0.4rem;
  }

  .trigger span {
    overflow: hidden;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .trigger svg {
    inline-size: var(--wzc-picker-chevron-size);
    block-size: var(--wzc-picker-chevron-size);
  }

  :host(:not([compact])) .switcher.open .trigger svg {
    transform: rotate(180deg);
  }

  :host([compact]) .trigger {
    grid-template-columns: auto;
    padding: 0;
    place-content: center;
  }

  :host([compact]) ha-icon {
    display: flex;
    --mdc-icon-size: var(--wzc-control-icon-size);
    inline-size: var(--wzc-control-icon-size);
    block-size: var(--wzc-control-icon-size);
  }

  :host([compact]) .options {
    inline-size: min(
      max(8.5rem, var(--wzc-camera-switcher-inline-size)),
      calc(100cqi - 1rem)
    );
    inset-inline: auto;
    left: 50%;
    translate: -50% 0;
  }

  .options {
    display: grid;
    position: absolute;
    inset-block-start: calc(100% + 0.2rem);
    inset-inline: 0;
    box-sizing: border-box;
    max-block-size: min(
      18rem,
      max(
        0px,
        calc(
          100cqb - var(--wzc-camera-overlay-top-row-size) - var(
              --wzc-camera-overlay-block-inset
            )
        )
      )
    );
    gap: 0.18rem;
    padding: 0.2rem;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    background: var(--wzc-media-overlay-background);
    border: 1px solid var(--wzc-media-overlay-border-color);
    border-radius: var(--wzc-media-overlay-radius);
    box-shadow: var(--wzc-media-overlay-shadow);
  }

  .option {
    background: transparent;
  }

  .option.selected {
    background: var(--wzc-media-overlay-hover-background);
  }

  :host([bar]) {
    --wzc-media-overlay-background: var(--wzc-popover-background);
    --wzc-media-overlay-border-color: var(--wzc-color-border);
    --wzc-media-overlay-color: var(--wzc-camera-navigation-color);
    --wzc-media-overlay-hover-background: color-mix(
      in srgb,
      var(--wzc-color-primary) var(--wzc-media-overlay-hover-opacity),
      var(--wzc-popover-background)
    );
    --wzc-media-overlay-shadow: var(--wzc-popover-shadow);
  }

  :host([bar]) .option {
    block-size: 2.25rem;
    min-block-size: 2.25rem;
  }

  :host([bar]) .trigger {
    block-size: var(--wzc-camera-switcher-trigger-block-size);
    min-block-size: var(--wzc-camera-switcher-trigger-block-size);
    grid-template-columns:
      var(--wzc-picker-chevron-size) minmax(0, 1fr)
      var(--wzc-picker-chevron-size);
    box-shadow: var(--wzc-selection-bar-shadow);
    border-radius: var(--wzc-radius-large);
  }

  :host([bar]) .trigger span {
    grid-column: 2;
  }

  :host([bar]) .trigger:disabled {
    cursor: default;
  }

  :host([bar]) .options {
    max-block-size: min(18rem, 50svh);
    --wzc-media-overlay-background: color-mix(
      in srgb,
      var(--wzc-popover-background) 86%,
      transparent
    );
  }

  :host([bar]) .option:is(.selected, :focus-visible) {
    color: var(--wzc-selection-bar-active-color);
  }

  @media (hover: hover) and (pointer: fine) {
    :host([bar]) .option:hover {
      color: var(--wzc-selection-bar-active-color);
    }
  }
`;

export const cameraSwitcherStyles = [
  mediaOverlayButtonStyles,
  cameraSwitcherPrivateStyles,
];
