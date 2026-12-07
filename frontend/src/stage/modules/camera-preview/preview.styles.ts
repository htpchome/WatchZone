import { css } from "lit";
import { toolbarIconButtonStyles } from "../../../ui/controls/toolbar-icon-button.styles";

export const cameraPreviewStyles = css`
  ${toolbarIconButtonStyles}
  :host {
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
  .tiles {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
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
  .tiles.grid {
    --wzc-preview-target-inline-size: 18rem;
    grid-template-columns: repeat(
      auto-fit,
      minmax(0, min(100%, var(--wzc-preview-target-inline-size)))
    );
    justify-content: center;
  }
  .tiles[data-size="medium"] {
    --wzc-preview-target-inline-size: 20rem;
  }
  .tiles[data-size="large"] {
    --wzc-preview-target-inline-size: 24rem;
  }
  .tiles[data-size="extra_large"] {
    --wzc-preview-target-inline-size: 30rem;
  }
  .tiles.grid.phone {
    grid-template-columns: repeat(2, minmax(0, 1fr));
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
