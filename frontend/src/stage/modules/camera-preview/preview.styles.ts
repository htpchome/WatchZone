import { css } from "lit";
import { anchoredPopoverSurfaceStyles } from "../../../ui/popover/surface.styles";
import { toolbarIconButtonStyles } from "../../../ui/controls/toolbar-icon-button.styles";

export const cameraPreviewStyles = css`
  ${toolbarIconButtonStyles}
  ${anchoredPopoverSurfaceStyles}
  :host, .viewport {
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
  }
  :host {
    position: relative;
    box-sizing: border-box;
    display: block;
    font-family: var(--wzc-font-family);
    color: var(--wzc-color-text-1);
  }
  .viewport {
    display: flex;
    flex-direction: column;
    container-type: inline-size;
  }
  .toolbar,
  .toolbar-leading {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .toolbar {
    --wzc-toolbar-icon-button-size: var(--wzc-stage-stack-button-size);
    --wzc-toolbar-icon-button-icon-size: var(--wzc-stage-stack-icon-size);
    --wzc-toolbar-icon-button-color: var(--wzc-stage-stack-button-color);
    --wzc-toolbar-icon-button-active-color: var(--wzc-color-primary);
    padding-block-end: var(--wzc-stage-activity-gap);
  }
  .toolbar-leading {
    flex: 1;
    flex-wrap: wrap;
    min-inline-size: 0;
  }

  h2 {
    margin: 0;
    font-size: var(--wzc-font-size-body, 0.875rem);
    font-weight: 600;
  }

  .group-trigger {
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .group-trigger::part(label) {
    white-space: nowrap;
  }

  .group-options::part(container) {
    flex-direction: column;
    align-items: stretch;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .group-options::part(option) {
    flex: none;
    min-block-size: 2.75rem;
    text-align: start;
  }
  .tiles {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(
      var(--wzc-preview-columns, 3),
      minmax(0, 1fr)
    );
    align-content: start;
    gap: var(--wzc-stage-module-gap);
    overflow: auto;
    overscroll-behavior: contain;
    min-block-size: 0;
    min-inline-size: 0;
    max-block-size: var(--wzc-preview-max-block-size);
    padding: var(--wzc-preview-grid-padding);
    padding-block-end: calc(
      var(--wzc-preview-grid-padding) +
        var(--wzc-card-scroll-edge-clearance, 0px)
    );
    scrollbar-gutter: stable;
  }
  .tiles.square > * {
    --wzc-live-radius: 0px;
  }
  .tiles.no-shadows > * {
    --wzc-live-shadow: none;
  }
  .empty {
    color: var(--wzc-color-text-2);
    padding: 1rem;
  }
`;
