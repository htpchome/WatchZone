/** Stage-owned overlay constraints, loaded only with a carousel stack. */
export const carouselStackInlineStyles = `
  z-index: 3;
  contain: size;
  pointer-events: none;
  --wzc-stage-flex-stack-min: 0px;
  --wzc-stage-flex-content-min: 0px;
  --wzc-activity-list-min-block-size: 0px;
  --wzc-recording-list-min-block-size: 0px;
  --wzc-export-list-min-block-size: 0px;
`;

export const carouselAccessoryInlineStyles = `
  --wzc-stage-stack-button-size: var(--wzc-carousel-action-size);
  --wzc-stage-stack-button-color: var(--wzc-carousel-control-color, var(--wzc-media-overlay-color));
  --wzc-stage-stack-button-hover-color: var(--wzc-stage-stack-button-color);
  --wzc-toolbar-icon-button-active-background: var(--wzc-carousel-control-hover-background, var(--wzc-media-overlay-hover-background));
  --wzc-toolbar-icon-button-background: var(--wzc-carousel-control-background, var(--wzc-media-overlay-background));
  --wzc-toolbar-icon-button-border: var(--wzc-carousel-control-border, 1px solid var(--wzc-media-overlay-border-color));
  --wzc-toolbar-icon-button-radius: var(--wzc-carousel-control-radius, 0 var(--wzc-radius-medium) var(--wzc-radius-medium) 0);
`;
