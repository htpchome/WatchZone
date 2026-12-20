import { css } from "lit";
import { anchoredPopoverSurfaceStyles } from "../../../ui/popover/surface.styles";
import { toolbarIconButtonStyles } from "../../../ui/controls/toolbar-icon-button.styles";

export const cameraPreviewStyles = css`
  ${toolbarIconButtonStyles}
  ${anchoredPopoverSurfaceStyles}
  :host {
    position: relative;
    box-sizing: border-box;
    display: block;
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    font-family: var(--wzc-font-family);
    color: var(--wzc-color-text-1);
  }
  .viewport {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    container-type: inline-size;
  }
  .toolbar {
    --wzc-toolbar-icon-button-size: var(--wzc-stage-stack-button-size);
    --wzc-toolbar-icon-button-icon-size: var(--wzc-stage-stack-icon-size);
    --wzc-toolbar-icon-button-color: var(--wzc-stage-stack-button-color);
    --wzc-toolbar-icon-button-active-color: var(--wzc-color-primary);
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding-block-end: var(--wzc-stage-activity-gap);
  }
  h2 {
    flex: 1;
    min-inline-size: 0;
    margin: 0;
    font-size: var(--wzc-font-size-body, 0.875rem);
    font-weight: 600;
  }
  .group-trigger {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-block-size: var(--wzc-stage-stack-button-size);
    max-inline-size: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--wzc-color-primary);
    font: inherit;
    cursor: pointer;
    touch-action: manipulation;
  }
  .summary-link {
    border: 0;
    padding: 0.25rem;
    min-block-size: var(--wzc-stage-stack-button-size);
    background: transparent;
    color: var(--wzc-color-primary);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .summary-link:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  .group-trigger span {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .group-trigger svg {
    inline-size: 1rem;
    block-size: 1rem;
    flex: none;
  }
  .group-trigger:focus-visible {
    outline: 2px solid var(--wzc-color-primary);
    outline-offset: 2px;
  }
  .group-popover .group-options::part(container) {
    flex-direction: column;
    align-items: stretch;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }
  .group-popover .group-options::part(option) {
    flex: none;
    min-block-size: 2.75rem;
    text-align: start;
  }
  .tiles {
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
    padding: 2px 2px calc(2px + var(--wzc-card-scroll-edge-clearance, 0px));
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
