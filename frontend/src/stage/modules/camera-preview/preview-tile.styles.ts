import { css } from "lit";
import { toolbarIconButtonStyles } from "../../../ui/controls/toolbar-icon-button.styles";

export const previewTileStyles = css`
  ${toolbarIconButtonStyles}
  :host {
    display: block;
    min-inline-size: 0;
  }
  .tile {
    position: relative;
    overflow: hidden;
    border-radius: var(--wzc-live-radius);
    background: var(--wzc-color-surface-secondary);
    box-shadow: var(--wzc-live-shadow);
  }
  .picture {
    position: relative;
    aspect-ratio: var(--wzc-camera-stage-aspect-ratio, 16 / 9);
    background: var(--wzc-camera-stage);
  }
  .picture::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    border: var(--wzc-camera-activity-outline-width) solid transparent;
    border-radius: inherit;
  }
  .alert .picture::after {
    border-color: var(--wzc-camera-alert-outline-color);
  }
  .detection .picture::after {
    border-color: var(--wzc-camera-detection-outline-color);
  }
  .presentation {
    --wzc-camera-overlay-grid-rows: 0 minmax(0, 1fr) 0 0;
    --wzc-camera-overlay-grid-columns: 0 repeat(3, minmax(0, 1fr)) 0;
    --wzc-live-shadow: none;
    --wzc-live-radius: 0;
    position: absolute;
    inset: 0;
    block-size: 100%;
    inline-size: 100%;
    pointer-events: none;
  }
  .open-camera {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    background: transparent;
    border: 0;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .open-camera:active {
    background: var(--wzc-media-overlay-hover-background);
  }
  @media (hover: hover) and (pointer: fine) {
    .open-camera:hover {
      background: var(--wzc-media-overlay-hover-background);
    }
  }
  .open-camera:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: -3px;
  }
  .metadata {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-block-size: 2.75rem;
    block-size: 2.75rem;
    padding-inline: 0.75rem 0.25rem;
  }
  .name {
    min-inline-size: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--wzc-font-size-body, 0.875rem);
    font-weight: 600;
    color: var(--wzc-color-text-1);
  }
  .lights {
    display: flex;
    flex: 0 1 auto;
    max-inline-size: 60%;
    min-inline-size: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .lights::-webkit-scrollbar {
    display: none;
  }
  .lights > button {
    flex: 0 0 2.75rem;
  }
  .light {
    --wzc-toolbar-icon-button-size: 2.75rem;
    --wzc-toolbar-icon-button-icon-size: 1.25rem;
    --wzc-toolbar-icon-button-color: var(--wzc-color-text-2);
    --wzc-toolbar-icon-button-active-color: var(--wzc-color-primary);
  }
  .status {
    position: absolute;
    inset-inline-start: 0.5rem;
    inset-block-end: 0.5rem;
    max-inline-size: calc(100% - 1rem);
    padding: 0.25rem 0.5rem;
    border-radius: var(--wzc-radius-small);
    background: var(--wzc-media-overlay-background);
    color: var(--wzc-media-overlay-color);
    font-size: 0.75rem;
    pointer-events: none;
  }
  ha-icon {
    --mdc-icon-size: 1.25rem;
  }
`;
