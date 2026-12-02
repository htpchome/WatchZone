import { css } from "lit";

export const videoControlBarStyles = css`
  :host {
    box-sizing: border-box;
    display: block;
    inline-size: 100%;
    block-size: var(--wzc-video-control-bar-height);
    color: var(--wzc-video-control-bar-color);
    pointer-events: none;
  }

  .bar {
    box-sizing: border-box;
    display: grid;
    grid-template-columns:
      max-content minmax(var(--wzc-video-control-cell-size), 1fr)
      max-content;
    align-items: stretch;
    inline-size: 100%;
    block-size: 100%;
    padding-inline: var(--wzc-video-control-bar-inline-gutter);
    background: var(--wzc-video-control-bar-background);
    opacity: 0;
    visibility: hidden;
    pointer-events: none;
  }

  :host([visible]) .bar {
    opacity: 1;
    visibility: visible;
    pointer-events: auto;
  }

  .region {
    display: flex;
    min-inline-size: 0;
    block-size: 100%;
  }

  .center {
    justify-content: stretch;
  }

  ::slotted([slot="leading"]),
  ::slotted([slot="trailing"]) {
    box-sizing: border-box;
    flex: 0 0 var(--wzc-video-control-cell-size);
    inline-size: var(--wzc-video-control-cell-size);
    block-size: var(--wzc-video-control-cell-size);
  }

  ::slotted([slot="center"]) {
    box-sizing: border-box;
    flex: 1 1 auto;
    min-inline-size: var(--wzc-video-control-cell-size);
    block-size: var(--wzc-video-control-cell-size);
  }
`;
